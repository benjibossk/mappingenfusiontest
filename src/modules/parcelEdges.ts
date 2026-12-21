// Grass strip round every crop parcel: between two parcels, and between a parcel and the road, a few metres stay
// uncropped (layout studied on the Belleau Wood map, where parcels are painted edge to edge with a grass strip).
// Pastures and orchards are grass already: no strip. The band is `under`: roads, yards and shoulders keep their pixels.
import { CODE_CROP, CODE_GREEN_CEREAL, CODE_PASTURE, CODE_PLOUGHED, CODE_RIPE_CEREAL, CODE_TILLED } from './bocage'

export interface EdgeBand { points: number[]; half: number; edge: number; core: string; under: true }

const CROPS = new Set([CODE_CROP, CODE_PLOUGHED, CODE_RIPE_CEREAL, CODE_TILLED, CODE_GREEN_CEREAL])

export function parcelEdgeMasks(areas: { kind: string; code?: number; pts: number[] }[], half = 2, edge = 1.5, core = 'Grass_01'): EdgeBand[] {
  const out: EdgeBand[] = []
  for (const a of areas) {
    if (a.kind !== 'field' || !CROPS.has(a.code ?? CODE_CROP) || a.pts.length < 6) continue
    const p = a.pts, n = p.length
    // a band is an open polyline: close the ring
    const points = p[0] === p[n - 2] && p[1] === p[n - 1] ? p : [...p, p[0], p[1]]
    out.push({ points, half, edge, core, under: true })
  }
  return out
}

/** surfaces a real parcel can take, by share. June 1944: cereals from green to straw, roots just planted on bare soil */
const TONES: Record<number, [string, number][]> = {
  [CODE_GREEN_CEREAL]: [['Grass_03', 0.45], ['Grass_02', 0.4], ['Crop_Field_02', 0.15]],
  [CODE_RIPE_CEREAL]: [['Grass_03', 0.7], ['Crop_Field_01', 0.3]],
  [CODE_TILLED]: [['Crop_Field_02', 0.75], ['Crop_Field_01', 0.25]],
  [CODE_PASTURE]: [['Grass_01', 0.8], ['Grass_02', 0.2]],
}
const REAL_CROPS = new Set<number>([CODE_GREEN_CEREAL, CODE_RIPE_CEREAL, CODE_TILLED])
type Parcel = { kind: string; code?: number; pts: number[] }
/** true on a map with real crop parcels (IGN): the only maps where the parcels are painted one by one */
const hasRealCrops = (areas: Parcel[]) => areas.some((a) => a.kind === 'field' && REAL_CROPS.has(a.code ?? -1))

/** the coarse surface grid keeps grass under the real crops: they are painted by parcelFillMasks, and the grid
 *  cells would spill past the clean parcel edge in 8 m steps */
export const coarseParcels = <T extends Parcel>(areas: T[]): T[] =>
  areas.map((a) => (a.kind === 'field' && REAL_CROPS.has(a.code ?? -1) ? { ...a, code: CODE_PASTURE } : a))

/** engine blocks touched by a polygon (inside sampled every blockM / 8, plus its outline) */
function polyBlocks(p: number[], box: number[], blockM: number): Set<string> {
  const out = lineBlocks([...p, p[0], p[1]], 0, blockM), st = blockM / 8, n = p.length
  for (let z = Math.floor(box[1] / st) * st + st / 2; z < box[3]; z += st) for (let x = Math.floor(box[0] / st) * st + st / 2; x < box[2]; x += st) {
    let inside = false
    for (let i = 0, j = n - 2; i < n; j = i, i += 2)
      if (p[i + 1] > z !== p[j + 1] > z && x < p[i] + ((z - p[i + 1]) / (p[j + 1] - p[i + 1])) * (p[j] - p[i])) inside = !inside
    if (inside) out.add(Math.floor(x / blockM) + ',' + Math.floor(z / blockM))
  }
  return out
}
/** engine blocks touched by a polyline of half width r */
function lineBlocks(p: number[], r: number, blockM: number): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 8))
    for (let s = 0; s <= k; s++) {
      const x = p[i] + (dx * s) / k, z = p[i + 1] + (dz * s) / k
      for (const ox of [-r, r]) for (const oz of [-r, r]) out.add(Math.floor((x + ox) / blockM) + ',' + Math.floor((z + oz) / blockM))
    }
  }
  return out
}

export interface FillLine { points: number[]; half: number; edge: number; core: string; side?: string }

/** Belleau Wood look: every real parcel is one surface edge to edge, and two parcels side by side differ when their
 *  crop allows it. Same input, same surfaces (the draw comes from the parcel position).
 *  The engine takes 4 painted surfaces per block (63 px, 128 m on our terrains): a fifth one is cut out of the block
 *  as a square notch in the field. So a parcel first takes the surface that overflows the fewest blocks, counting
 *  the grass, the `lines` (roads, tracks) and the parcels already painted. */
export function parcelFillMasks(areas: Parcel[], lines: FillLine[] = [], near = 8, blockM = 128, max = 4): (EdgeBand & { fill: true })[] {
  if (!hasRealCrops(areas)) return []
  const used = new Map<string, Set<string>>()
  const mark = (b: string, name: string) => { let s = used.get(b); if (!s) used.set(b, s = new Set(['Grass_01'])); s.add(name) }
  for (const l of lines) for (const b of lineBlocks(l.points, l.half + l.edge, blockM)) { mark(b, l.core); if (l.side) mark(b, l.side) }
  const done: { box: [number, number, number, number]; core: string }[] = []
  const out: (EdgeBand & { fill: true })[] = []
  // crops first: a pasture can always fall back on the grass that is there anyway
  const todo = areas.filter((a) => a.kind === 'field' && TONES[a.code ?? -1] && a.pts.length >= 6)
  for (const a of [...todo.filter((q) => q.code !== CODE_PASTURE), ...todo.filter((q) => q.code === CODE_PASTURE)]) {
    const tones = TONES[a.code!]
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < a.pts.length; i += 2) {
      x0 = Math.min(x0, a.pts[i]); x1 = Math.max(x1, a.pts[i]); z0 = Math.min(z0, a.pts[i + 1]); z1 = Math.max(z1, a.pts[i + 1])
    }
    const blocks = polyBlocks(a.pts, [x0, z0, x1, z1], blockM)
    const over = tones.map(([n]) => { let c = 0; for (const b of blocks) { const s = used.get(b); if (s && !s.has(n) && s.size >= max) c++ } return c })
    const least = Math.min(...over)
    const fit = tones.filter((_, i) => over[i] === least)
    const taken = new Set<string>()
    // a pasture keeps its draw: grass next to grass is what the bocage looks like
    if (a.code !== CODE_PASTURE) for (const d of done) if (d.box[0] < x1 + near && d.box[2] > x0 - near && d.box[1] < z1 + near && d.box[3] > z0 - near) taken.add(d.core)
    const free = fit.filter(([n]) => !taken.has(n))
    const pool = free.length ? free : fit
    const h = Math.sin(x0 * 12.9898 + z0 * 78.233) * 43758.5453
    let u = (h - Math.floor(h)) * pool.reduce((s, [, w]) => s + w, 0)
    const core = (pool.find(([, w]) => (u -= w) < 0) ?? pool[pool.length - 1])[0]
    for (const b of blocks) mark(b, core)
    done.push({ box: [x0, z0, x1, z1], core })
    out.push({ points: a.pts, half: 0, edge: 0, core, under: true, fill: true })
  }
  return out
}
