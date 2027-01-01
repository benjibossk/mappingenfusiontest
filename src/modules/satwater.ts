// A river traced on the aerial photo from a few clicks: the path follows the water between the clicks, then
// each bank is found on both sides, which gives the centre line and the width at every point.
// The photo alone cannot find the rivers (shadows and dark crops look like water), and it does not beat the
// outlines OpenStreetMap already has: so the user shows the water, the photo only gives its course and width.
// Pure module: no DOM. Image row 0 = north, points in world metres.
import type { Rgba } from './satmask'
import { simplify } from './imageMap'

export interface SatRiverOptions {
  /** world extent covered by the image */
  minX: number; minZ: number; maxX: number; maxZ: number
  /** widest half river looked for, metres (default 150) */
  maxHalf?: number
}
export interface SatRiver {
  pts: number[]; widths: number[]
  /** median width, metres */
  width: number
  /** share of the course where the ground under the path does not look like the clicked water (trees, bridge, shortcut) */
  doubt: number
}

const CAP = 40 // colour distance over which everything costs the same
const DOUBT = 14

/** CIE Lab of the photo window, 3 x 3 mean */
function labOf(img: Rgba, x0: number, y0: number, w: number, h: number): Float32Array {
  const lin = new Float32Array(256).map((_, v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  const f = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
  const a = new Float32Array(w * h * 3), o = new Float32Array(w * h * 3)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y + y0) * img.width + x + x0) * 4, r = lin[img.data[i]], g = lin[img.data[i + 1]], b = lin[img.data[i + 2]], k = (y * w + x) * 3
    const X = f((0.4125 * r + 0.3576 * g + 0.1804 * b) / 0.9505), Y = f(0.2127 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9503 * b) / 1.089)
    // colour counts a little more than brightness: the shade of the bank trees lies on the water
    a[k] = 116 * Y - 16; a[k + 1] = 750 * (X - Y); a[k + 2] = 300 * (Y - Z)
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0, n = 0
    for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) { s += a[(v * w + u) * 3 + c]; n++ }
    o[(y * w + x) * 3 + c] = s / n
  }
  return o
}
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0 }

/** cheapest path between two pixels, 8 neighbours */
function cheapest(cost: Float32Array, w: number, h: number, from: number, to: number): number[] {
  const D = new Float64Array(w * h).fill(Infinity), P = new Int32Array(w * h).fill(-1)
  const qi: number[] = [], qd: number[] = []
  const push = (d: number, i: number) => {
    let k = qi.length
    while (k > 0) { const p = (k - 1) >> 1; if (qd[p] <= d) break; qd[k] = qd[p]; qi[k] = qi[p]; k = p }
    qd[k] = d; qi[k] = i
  }
  const pop = (): [number, number] => {
    const d0 = qd[0], i0 = qi[0], d = qd.pop()!, i = qi.pop()!, n = qi.length
    if (n) {
      let k = 0
      for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && qd[c + 1] < qd[c]) c++; if (qd[c] >= d) break; qd[k] = qd[c]; qi[k] = qi[c]; k = c }
      qd[k] = d; qi[k] = i
    }
    return [d0, i0]
  }
  D[from] = 0; push(0, from)
  while (qi.length) {
    const [d, i] = pop()
    if (i === to) break
    if (d > D[i]) continue
    const x = i % w, y = (i - x) / w
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy
      if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= w || ny >= h) continue
      const j = ny * w + nx, nd = d + ((dx && dy ? Math.SQRT2 : 1) * (cost[i] + cost[j])) / 2
      if (nd < D[j]) { D[j] = nd; P[j] = i; push(nd, j) }
    }
  }
  const o: number[] = []
  for (let i = to; i >= 0; i = P[i]) o.push(i)
  return o.reverse()
}

/** distance (cells) from the centre line to the bank on one side, smooth along the river; d = rows of colour distance to the water */
function bank(d: Float32Array[], H: number): number[] {
  const n = d.length, back: Int16Array[] = [], J = 1.2
  const unary = (r: Float32Array) => {
    const u = new Float32Array(H).fill(99)
    let sum = 0
    for (let e = 0; e < H - 3; e++) {
      sum += r[e]
      let inside = 0, k = 0
      for (let q = Math.max(0, e - 2); q <= e; q++) { inside += r[q]; k++ }
      // a strong step at the bank, and only water before it
      u[e] = e ? inside / k - (r[e + 1] + r[e + 2] + r[e + 3]) / 3 + (0.35 * sum) / (e + 1) : 5
    }
    return u
  }
  let V = unary(d[0])
  for (let i = 1; i < n; i++) {
    const M = V.slice(), B = new Int16Array(H).map((_, e) => e), u = unary(d[i])
    for (let e = 1; e < H; e++) if (M[e - 1] + J < M[e]) { M[e] = M[e - 1] + J; B[e] = B[e - 1] }
    for (let e = H - 2; e >= 0; e--) if (M[e + 1] + J < M[e]) { M[e] = M[e + 1] + J; B[e] = B[e + 1] }
    for (let e = 0; e < H; e++) M[e] += u[e]
    back.push(B); V = M
  }
  let e = V.indexOf(Math.min(...V))
  const o = [e]
  for (let i = n - 2; i >= 0; i--) { e = back[i][e]; o.push(e) }
  return o.reverse().map((v) => v + 0.5)
}

/** clicks = flat X/Z in river order, at least two; null when they do not fit on the photo */
export function traceSatRiver(img: Rgba, clicks: number[], o: SatRiverOptions): SatRiver | null {
  const mx = (o.maxX - o.minX) / img.width, mz = (o.maxZ - o.minZ) / img.height
  const px: [number, number][] = []
  for (let i = 0; i + 1 < clicks.length; i += 2) {
    const x = Math.floor((clicks[i] - o.minX) / mx), y = Math.floor((o.maxZ - clicks[i + 1]) / mz), l = px[px.length - 1]
    if (x < 0 || y < 0 || x >= img.width || y >= img.height) return null
    if (!l || l[0] !== x || l[1] !== y) px.push([x, y])
  }
  if (px.length < 2) return null
  // window around the clicks, wide enough for a meander
  const pad = Math.ceil(400 / Math.min(mx, mz))
  const x0 = Math.max(0, Math.min(...px.map((p) => p[0])) - pad), y0 = Math.max(0, Math.min(...px.map((p) => p[1])) - pad)
  const w = Math.min(img.width, Math.max(...px.map((p) => p[0])) + pad + 1) - x0, h = Math.min(img.height, Math.max(...px.map((p) => p[1])) + pad + 1) - y0
  const lab = labOf(img, x0, y0, w, h), at = px.map(([x, y]) => (y - y0) * w + x - x0)
  // water colours shown by the clicks; one click on a tree or a bridge among several is not trusted
  let refs = at.map((i) => [lab[i * 3], lab[i * 3 + 1], lab[i * 3 + 2]])
  if (refs.length >= 4) {
    const m = [0, 1, 2].map((c) => median(refs.map((r) => r[c]))), ds = refs.map((r) => Math.hypot(r[0] - m[0], r[1] - m[1], r[2] - m[2])), lim = 8 + 2.5 * median(ds)
    refs = refs.filter((_, i) => ds[i] <= lim)
  }
  const dist = new Float32Array(w * h), cost = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) {
    let b = CAP
    for (const r of refs) b = Math.min(b, Math.hypot(lab[i * 3] - r[0], lab[i * 3 + 1] - r[1], lab[i * 3 + 2] - r[2]))
    dist[i] = b; cost[i] = 0.15 + (b / 12) ** 2
  }
  let line: number[] = []
  for (let k = 0; k + 1 < at.length; k++) line = line.concat(cheapest(cost, w, h, at[k], at[k + 1]).slice(k ? 1 : 0))
  const doubt = line.filter((i) => dist[i] > DOUBT).length / line.length
  // smoothed course, one cross-section every ~6 m
  const cx = line.map((i) => i % w), cy = line.map((i) => Math.floor(i / w)), r = Math.max(2, Math.round(18 / mx)), st = Math.max(1, Math.round(6 / mx)), C: [number, number][] = []
  for (let i = 0; ; i = Math.min(i + st, line.length - 1)) {
    const q = Math.min(r, i, line.length - 1 - i) // shorter window at the ends: they stay on the clicks
    let x = 0, y = 0
    for (let j = i - q; j <= i + q; j++) { x += cx[j]; y += cy[j] }
    C.push([x / (2 * q + 1), y / (2 * q + 1)])
    if (i === line.length - 1) break
  }
  const n = C.length, H = Math.max(8, Math.round((o.maxHalf ?? 150) / mx)), nor: [number, number][] = C.map((_, i) => {
    const a = C[Math.max(0, i - 1)], b = C[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]
  })
  // colours across the river, averaged over 5 sections; compared with the water on the axis nearby
  const W = 2 * H + 1, prof = new Float32Array(n * W * 3), axis: number[][] = []
  for (let i = 0; i < n; i++) for (let e = -H; e <= H; e++) {
    const x = Math.min(w - 1, Math.max(0, Math.round(C[i][0] + nor[i][0] * e))), y = Math.min(h - 1, Math.max(0, Math.round(C[i][1] + nor[i][1] * e)))
    for (let c = 0; c < 3; c++) prof[(i * W + e + H) * 3 + c] = lab[(y * w + x) * 3 + c]
  }
  const mean = (i: number, e: number, c: number) => { let s = 0, k = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) { s += prof[(j * W + e + H) * 3 + c]; k++ } return s / k }
  for (let i = 0; i < n; i++) axis.push([0, 1, 2].map((c) => median([mean(i, -1, c), mean(i, 0, c), mean(i, 1, c)])))
  const ref = axis.map((_, i) => [0, 1, 2].map((c) => median(axis.slice(Math.max(0, i - 7), i + 8).map((a) => a[c]))))
  const side = (s: 1 | -1, H1: number) => bank(axis.map((_, i) => new Float32Array(H1 + 1).map((_, e) => Math.min(25, Math.hypot(mean(i, s * e, 0) - ref[i][0], mean(i, s * e, 1) - ref[i][1], mean(i, s * e, 2) - ref[i][2])))), H1 + 1)
  // second pass within the usual width of this river: a pond behind a narrow dyke is not its other bank
  const first = side(1, H), other = side(-1, H), H2 = Math.min(H, Math.max(8, Math.ceil(1.5 * median(first.map((v, i) => v + other[i])))))
  const R = side(1, H2), L = side(-1, H2)
  const med = (v: number[], i: number) => median(v.slice(Math.max(0, i - 3), i + 4))
  const mid: number[] = [], full: number[] = []
  for (let i = 0; i < n; i++) {
    const a = med(R, i), b = med(L, i), e = (a - b) / 2
    mid.push(o.minX + (x0 + C[i][0] + nor[i][0] * e + 0.5) * mx, o.maxZ - (y0 + C[i][1] + nor[i][1] * e + 0.5) * mz)
    full.push(Math.max(3, (a + b) * mx))
  }
  // centre line between the banks, smoothed, then thinned out; the width follows the kept points
  const sm = mid.map((_, i) => { const k = i >> 1, q = Math.min(3, k, n - 1 - k); let s = 0; for (let j = k - q; j <= k + q; j++) s += mid[j * 2 + (i & 1)]; return s / (2 * q + 1) })
  const thinned = simplify(sm, 1.5), pts: number[] = [], widths: number[] = [], last = thinned.length - 2
  for (let i = 0, k = 0; i <= last; i += 2) {
    while (k < n - 1 && (sm[k * 2] !== thinned[i] || sm[k * 2 + 1] !== thinned[i + 1])) k++
    // points closer than this turn too sharply for the width: the water mesh would fold
    const gap = Math.max(8, 0.5 * full[k]), near = (x: number, z: number) => Math.hypot(thinned[i] - x, thinned[i + 1] - z) < gap
    if (i === last) while (pts.length > 2 && near(pts[pts.length - 2], pts[pts.length - 1])) { pts.length -= 2; widths.pop() }
    else if (i && near(pts[pts.length - 2], pts[pts.length - 1])) continue
    pts.push(thinned[i], thinned[i + 1]); widths.push(Math.round(full[k] * 10) / 10)
  }
  return { pts: pts.map((v) => Math.round(v * 10) / 10), widths, width: Math.round(median(full)), doubt }
}
