// WW2 Normandy ensembles (public/parcels/ww2-normandy*.json) placed by hand like the library parcels, with what the
// objects alone cannot carry: `roads` (splines), `cuts` (ditch / stream / pond) and `craters`.
// - the relief is never levelled under an ensemble: every object follows the ground, heights are offsets from it;
// - cuts and craters are only in the 1 m height patches (heightpatch.txt): the main grid (about 8 m) cannot hold a
//   1.6 m ditch, and leaving it untouched keeps "ground" = the natural ground the item heights are measured from.
// Pure (no DOM).

import { AIR_MARGIN, airFootprint, clearAirfield, type ClearReport, type ClearWorld } from './airClear'
import type { Grid } from './island'
import type { ProjectEntity, ProjectShape } from '../project'
import type { Composition, CompoCut, ParcelCategory } from '../library/schema'
import type { ZoneItem } from './zones'
import { toWorld } from './gen-common'
import { roadShapes, type Road, type RoadType } from './roads'
import { WATER_TYPES } from './water'
import { parcelCorners } from '../library/parcelLib'

/** as shipped in public/parcels (frame of src/parcels.ts: metres, +Z = street, not centred on the bounds) */
export interface EnsembleJson {
  name: string
  cat?: string
  tags?: string[]
  bounds: number[] // minX minZ maxX maxZ
  items: { p: string; x: number; z: number; y?: number; yaw: number; pitch?: number; roll?: number; w?: number; d?: number; c?: number[]; pad?: boolean }[] // w, d, c: footprint and its centre; pad: level the ground under it, whatever the model
  roads?: { surface: string; width: number; points: number[][] }[]
  cuts?: { kind: CompoCut['kind']; width: number; depth: number; points: number[][] }[]
  craters?: { x: number; z: number; r: number }[]
}

const CAT: Record<string, ParcelCategory> = { village: 'ww2village', trench: 'ww2trench', field: 'ww2field', road: 'ww2road', coast: 'ww2coast', beach: 'ww2coast', camp: 'ww2camp', military: 'ww2trench' }
const r2 = (v: number) => Math.round(v * 100) / 100
/** pieces that stand upright and need level ground under them; the rest of an ensemble follows the slope */
const NEEDS_PAD = /Structures\/(Houses|Ruins\/.*_(Wall|Entry|Windows|Corner|Chimney|Entrance|End|Middle)\.et|Cultural\/(Churches|Fountains|Calvaries\/CalvaryLarge)|Agriculture\/(Barn|Henhouse)|Military\/(Bunkers|Camps\/TentUSSR))|WaterMill/i

/** where the ensemble may stand: `sea` = beach and shore pieces, `marsh` = shallow water allowed, `dry` = the rest */
export function groundNeed(cat: string | undefined, tags: string[] = []): NonNullable<Composition['stand']> {
  if (cat === 'beach' || cat === 'coast' || tags.includes('seawall')) return 'sea'
  return tags.includes('marsh') ? 'marsh' : 'dry'
}

/** an ensemble as a library parcel: recentred on its bounds, heights / roads / cuts / craters kept */
export function ensembleToComposition(p: EnsembleJson): Composition | null {
  if (!p?.name || !p.items?.length || p.bounds?.length !== 4) return null
  const [x0, z0, x1, z1] = p.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2
  const pts = (l: number[][]) => l.flatMap(([x, z]) => [r2(x - cx), r2(z - cz)])
  const lot = !CAT[p.cat ?? '']
  return {
    id: p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name: p.name, size: { w: x1 - x0, d: z1 - z0 },
    items: p.items.map((i) => ({ prefab: i.p, x: r2(i.x - cx), y: i.y ?? 0, z: r2(i.z - cz), yaw: i.yaw, ...(i.pitch || i.roll ? { pitch: i.pitch ?? 0, roll: i.roll ?? 0 } : {}),
      ...(i.w && i.d && Math.abs(i.y ?? 0) < 0.02 && (i.pad ?? NEEDS_PAD.test(i.p)) ? { foot: [i.w, i.d, i.c?.[0] ?? 0, i.c?.[1] ?? 0] as [number, number, number, number] } : {}) })),
    biomes: ['ww2_normandy'], tags: p.tags ?? [], source: 'vanilla', author: 'reforger-mapper', licence: 'Bohemia-EULA',
    category: CAT[p.cat ?? ''] ?? 'ww2lot', road: lot ? 'front' : 'none', ensemble: true, stand: groundNeed(p.cat, p.tags),
    ...(p.roads?.length ? { roads: p.roads.map((r) => ({ surface: r.surface, width: r.width, pts: pts(r.points) })) } : {}),
    ...(p.cuts?.length ? { cuts: p.cuts.map((c) => ({ kind: c.kind, width: c.width, depth: c.depth, pts: pts(c.points) })) } : {}),
    ...(p.craters?.length ? { craters: p.craters.map((c) => ({ x: r2(c.x - cx), z: r2(c.z - cz), r: c.r })) } : {}),
  }
}

/** digging of one zone, world coordinates */
export interface ParcelDig { cuts: CompoCut[]; craters: { x: number; z: number; r: number }[] }

/** a crater: bowl 0.35 r deep, rim 0.1 r high fading out at 1.6 r */
const CRATER = { deep: 0.35, rim: 0.1, out: 1.6 }
/** bank of a cut, metres outside its bed: 45 degrees at least */
const bankOf = (c: CompoCut) => Math.max(0.8, c.kind === 'pond' ? c.depth * 2 : c.depth)

function lineDist(pts: number[], x: number, z: number) {
  let best = Infinity
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], az = pts[i - 1], vx = pts[i] - ax, vz = pts[i + 1] - az, L = vx * vx + vz * vz
    const t = L ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / L)) : 0
    best = Math.min(best, Math.hypot(x - ax - t * vx, z - az - t * vz))
  }
  return best
}

/** height change (m, negative = dug) at a point. `width` of a cut = its width at ground level, banks included. */
export function digAt(d: ParcelDig, x: number, z: number): number {
  let cut = 0, up = 0
  for (const c of d.cuts) {
    const bank = Math.min(bankOf(c), c.width * 0.4), bed = c.width / 2 - bank, q = lineDist(c.pts, x, z)
    if (q >= c.width / 2) continue
    cut = Math.min(cut, q <= bed ? -c.depth : -c.depth * (c.width / 2 - q) / bank)
  }
  for (const c of d.craters) {
    const q = Math.hypot(x - c.x, z - c.z) / c.r
    if (q < 1) cut = Math.min(cut, -c.r * (CRATER.deep * (1 - q * q) - CRATER.rim * q * q))
    if (q >= 1 && q < CRATER.out) up = Math.max(up, c.r * CRATER.rim * (CRATER.out - q) / (CRATER.out - 1))
  }
  return cut < 0 ? cut : up
}

type Rect = [number, number, number, number]
const hit = (a: Rect, b: Rect) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

/** 1 m height patches over the cuts and craters of the zones. The Workbench takes the first patch covering a point,
 *  so features that touch share one patch, whatever zone they belong to. */
export function digPatches(at: (x: number, z: number) => number, g: Grid, digs: ParcelDig[], step = 1) {
  const all: ParcelDig = { cuts: digs.flatMap((d) => d.cuts), craters: digs.flatMap((d) => d.craters) }
  const X1 = g.minX + (g.cols - 1) * g.step, Z1 = g.minZ + (g.rows - 1) * g.step
  let rects: Rect[] = []
  // long cuts are boxed segment by segment: a slanted ditch does not need its whole bounding box
  for (const c of all.cuts) for (let i = 2; i < c.pts.length; i += 2) {
    const m = c.width / 2 + 2 * step
    rects.push([Math.min(c.pts[i - 2], c.pts[i]) - m, Math.min(c.pts[i - 1], c.pts[i + 1]) - m, Math.max(c.pts[i - 2], c.pts[i]) + m, Math.max(c.pts[i - 1], c.pts[i + 1]) + m])
  }
  for (const c of all.craters) { const m = c.r * CRATER.out + 2 * step; rects.push([c.x - m, c.z - m, c.x + m, c.z + m]) }
  rects = rects.map(([a, b, c, d]): Rect => [Math.max(g.minX, Math.floor(a)), Math.max(g.minZ, Math.floor(b)), Math.min(X1, Math.ceil(c)), Math.min(Z1, Math.ceil(d))]).filter((q) => q[2] - q[0] >= step && q[3] - q[1] >= step)
  for (let again = true; again;) {
    again = false
    for (let i = 0; i < rects.length && !again; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j]
      if (!hit(a, b)) continue
      rects[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
      rects.splice(j, 1); again = true; break
    }
  }
  return rects.map(([minX, minZ, x1, z1]) => {
    const cols = Math.floor((x1 - minX) / step) + 1, rows = Math.floor((z1 - minZ) / step) + 1, heights: number[] = []
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const x = minX + c * step, z = minZ + r * step; heights.push(r2(at(x, z) + digAt(all, x, z))) }
    return { minX, minZ, step, cols, rows, heights }
  })
}

/** bare earth in craters and dry ditches (same band format as roadMasks) */
export function digMasks(d: ParcelDig) {
  return [
    ...d.cuts.filter((c) => c.kind === 'ditch').map((c) => ({ points: c.pts, half: c.width / 2, edge: 0.8, core: 'Dirt_01' })),
    ...d.craters.map((c) => ({ points: [c.x - 0.3, c.z, c.x + 0.3, c.z], half: c.r * 0.9, edge: c.r * 0.5, core: 'Dirt_01' })),
  ]
}

/** water of the streams and ponds; lift = height above the DUG ground under each point */
function digWater(id: string, d: ParcelDig, at: (x: number, z: number) => number): ProjectShape[] {
  return d.cuts.flatMap((c, k): ProjectShape[] => {
    if (c.kind === 'ditch') return []
    if (c.kind === 'stream') {
      const lift: number[] = []
      for (let i = 0; i < c.pts.length; i += 2) lift.push(r2(c.depth * 0.4))
      return [{ id: `${id}_WATER_${k}`, kind: 'spline', closed: false, points: c.pts.map(r2), generator: WATER_TYPES.river.generator, paramKeys: ['Width'], paramValues: [String(Math.max(1, Math.round(c.width * 0.8)))], lift }]
    }
    // pond: a ring round the line at 3/4 of the half width, one flat level under the lowest bank
    const [ax, az] = c.pts, bx = c.pts[c.pts.length - 2], bz = c.pts[c.pts.length - 1], a0 = Math.atan2(bz - az, bx - ax), R = c.width * 0.375, ring: number[] = []
    for (let i = 0; i <= 5; i++) { const a = a0 + Math.PI / 2 - (i * Math.PI) / 5; ring.push(bx + Math.cos(a) * R, bz + Math.sin(a) * R) }
    for (let i = 0; i <= 5; i++) { const a = a0 - Math.PI / 2 - (i * Math.PI) / 5; ring.push(ax + Math.cos(a) * R, az + Math.sin(a) * R) }
    let low = Infinity
    for (let i = 0; i < ring.length; i += 2) low = Math.min(low, at(ring[i], ring[i + 1]))
    const lift: number[] = []
    for (let i = 0; i < ring.length; i += 2) lift.push(r2(Math.max(0, low - c.depth * 0.35 - at(ring[i], ring[i + 1]) - digAt(d, ring[i], ring[i + 1]))))
    return [{ id: `${id}_WATER_${k}`, kind: 'polyline', closed: true, points: ring.map(r2), generator: WATER_TYPES.lakeDirty.generator, lift }]
  })
}

const SURFACE: Record<string, RoadType> = { cobble: 'cobble', dirt: 'dirt', gravel: 'gravel' }

/** share of the objects standing where they must not: `depth(x, z)` = metres of water there (<= 0 dry) */
export function wetShare(c: Composition, x: number, z: number, yaw: number, depth: (x: number, z: number) => number): number {
  if (!c.items.length) return 0
  // beach obstacles stand on the foreshore, covered at high tide, never in deep water
  const max = c.stand === 'sea' ? 2.5 : c.stand === 'marsh' ? 0.6 : 0
  let n = 0
  for (const i of c.items) if (depth(...toWorld(x, z, yaw, i.x, i.z)) > max) n++
  // a marsh meadow is the edge of the marsh: mostly under water, even shallow, it is an island of props (a causeway is not)
  if (c.stand === 'marsh' && !c.tags.includes('causeway') && c.items.filter((i) => depth(...toWorld(x, z, yaw, i.x, i.z)) > 0).length > c.items.length / 2) return 1
  return n / c.items.length
}
/** above this share the parcel is refused (one bush on the shore is not a reason) */
export const WET_MAX = 0.02

/** A fork where three or more roads only END on the same node shows a hole of about 3 m in the engine: the widest one is
 * drawn 6 m further, onto the road that turns least. Drawing only: the parcel's own roads keep their shared node. */
export function joinForks(roads: Road[]): Road[] {
  const ends = roads.flatMap((r, k) => {
    const p = r.pts, n = p.length
    return n < 4 ? [] : [{ k, last: false, at: [p[0], p[1]], to: [p[2], p[3]] }, { k, last: true, at: [p[n - 2], p[n - 1]], to: [p[n - 4], p[n - 3]] }]
  })
  const out = roads.map((r) => ({ ...r, pts: [...r.pts] })), seen = new Set<number>()
  ends.forEach((e, i) => {
    if (seen.has(i)) return
    const node = ends.map((q, j) => ({ ...q, j })).filter((q) => Math.hypot(q.at[0] - e.at[0], q.at[1] - e.at[1]) < 0.5)
    node.forEach((q) => seen.add(q.j))
    if (node.length < 3) return
    const main = node.reduce((a, b) => ((roads[b.k].width ?? 0) > (roads[a.k].width ?? 0) ? b : a))
    const dir = (q: typeof main) => { const x = q.to[0] - q.at[0], z = q.to[1] - q.at[1], l = Math.hypot(x, z) || 1; return [x / l, z / l] }
    const m = dir(main), on = node.filter((q) => q.k !== main.k).map(dir).sort((a, b) => a[0] * m[0] + a[1] * m[1] - (b[0] * m[0] + b[1] * m[1]))[0]
    if (!on) return
    const add = [r2(main.at[0] + on[0] * 6), r2(main.at[1] + on[1] * 6)]
    if (main.last) out[main.k].pts.push(...add); else out[main.k].pts.unshift(...add)
  })
  return out
}

/** the zone of an ensemble placed at (x, z), its +Z turned to `yaw`; `at` = natural ground */
/** `level`: height (m) of the parcel's zero, whatever the ground: bridges, locks, works standing in a river */
export function makeEnsemble(at: (x: number, z: number) => number, o: { id: string; parcel: Composition; x: number; z: number; yaw: number; seed?: number; level?: number }): ZoneItem {
  const { parcel: c, x, z, yaw } = o
  const line = (pts: number[]) => { const out: number[] = []; for (let i = 0; i < pts.length; i += 2) out.push(...toWorld(x, z, yaw, pts[i], pts[i + 1]).map(r2)); return out }
  const entities = c.items.map((i, k): ProjectEntity => {
    const [wx, wz] = toWorld(x, z, yaw, i.x, i.z)
    return { id: `${o.id}_${k}`, prefab: i.prefab, x: r2(wx), z: r2(wz), yaw: r2((((yaw + i.yaw) % 360) + 360) % 360),
      ...(o.level !== undefined ? { ycm: Math.round((o.level + i.y) * 100) || -1 } : Math.abs(i.y) >= 0.02 ? { grel: Math.round(i.y * 100), ycm: Math.round((at(wx, wz) + i.y) * 100) || -1 } : {}),
      ...(i.pitch || i.roll ? { pitch: i.pitch ?? 0, roll: i.roll ?? 0 } : {}) }
  })
  const roads = (c.roads ?? []).map((r, k): Road => ({ id: `${o.id}_ROAD_${k}`, type: SURFACE[r.surface] ?? 'dirt', pts: line(r.pts), width: r.width }))
  const dig: ParcelDig = {
    cuts: (c.cuts ?? []).map((q) => ({ ...q, pts: line(q.pts) })),
    craters: (c.craters ?? []).map((q) => { const [wx, wz] = toWorld(x, z, yaw, q.x, q.z); return { x: r2(wx), z: r2(wz), r: q.r } }),
  }
  // footprints of the buildings: the ground is levelled under each of them (pads.ts), nowhere else
  const feet = c.items.filter((i) => i.foot).map((i) => {
    const [w, d, cx, cz] = i.foot!, [ox, oz] = toWorld(x, z, yaw, i.x, i.z)
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => toWorld(ox, oz, yaw + i.yaw, cx + (a * w) / 2, cz + (b * d) / 2).map(r2))
  })
  const f = toWorld(x, z, yaw, 0, c.size.d / 2)
  return { id: o.id, kind: 'site', sub: `parcel:${c.id}`, x, z, yaw, seed: o.seed ?? 0, boxes: [{ corners: parcelCorners(c, x, z, yaw), role: 'area' }],
    shapes: [...roadShapes(joinForks(roads)), ...digWater(o.id, dig, at)], entities, flat: [], plat: [], roads, warnings: [c.name], access: f,
    ...(feet.length ? { feet } : {}),
    ...(dig.cuts.length || dig.craters.length ? { dig } : {}) }
}

/** what an ensemble laid on a real place takes out under its footprint: hedges, fields, woods, gardens and houses
 * (the airfield clearing, 1 m around instead of its 10 m). Real roads, power lines and other sites stay. */
export function clearUnderParcel(w: ClearWorld, zn: ZoneItem, margin = 1): ClearReport {
  const b = airFootprint(zn, margin - AIR_MARGIN)!
  const { settled, gardens, parcels, areas, campaign, countryside, riparian } = w
  return clearAirfield({ roads: [], settled, gardens, parcels, areas, campaign, countryside, riparian }, { ...zn, site: b, access: undefined })
}
