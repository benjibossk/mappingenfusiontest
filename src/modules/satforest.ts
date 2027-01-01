// Forest edges and clearings read from the aerial photo, starting from the woods already on the map.
// A photo alone is a poor guide: a dark crop looks like a wood. So the known woods (OpenStreetMap,
// WorldCover, drawn) teach the detector what a wood looks like on THIS photo, then it cuts the open ground out
// of them and adds the wooded ground they miss. Checked on 7 French sites against the IGN LiDAR tree height:
// right on 89 % of the ground, 84 % for the OpenStreetMap woods alone.
// Pure module: no DOM. Image row 0 = north, label grid row 0 = north too, outlines in world metres.
import type { Rgba } from './satmask'
import { simplify, smoothRing } from './imageMap'
import { maskOutlines } from './refMap'

export interface SeedForest { pts: number[]; holes?: number[][] }
export interface SatForestOptions {
  /** world extent covered by the image */
  minX: number; minZ: number; maxX: number; maxZ: number
  /** smallest wood added, m² (default 2 500) */
  minWood?: number
  /** smallest clearing cut, m² (default 600) */
  minClearing?: number
  /** keep an added wood only where this holds (land...) */
  ok?: (x: number, z: number) => boolean
}
/** from = index of the seed wood the piece belongs to, -1 = a wood the map did not have */
export interface SatForest { pts: number[]; holes: number[][]; from: number }
export interface SatForestResult {
  forests: SatForest[]
  /** m² cut out of the known woods / added around and between them */
  cut: number; added: number
  /** too-few = not enough wood or open ground to learn from: the seeds are returned as they were */
  status: 'ok' | 'too-few'
}

const NF = 8 // features per pixel
// general idea of a wood, fitted on the 7 sites; only used to refuse absurd examples and absurd additions
const GEN_MU = [0.8675, 0.8158, 0.7532, 0.882, 0.6908, -0.1778, 0.8483, 2.6724]
const GEN_SG = [0.3095, 0.4941, 0.4386, 0.421, 0.609, 0.4374, 0.6886, 0.6379]
const GEN_W = [-3.7965, -0.8645, -0.3616, 0.0013, -0.1073, 0.0242, 2.2951, 1.6492, -0.1331]
const GEN_MIN = -1 // below: clearly not trees (clear-cut still mapped as forest, water, roofs)
const CUT = -0.5 // score under which the ground of a known wood is open
const ADD = 1.5 // score over which ground outside the known woods is a wood

interface Model { mu: number[]; sg: number[]; w: number[] }

/** mean over a (2r+1)² window, clipped at the borders */
function boxMean(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(w * h), o = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0
    for (let x = 0; x < Math.min(r, w); x++) { s += a[y * w + x]; n++ }
    for (let x = 0; x < w; x++) {
      if (x + r < w) { s += a[y * w + x + r]; n++ }
      if (x - r - 1 >= 0) { s -= a[y * w + x - r - 1]; n-- }
      t[y * w + x] = s / n
    }
  }
  const s = new Float64Array(w)
  let n = 0
  for (let y = 0; y < Math.min(r, h); y++) { for (let x = 0; x < w; x++) s[x] += t[y * w + x]; n++ }
  for (let y = 0; y < h; y++) {
    if (y + r < h) { for (let x = 0; x < w; x++) s[x] += t[(y + r) * w + x]; n++ }
    if (y - r - 1 >= 0) { for (let x = 0; x < w; x++) s[x] -= t[(y - r - 1) * w + x]; n-- }
    for (let x = 0; x < w; x++) o[y * w + x] = s[x] / n
  }
  return o
}

/** brightness, grain (crowns and their shadows) and colour around each pixel */
function features(img: Rgba, mpp: number): Float32Array[] {
  const { width: w, height: h, data: d } = img, n = w * h
  const r5 = Math.max(1, Math.round(10 / mpp)), r12 = Math.max(2, Math.round(24 / mpp))
  const L = new Float32Array(n), L2 = new Float32Array(n), eg = new Float32Array(n), rb = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], s = r + g + b + 1
    L[i] = 0.3 * r + 0.59 * g + 0.11 * b; L2[i] = L[i] * L[i]
    eg[i] = (2 * g - r - b) / s; rb[i] = (r - b) / s
  }
  const sdOf = (m: Float32Array, r: number) => { const q = boxMean(L2, w, h, r); for (let i = 0; i < n; i++) q[i] = Math.sqrt(Math.max(0, q[i] - m[i] * m[i])); return q }
  const M = boxMean(L, w, h, r5), sd = sdOf(M, r5), M2 = boxMean(L, w, h, r12), sd2 = sdOf(M2, r12)
  const F = [M, sd, new Float32Array(n), sd2, boxMean(eg, w, h, r5), boxMean(rb, w, h, r5), new Float32Array(n), new Float32Array(n)]
  for (let i = 0; i < n; i++) {
    const m = M[i], s = sd[i]
    F[2][i] = (s / (m + 5)) * 4; F[3][i] = (sd2[i] / (M2[i] + 5)) * 4
    F[4][i] *= 10; F[5][i] *= 10
    F[6][i] = (m / 100) ** 2; F[7][i] = Math.log(s + 1)
    F[0][i] = m / 100; F[1][i] = s / 20
  }
  return F
}
function score(F: Float32Array[], m: Model, i: number): number {
  let s = m.w[NF]
  for (let k = 0; k < NF; k++) s += (m.w[k] * (F[k][i] - m.mu[k])) / m.sg[k]
  return s
}

/** solves A x = b (small, symmetric, regularised) */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length, M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k] }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r] }
  return x
}
/** logistic regression, Newton steps with a small ridge */
function fit(F: Float32Array[], neg: number[], pos: number[]): Model {
  const all = [...neg, ...pos], N = all.length, D = NF + 1
  const mu = F.map((f) => all.reduce((s, i) => s + f[i], 0) / N)
  const sg = F.map((f, k) => Math.sqrt(all.reduce((s, i) => s + (f[i] - mu[k]) ** 2, 0) / N) + 1e-6)
  const X = new Float64Array(N * D)
  all.forEach((i, j) => { for (let k = 0; k < NF; k++) X[j * D + k] = (F[k][i] - mu[k]) / sg[k]; X[j * D + NF] = 1 })
  let w = new Array<number>(D).fill(0)
  const lam = 1e-2 * N
  for (let it = 0; it < 12; it++) {
    const H = Array.from({ length: D }, (_, k) => Array.from({ length: D }, (_, l) => (k === l ? lam : 0))), G = w.map((v) => lam * v)
    for (let j = 0; j < N; j++) {
      let s = 0
      for (let k = 0; k < D; k++) s += w[k] * X[j * D + k]
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, s)))), e = p - (j < neg.length ? 0 : 1), q = p * (1 - p)
      for (let k = 0; k < D; k++) { const a = X[j * D + k]; G[k] += e * a; for (let l = 0; l <= k; l++) H[k][l] += q * a * X[j * D + l] }
    }
    for (let k = 0; k < D; k++) for (let l = 0; l < k; l++) H[l][k] = H[k][l]
    const dx = solve(H, G)
    w = w.map((v, k) => v - dx[k])
    if (Math.max(...dx.map(Math.abs)) < 1e-4) break
  }
  return { mu, sg, w }
}

/** index + 1 of the seed wood covering each pixel (0 = none), holes left out */
function rasterSeeds(seeds: SeedForest[], w: number, h: number, o: SatForestOptions): Int32Array {
  const lab = new Int32Array(w * h), px = (o.maxX - o.minX) / w, pz = (o.maxZ - o.minZ) / h
  seeds.forEach((s, k) => {
    const rings = [s.pts, ...(s.holes ?? [])]
    let z0 = Infinity, z1 = -Infinity
    for (let i = 1; i < s.pts.length; i += 2) { z0 = Math.min(z0, s.pts[i]); z1 = Math.max(z1, s.pts[i]) }
    for (let y = Math.max(0, Math.floor((o.maxZ - z1) / pz)); y <= Math.min(h - 1, Math.ceil((o.maxZ - z0) / pz)); y++) {
      const z = o.maxZ - (y + 0.5) * pz, xs: number[] = []
      for (const p of rings) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        if (p[i + 1] > z !== p[j + 1] > z) xs.push(p[i] + ((z - p[i + 1]) * (p[j] - p[i])) / (p[j + 1] - p[i + 1]))
      }
      xs.sort((a, b) => a - b)
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, Math.ceil((xs[i] - o.minX) / px - 0.5)), b = Math.min(w - 1, Math.floor((xs[i + 1] - o.minX) / px - 0.5))
        for (let x = a; x <= b; x++) lab[y * w + x] = k + 1
      }
    }
  })
  return lab
}

/** fixed-seed sample without repeats, at most `max` */
function sampleOf(list: number[], max: number): number[] {
  if (list.length <= max) return list
  let s = 12345
  for (let i = 0; i < max; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0
    const j = i + Math.floor((s / 4294967296) * (list.length - i)), v = list[i]
    list[i] = list[j]; list[j] = v
  }
  return list.slice(0, max)
}

/** flips the 4-connected patches of `v` smaller than `min` pixels */
function dropSmall(m: Uint8Array, w: number, h: number, v: 0 | 1, min: number): void {
  const seen = new Uint8Array(w * h), st: number[] = []
  for (let i0 = 0; i0 < w * h; i0++) {
    if (seen[i0] || m[i0] !== v) continue
    const comp = [i0]; seen[i0] = 1; st.push(i0)
    while (st.length) {
      const i = st.pop()!, x = i % w
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || seen[j] || m[j] !== v) continue
        seen[j] = 1; st.push(j); comp.push(j)
      }
    }
    if (comp.length < min) for (const i of comp) m[i] = v ? 0 : 1
  }
}
/** removes the parts narrower than about 2r (hedges, lone trees) */
function open(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const f = Float32Array.from(m), e = boxMean(f, w, h, r)
  for (let i = 0; i < f.length; i++) f[i] = e[i] > 0.999 ? 1 : 0
  const g = boxMean(f, w, h, r), o = new Uint8Array(w * h)
  for (let i = 0; i < o.length; i++) o[i] = g[i] > 1e-4 && m[i] ? 1 : 0
  return o
}

/** wood / open ground per image pixel, or null when there is nothing to learn from */
export function forestMask(img: Rgba, lab: Int32Array, mpp: number, o: Pick<SatForestOptions, 'minWood' | 'minClearing'> = {}): Uint8Array | null {
  const { width: w, height: h } = img, n = w * h
  const F = features(img, mpp), gen: Model = { mu: GEN_MU, sg: GEN_SG, w: GEN_W }
  const general = new Float32Array(n)
  let pos: number[] = [], neg: number[] = []
  for (let i = 0; i < n; i++) {
    if (!img.data[i * 4 + 3]) continue // outside the photo
    general[i] = score(F, gen, i)
    if (!lab[i]) neg.push(i)
    else if (general[i] > GEN_MIN) pos.push(i)
  }
  const min = Math.max(200, 8000 / (mpp * mpp)) // about 1 ha of each
  if (pos.length < min || neg.length < min) return null
  pos = sampleOf(pos, 15000); neg = sampleOf(neg, 15000)
  let m = fit(F, neg, pos)
  // coarse or outdated woods: twice, forget the examples the photo clearly contradicts
  for (let it = 0; it < 2; it++) {
    const p2 = pos.filter((i) => score(F, m, i) > -1), n2 = neg.filter((i) => score(F, m, i) < 1)
    if (p2.length < 200 || n2.length < 200) break
    pos = p2; neg = n2
    m = fit(F, neg, pos)
  }
  const raw = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    if (!img.data[i * 4 + 3]) { raw[i] = lab[i] ? 1 : 0; continue }
    const s = score(F, m, i)
    raw[i] = (lab[i] ? s > CUT : s > ADD && general[i] > GEN_MIN) ? 1 : 0
  }
  const sm = boxMean(raw, w, h, Math.max(1, Math.round(8 / mpp)))
  let out: Uint8Array = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = sm[i] > 0.5 ? 1 : 0
  out = open(out, w, h, Math.max(1, Math.round(9 / mpp)))
  dropSmall(out, w, h, 0, (o.minClearing ?? 600) / (mpp * mpp))
  dropSmall(out, w, h, 1, (o.minWood ?? 2500) / (mpp * mpp))
  return out
}

const ring = (p: number[], eps: number) => smoothRing(simplify([...p, p[0], p[1]], eps).slice(0, -2), 1)

export function detectSatForests(img: Rgba, seeds: SeedForest[], o: SatForestOptions): SatForestResult {
  const { width: w, height: h } = img, n = w * h
  const px = (o.maxX - o.minX) / w, pz = (o.maxZ - o.minZ) / h, cellM2 = px * pz
  const lab = rasterSeeds(seeds, w, h, o)
  const m = forestMask(img, lab, px, o)
  const same = () => seeds.map((s, k) => ({ pts: s.pts, holes: s.holes ?? [], from: k }))
  if (!m) return { forests: same(), cut: 0, added: 0, status: 'too-few' }
  let cut = 0, added = 0
  // each added pixel joins the known wood it touches (same tree type), the rest are new woods
  const own = new Int32Array(n), q: number[] = []
  for (let i = 0; i < n; i++) {
    if (lab[i] && !m[i]) cut++
    if (!m[i]) continue
    if (lab[i]) { own[i] = lab[i]; q.push(i) }
    else if (o.ok && !o.ok(o.minX + ((i % w) + 0.5) * px, o.maxZ - (Math.floor(i / w) + 0.5) * pz)) m[i] = 0
    else added++
  }
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % w
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && m[j] && !own[j]) { own[j] = own[i]; q.push(j) }
  }
  // outlines, wood by wood, inside its own box
  const K = seeds.length, box = new Int32Array((K + 1) * 4), total = new Int32Array(K + 1), diff = new Int32Array(K + 1), lost = new Int32Array(K + 1)
  for (let k = 0; k <= K; k++) { box[k * 4] = w; box[k * 4 + 1] = h; box[k * 4 + 2] = -1; box[k * 4 + 3] = -1 }
  for (let i = 0; i < n; i++) {
    if (lab[i]) { total[lab[i]]++; if (own[i] !== lab[i]) { diff[lab[i]]++; lost[lab[i]]++ } }
    if (!m[i]) continue
    const k = own[i], x = i % w, y = (i - x) / w
    if (k && !lab[i]) diff[k]++
    box[k * 4] = Math.min(box[k * 4], x); box[k * 4 + 1] = Math.min(box[k * 4 + 1], y)
    box[k * 4 + 2] = Math.max(box[k * 4 + 2], x); box[k * 4 + 3] = Math.max(box[k * 4 + 3], y)
  }
  const forests: SatForest[] = []
  const eps = Math.max(2, px)
  for (let k = 0; k <= K; k++) {
    // a wood the photo agrees with keeps its own outline; so does a small one the photo would mostly erase
    // (a copse is too few pixels to overrule the map)
    if (k && (diff[k] <= 0.03 * total[k] || total[k] * cellM2 < 2500 || (total[k] * cellM2 < 15000 && lost[k] > 0.5 * total[k]))) { forests.push({ pts: seeds[k - 1].pts, holes: seeds[k - 1].holes ?? [], from: k - 1 }); continue }
    const [x0, y0, x1, y1] = box.subarray(k * 4, k * 4 + 4)
    if (x1 < 0) continue
    const W = x1 - x0 + 1, H = y1 - y0 + 1, g = new Uint8Array(W * H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y1 - y) * w + x0 + x; if (m[i] && own[i] === k) g[y * W + x] = 1 } // row 0 = south
    for (const a of maskOutlines(g, W, H, px, 0, 0, k ? 1000 : o.minWood ?? 2500)) {
      const at = (p: number[]) => ring(p, eps).map((v, i) => Math.round((i % 2 ? (v * pz) / px + o.maxZ - (y1 + 1) * pz : v + o.minX + x0 * px) * 10) / 10)
      const pts = at(a.pts)
      if (pts.length >= 6) forests.push({ pts, holes: a.holes.map(at).filter((p) => p.length >= 6), from: k - 1 })
    }
  }
  return { forests, cut: cut * cellM2, added: added * cellM2, status: 'ok' }
}
