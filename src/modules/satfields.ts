// Field parcels and hedgerows read from the satellite / aerial image (bocage).
// Hedges show as thin dark lines between lighter fields: a pixel is "hedge" when it is clearly darker
// than its neighbourhood. The light regions they enclose are the parcels; the mask's skeleton gives the
// hedge polylines. Pure module: no DOM, works on an Rgba buffer.
import type { Rgba } from './satmask'

export interface SatFieldOptions {
  /** world extent covered by the image (image row 0 = north = maxZ) */
  minX: number; minZ: number; maxX: number; maxZ: number
  /** darkness needed against the local mean, 0-255 luma (default 14) */
  contrast?: number
  /** local mean window radius in pixels (default 6) */
  radius?: number
  /** parcel area bounds in m² (default 2 000 - 250 000) */
  minArea?: number; maxArea?: number
  /** shortest hedge kept, metres (default 25) */
  minHedge?: number
  /** widest gap between two hedge pieces bridged into one line, metres (default 30) */
  gap?: number
  /** keep a parcel / hedge point only when this holds (land, farmable, inside the zone...) */
  ok?: (x: number, z: number) => boolean
}
export interface SatFieldResult { fields: number[][][]; hedges: number[][][]; hedgeShare: number }

function luma(img: Rgba): Float32Array {
  const n = img.width * img.height, L = new Float32Array(n), d = img.data
  for (let i = 0; i < n; i++) L[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]
  return L
}
/** box mean via an integral image */
function localMean(L: Float32Array, w: number, h: number, r: number): Float32Array {
  const I = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++) {
    let row = 0
    for (let x = 0; x < w; x++) { row += L[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row }
  }
  const M = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1)
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1)
      const s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]
      M[y * w + x] = s / ((x1 - x0) * (y1 - y0))
    }
  }
  return M
}
function morph(m: Uint8Array, w: number, h: number, dilate: boolean): Uint8Array {
  const o = new Uint8Array(m.length), v = dilate ? 1 : 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    let r = m[i]
    if (r !== v) for (let dy = -1; dy <= 1 && r !== v; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy
      if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
      if (m[yy * w + xx] === v) { r = v; break }
    }
    o[i] = r
  }
  return o
}
/** Zhang-Suen thinning, in place */
function thin(m: Uint8Array, w: number, h: number) {
  const P = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[y * w + x])
  for (let changed = true; changed;) {
    changed = false
    for (const pass of [0, 1]) {
      const del: number[] = []
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!m[y * w + x]) continue
        const p = [P(x, y - 1), P(x + 1, y - 1), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1), P(x - 1, y + 1), P(x - 1, y), P(x - 1, y - 1)]
        const B = p.reduce((a, b) => a + b, 0)
        if (B < 2 || B > 6) continue
        let A = 0
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++
        if (A !== 1) continue
        if (pass === 0 ? p[0] * p[2] * p[4] || p[2] * p[4] * p[6] : p[0] * p[2] * p[6] || p[0] * p[4] * p[6]) continue
        del.push(y * w + x)
      }
      for (const i of del) m[i] = 0
      if (del.length) changed = true
    }
  }
}
function dp(pts: number[][], eps: number): number[][] {
  if (pts.length < 3) return pts
  const [a, b] = [pts[0], pts[pts.length - 1]]
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1e-9
  let best = -1, bi = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dz * (pts[i][0] - a[0]) - dx * (pts[i][1] - a[1])) / len
    if (d > best) { best = d; bi = i }
  }
  if (best <= eps) return [a, b]
  return [...dp(pts.slice(0, bi + 1), eps).slice(0, -1), ...dp(pts.slice(bi), eps)]
}
/** outer boundary of a labelled region (Moore neighbour tracing), pixel corners */
function traceOuter(lab: Int32Array, w: number, h: number, id: number, start: number): number[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && lab[y * w + x] === id
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]
  const sx = start % w, sy = (start / w) | 0
  const out: number[][] = [[sx, sy]]
  let x = sx, y = sy, d = 6 // came from the left / above: start searching up
  for (let guard = 0; guard < 4 * w * h; guard++) {
    let found = false
    for (let k = 0; k < 8; k++) {
      const nd = (d + 6 + k) % 8 // turn left first
      const nx = x + dirs[nd][0], ny = y + dirs[nd][1]
      if (at(nx, ny)) { x = nx; y = ny; d = nd; found = true; break }
    }
    if (!found || (x === sx && y === sy)) break
    out.push([x, y])
  }
  return out
}

/** removes 8-connected pieces smaller than `min` pixels */
function dropSpecks(m: Uint8Array, w: number, h: number, min: number): Uint8Array {
  const seen = new Uint8Array(m.length), st: number[] = [], piece: number[] = []
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue
    piece.length = 0; st.push(s); seen[s] = 1
    while (st.length) {
      const i = st.pop()!, x = i % w, y = (i / w) | 0
      piece.push(i)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
        const j = yy * w + xx
        if (m[j] && !seen[j]) { seen[j] = 1; st.push(j) }
      }
    }
    if (piece.length < min) for (const i of piece) m[i] = 0
  }
  return m
}
/** joins skeleton ends to the nearest hedge pixel ahead (within `gap` px, within 45 deg of the line's heading), drawn into `m` */
function bridgeGaps(m: Uint8Array, w: number, h: number, gap: number) {
  const sk = m.slice()
  thin(sk, w, h)
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && sk[y * w + x] === 1
  const nbs = (x: number, y: number) => {
    const r: number[][] = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(x + dx, y + dy)) r.push([x + dx, y + dy])
    return r
  }
  const lines: number[][][] = []
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!sk[y * w + x] || nbs(x, y).length !== 1) continue
    // walk back along the line to get its heading and the pixels that belong to it
    const own = new Set<number>([y * w + x])
    let cx = x, cy = y
    for (let k = 0; k < gap + 4; k++) {
      const nx = nbs(cx, cy).find(([a, b]) => !own.has(b * w + a))
      if (!nx) break
      ;[cx, cy] = nx; own.add(cy * w + cx)
    }
    let hx = x - cx, hy = y - cy
    const hl = Math.hypot(hx, hy)
    if (hl < 3) continue
    hx /= hl; hy /= hl
    let best = Infinity, bx = 0, by = 0
    for (let dy = -gap; dy <= gap; dy++) for (let dx = -gap; dx <= gap; dx++) {
      const xx = x + dx, yy = y + dy
      if (!at(xx, yy) || own.has(yy * w + xx)) continue
      const dl = Math.hypot(dx, dy)
      if (dl > gap || dl < 1.5 || (dx * hx + dy * hy) / dl < 0.7) continue
      if (dl < best) { best = dl; bx = xx; by = yy }
    }
    if (best < Infinity) lines.push([[x, y], [bx, by]])
  }
  for (const [[x0, y0], [x1, y1]] of lines) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let k = 0; k <= steps; k++) m[Math.round(y0 + (y1 - y0) * k / steps) * w + Math.round(x0 + (x1 - x0) * k / steps)] = 1
  }
}

export function detectSatFields(img: Rgba, o: SatFieldOptions): SatFieldResult {
  const w = img.width, h = img.height, n = w * h
  const mx = (o.maxX - o.minX) / w, mz = (o.maxZ - o.minZ) / h, pxArea = mx * mz
  const wx = (px: number) => o.minX + (px + 0.5) * mx, wz = (py: number) => o.maxZ - (py + 0.5) * mz
  const ok = o.ok ?? (() => true)
  const L = luma(img), r0 = o.radius ?? 6, c = o.contrast ?? 14, d = img.data
  // hedge = darker than the surroundings at one of several scales (a thin row of trees against a 30 m window,
  // a wide wooded bank against a 100 m one), contrast scaled by the local spread so dull 1944 prints and
  // bright modern orthophotos read alike; green-ish only (not a shadowed roof or a dark road)
  const scales = [r0, r0 * 2].map((r) => {
    const M = localMean(L, w, h, r), L2 = new Float32Array(n)
    for (let i = 0; i < n; i++) L2[i] = L[i] * L[i]
    const M2 = localMean(L2, w, h, r), S = new Float32Array(n)
    for (let i = 0; i < n; i++) S[i] = Math.sqrt(Math.max(0, M2[i] - M[i] * M[i]))
    return { M, S }
  })
  let hedge: Uint8Array = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (d[i * 4 + 1] + 6 < d[i * 4 + 2]) continue
    for (const { M, S } of scales) {
      const need = Math.min(c, Math.max(c * 0.5, S[i] * 0.6))
      if (L[i] < M[i] - need) { hedge[i] = 1; break }
    }
  }
  hedge = morph(morph(hedge, w, h, true), w, h, false) // close small gaps in the lines
  // drop specks (single trees, cattle): a hedge piece must be at least ~3 px long
  hedge = dropSpecks(hedge, w, h, 6)
  // bridge the gaps between trees: a line end is extended to the nearest other line ahead of it
  bridgeGaps(hedge, w, h, Math.max(2, Math.round((o.gap ?? 30) / Math.max(mx, mz))))
  const sealed = morph(hedge, w, h, true) // parcels must not leak through a missing tree
  let share = 0
  for (let i = 0; i < n; i++) share += hedge[i]
  // parcels = 4-connected regions of non-hedge
  const lab = new Int32Array(n).fill(-1), stack: number[] = []
  const fields: number[][][] = [], keepLab = new Set<number>()
  const minA = o.minArea ?? 2000, maxA = o.maxArea ?? 250000
  let id = 0
  for (let s = 0; s < n; s++) {
    if (sealed[s] || lab[s] >= 0) continue
    lab[s] = id; stack.push(s)
    let cnt = 0, cx = 0, cy = 0
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i / w) | 0
      cnt++; cx += x; cy += y
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && !sealed[j] && lab[j] < 0) { lab[j] = id; stack.push(j) }
    }
    const area = cnt * pxArea
    if (area >= minA && area <= maxA && ok(wx(cx / cnt), wz(cy / cnt))) {
      const ring = dp(traceOuter(lab, w, h, id, s), 1.2).map(([x, y]) => [Math.round(wx(x) * 10) / 10, Math.round(wz(y) * 10) / 10])
      if (ring.length >= 4) { ring.push([...ring[0]]); fields.push(ring); keepLab.add(id) }
    }
    id++
  }
  // hedges = skeleton of the hedge pixels that border a kept parcel
  const near = new Uint8Array(n)
  for (let i = 0; i < n; i++) if (keepLab.has(lab[i])) near[i] = 1
  let zone: Uint8Array = near
  for (let k = 0; k < 3; k++) zone = morph(zone, w, h, true)
  const sk = new Uint8Array(n)
  for (let i = 0; i < n; i++) sk[i] = hedge[i] && zone[i] ? 1 : 0
  thin(sk, w, h)
  const nb = (i: number) => {
    const x = i % w, y = (i / w) | 0, r: number[] = []
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const xx = x + dx, yy = y + dy
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && sk[yy * w + xx]) r.push(yy * w + xx)
    }
    return r
  }
  const seen = new Uint8Array(n), hedges: number[][][] = []
  const minLen = o.minHedge ?? 25
  const walk = (s: number) => {
    seen[s] = 1
    for (const first of nb(s)) {
      if (seen[first]) continue
      const chain = [s, first]; seen[first] = 1
      for (let cur = first; nb(cur).length <= 2;) {
        const nx = nb(cur).filter((j) => !seen[j])
        if (!nx.length) break
        cur = nx[0]; seen[cur] = 1; chain.push(cur)
      }
      emit(chain)
    }
  }
  const emit = (chain: number[]) => {
    const pts = dp(chain.map((i) => [wx(i % w), wz((i / w) | 0)]), Math.max(mx, mz) * 1.0)
    let len = 0
    for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])
    if (len >= minLen) hedges.push(pts.map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]))
  }
  // ends and junctions first, then leftover loops
  for (let i = 0; i < n; i++) if (sk[i] && !seen[i] && nb(i).length !== 2) walk(i)
  for (let i = 0; i < n; i++) if (sk[i] && !seen[i]) walk(i)
  return { fields, hedges, hedgeShare: share / n }
}

/** joins 2-point segments sharing ends into polylines; a chain stops at a junction or a sharp turn (>60°); chains shorter than `minLen` dropped */
export function joinSegments(segs: number[][][], minLen: number): number[][][] {
  const key = (q: number[]) => `${Math.round(q[0])},${Math.round(q[1])}`
  const at = new Map<string, number[]>()
  segs.forEach((s, i) => { for (const q of s) { const k = key(q); const l = at.get(k); if (l) l.push(i); else at.set(k, [i]) } })
  const used = new Uint8Array(segs.length), out: number[][][] = []
  const turnOk = (a: number[], b: number[], c: number[]) => {
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]
    return (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) || 1) > 0.5
  }
  const grow = (chain: number[][]) => {
    for (;;) {
      const end = chain[chain.length - 1], l = at.get(key(end))
      if (!l || l.length !== 2) return
      const j = l.find((i) => !used[i])
      if (j === undefined) return
      const s = segs[j], nxt = key(s[0]) === key(end) ? s[1] : s[0]
      if (chain.length >= 2 && !turnOk(chain[chain.length - 2], end, nxt)) return
      used[j] = 1; chain.push(nxt)
    }
  }
  segs.forEach((s, i) => {
    if (used[i]) return
    used[i] = 1
    const chain = [s[0], s[1]]
    grow(chain); chain.reverse(); grow(chain)
    let len = 0
    for (let k = 1; k < chain.length; k++) len += Math.hypot(chain[k][0] - chain[k - 1][0], chain[k][1] - chain[k - 1][1])
    if (len >= minLen) out.push(chain)
  })
  return out
}

/** two parcels facing across one hedge each trace their own border: keep one of two parallel segments closer than `d` */
export function dropTwinSegments(segs: number[][][], d: number): number[][][] {
  const cell = Math.max(d, 1), grid = new Map<string, number[][][]>(), out: number[][][] = []
  const near = (p: number[], s: number[][]) => {
    const [a, b] = s, vx = b[0] - a[0], vz = b[1] - a[1], L = vx * vx + vz * vz || 1
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / L))
    return Math.hypot(a[0] + t * vx - p[0], a[1] + t * vz - p[1]) < d
  }
  for (const s of segs) {
    const len = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]), n = Math.max(2, Math.ceil(len / cell))
    let hit = 0
    for (let k = 0; k <= n; k++) {
      const p = [s[0][0] + (s[1][0] - s[0][0]) * k / n, s[0][1] + (s[1][1] - s[0][1]) * k / n]
      const cx = Math.floor(p[0] / cell), cz = Math.floor(p[1] / cell)
      let f = false
      for (let i = -1; i <= 1 && !f; i++) for (let j = -1; j <= 1 && !f; j++) f = (grid.get(`${cx + i},${cz + j}`) ?? []).some((o) => near(p, o))
      if (f) hit++
    }
    if (hit > (n + 1) / 2) continue
    out.push(s)
    for (let k = 0; k <= n; k++) {
      const key = `${Math.floor((s[0][0] + (s[1][0] - s[0][0]) * k / n) / cell)},${Math.floor((s[0][1] + (s[1][1] - s[0][1]) * k / n) / cell)}`
      const l = grid.get(key); if (l) { if (!l.includes(s)) l.push(s) } else grid.set(key, [s])
    }
  }
  return out
}
