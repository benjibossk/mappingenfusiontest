// Flooded land (a marsh outline with a fixed water level): the surface is a set of plain rectangles at that level.
// Nothing is carved and nothing is cut: ground above the level simply hides the sheet, so roads on their banks,
// farm mounds and islands stay dry. The vanilla lake generator takes at most 60 points about 26 m apart, hence tiles.
import type { ProjectShape } from '../project'
import { WATER_TYPES } from './water'

export interface FloodArea { id: string; pts: number[]; level: number }
interface Grid { cols: number; rows: number; step: number; minX: number; minZ: number }
type Rect = [number, number, number, number]

export const FLOOD_TILE = 384 // m, longest side of one sheet (4 x 384 / 26 = 59 points)
const BLOCK = 12 // m, size of the blocks the sheets are made of (FLOOD_TILE is a power of two of them: tiles halve exactly)
const SHALLOW = 0.05 // m, less water than this is not worth a sheet

/** rectangles [x0, z0, x1, z1] that cover the ground of the outline lying under the level, and no low ground outside it */
export function floodRects(f: FloodArea, H: ArrayLike<number>, g: Grid): Rect[] {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
  for (let i = 0; i < f.pts.length; i += 2) { x0 = Math.min(x0, f.pts[i]); x1 = Math.max(x1, f.pts[i]); z0 = Math.min(z0, f.pts[i + 1]); z1 = Math.max(z1, f.pts[i + 1]) }
  const gx1 = g.minX + (g.cols - 1) * g.step, gz1 = g.minZ + (g.rows - 1) * g.step
  x0 = g.minX + Math.floor((Math.max(x0, g.minX) - g.minX) / BLOCK) * BLOCK
  z0 = g.minZ + Math.floor((Math.max(z0, g.minZ) - g.minZ) / BLOCK) * BLOCK
  const nc = Math.floor((Math.min(x1, gx1) - x0) / BLOCK), nr = Math.floor((Math.min(z1, gz1) - z0) / BLOCK)
  if (nc < 1 || nr < 1) return []
  // one block: 1 = has flooded ground, 2 = mostly low ground that stayed dry (never covered), 0 = high ground
  const kind = new Uint8Array(nc * nr), per = Math.max(2, Math.round(BLOCK / g.step)), n = f.pts.length / 2
  const inArea = new Int16Array(nc * nr), low = new Int16Array(nc * nr)
  for (let r = 0; r < nr * per; r++) {
    const z = z0 + ((r + 0.5) * BLOCK) / per, cross: number[] = []
    for (let i = 0, j = n - 1; i < n; j = i, i++) {
      const az = f.pts[i * 2 + 1], bz = f.pts[j * 2 + 1]
      if (az > z !== bz > z) cross.push(f.pts[i * 2] + ((z - az) / (bz - az)) * (f.pts[j * 2] - f.pts[i * 2]))
    }
    cross.sort((a, b) => a - b)
    let k = 0
    for (let c = 0; c < nc * per; c++) {
      const x = x0 + ((c + 0.5) * BLOCK) / per
      while (k < cross.length && cross[k] <= x) k++
      const h = H[Math.min(g.rows - 1, Math.round((z - g.minZ) / g.step)) * g.cols + Math.min(g.cols - 1, Math.round((x - g.minX) / g.step))]
      if (h > f.level - SHALLOW) continue
      const b = Math.floor(r / per) * nc + Math.floor(c / per)
      if (k % 2) inArea[b]++; else low[b]++
    }
  }
  for (let b = 0; b < kind.length; b++) kind[b] = low[b] > inArea[b] ? 2 : inArea[b] ? 1 : 0
  // the traced outline is good to some 25 m: low ground that close to the water may be covered (fewer, larger sheets)
  const first = kind.slice()
  for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
    if (first[r * nc + c] !== 2) continue
    search: for (let i = Math.max(0, r - 2); i <= Math.min(nr - 1, r + 2); i++) for (let j = Math.max(0, c - 2); j <= Math.min(nc - 1, c + 2); j++) if (first[i * nc + j] === 1) { kind[r * nc + c] = 0; break search }
  }
  // regular tiles, trimmed to what they flood; a tile with low dry ground in it is cut in four until it has none
  const out: Rect[] = [], max = Math.floor(FLOOD_TILE / BLOCK)
  const tile = (c0: number, r0: number, size: number) => {
    let a = Infinity, b = Infinity, c = -1, d = -1, keepDry = false
    for (let r = r0; r < Math.min(nr, r0 + size); r++) for (let q = c0; q < Math.min(nc, c0 + size); q++) if (kind[r * nc + q] === 1) { a = Math.min(a, q); c = Math.max(c, q); b = Math.min(b, r); d = Math.max(d, r) }
    if (c < 0) return
    for (let r = b; r <= d && !keepDry; r++) for (let q = a; q <= c; q++) if (kind[r * nc + q] === 2) { keepDry = true; break }
    if (!keepDry) { out.push([x0 + a * BLOCK, z0 + b * BLOCK, x0 + (c + 1) * BLOCK, z0 + (d + 1) * BLOCK]); return }
    const h = size / 2
    tile(c0, r0, h); tile(c0 + h, r0, h); tile(c0, r0 + h, h); tile(c0 + h, r0 + h, h)
  }
  for (let r = 0; r < nr; r += max) for (let c = 0; c < nc; c += max) tile(c, r, max)
  return out
}

/** the sheets as vanilla lakes; the lift may be negative: a corner under a bank still lies at the water level */
export function floodShapes(floods: FloodArea[], H: ArrayLike<number>, g: Grid, groundAt: (x: number, z: number) => number): ProjectShape[] {
  const out: ProjectShape[] = [], r2 = (v: number) => Math.round(v * 100) / 100
  for (const f of floods) floodRects(f, H, g).forEach(([x0, z0, x1, z1], k) => {
    const pts: number[] = []
    // clockwise seen from above, like the other lakes
    const side = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 26))
      for (let i = 0; i < n; i++) pts.push(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)
    }
    side(x0, z0, x0, z1); side(x0, z1, x1, z1); side(x1, z1, x1, z0); side(x1, z0, x0, z0)
    const lift: number[] = []
    for (let i = 0; i < pts.length; i += 2) lift.push(r2(f.level - groundAt(pts[i], pts[i + 1])))
    out.push({ id: `FLOOD_${f.id}_${k + 1}`, kind: 'polyline', closed: true, points: pts.map(r2), generator: WATER_TYPES.lake.generator, lift })
  })
  return out
}

/** deck height of a bridge: the mean of its two roads, read behind the dip of the river banks */
export function deckHeight(at: (x: number, z: number) => number, from: [number, number], to: [number, number], step: number): number {
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, ux = ((to[0] - from[0]) / L) * (APPROACH + step), uz = ((to[1] - from[1]) / L) * (APPROACH + step)
  return (at(from[0] - ux, from[1] - uz) + at(to[0] + ux, to[1] + uz)) / 2
}
/** metres behind a bridge end where the road bed is no longer dipped by the river bank (one grid step is added: heights are read between two points) */
const APPROACH = 15
/** the raised bed runs one grid cell (its diagonal) under the deck, so that no low point is read at the very end, but never
 *  past a quarter of the span; there it stays LOW metres under the deck surface */
const END = 1.42, LOW = 0.05
function heightAt(H: ArrayLike<number>, g: Grid, x: number, z: number) {
  const u = Math.max(0, Math.min(g.cols - 1.001, (x - g.minX) / g.step)), v = Math.max(0, Math.min(g.rows - 1.001, (z - g.minZ) / g.step))
  const c = Math.floor(u), r = Math.floor(v), a = u - c, b = v - r, k = r * g.cols + c
  return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + g.cols] * (1 - a) + H[k + g.cols + 1] * a) * b
}
/** the road ends of a bridge inside flooded land: the river banks dip there. Each end ramps from the road's own height APPROACH
 *  metres back to one deck height, the mean of the two sides; the bed stays `over` metres above the water for `back` metres
 *  behind each end, with 1:2 sides. A gap with its own `level` (bridge parcel of a plan) ramps to that height, in flooded
 *  land or not. Heights changed in place. */
export function raiseBridgeEnds(floods: FloodArea[], H: number[] | Float32Array, g: Grid, gaps: { id: string; from: [number, number]; to: [number, number]; level?: number }[], half: (id: string) => number | undefined, over = 0.5, back = 30) {
  const inside = (p: number[], x: number, z: number) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c }
  for (const q of gaps) {
    const w = half(q.id), L = Math.hypot(q.to[0] - q.from[0], q.to[1] - q.from[1])
    if (!w || L < 2) continue
    const f = floods.find((a) => inside(a.pts, ...q.from) || inside(a.pts, ...q.to))
    if (!f && q.level === undefined) continue
    const low = f ? f.level + over : -Infinity, ramp = APPROACH + g.step, ux = (q.to[0] - q.from[0]) / L, uz = (q.to[1] - q.from[1]) / L, side = w + 1, reach = back + side + 8
    const road = (p: [number, number], s: number) => Math.max(low, heightAt(H, g, p[0] + ux * s * ramp, p[1] + uz * s * ramp))
    const ends = [[q.from, -1, road(q.from, -1)], [q.to, 1, road(q.to, 1)]] as [[number, number], number, number][], deck = q.level ?? (ends[0][2] + ends[1][2]) / 2
    const under = Math.max(1, Math.min(END * g.step, L / 4))
    for (const [[x, z], s, far] of ends) {
      const c0 = Math.max(0, Math.floor((x - reach - g.minX) / g.step)), c1 = Math.min(g.cols - 1, Math.ceil((x + reach - g.minX) / g.step))
      const r0 = Math.max(0, Math.floor((z - reach - g.minZ) / g.step)), r1 = Math.min(g.rows - 1, Math.ceil((z + reach - g.minZ) / g.step))
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const dx = g.minX + c * g.step - x, dz = g.minZ + r * g.step - z
        const along = (dx * ux + dz * uz) * s, off = Math.abs(dx * uz - dz * ux)
        if (along < -under || along > back) continue
        const top = along < ramp ? deck + ((far - deck) * Math.max(0, along)) / ramp : low
        const h = top - (along < 0 ? LOW : 0) - Math.max(0, off - side) / 2, k = r * g.cols + c
        if (h > top - 2.5 && H[k] < h) H[k] = h
      }
    }
  }
}
