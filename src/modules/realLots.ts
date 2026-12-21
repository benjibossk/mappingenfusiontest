// Shared walled lots around REAL houses (OSM / IGN footprints). Villages mapped by hand do not give every house
// its own box: 1 to 3 neighbours share one stone-walled plot, open on the street, with the yard behind them.
// Pure function: buildings and roads in, gardens / walls / props out. No building is ever added or moved.
import { roadIndex } from './townStreets'
import { hash, inside, overlap, rng, type Placed } from './settlements'
import { lotCorners, lotPoint, type Lot } from './villageLots'
import type { VillageParcel } from './village'
import type { Road } from './roads'
import { gardenParcel } from '../biomes/parcel'
import { defaultLibrary } from '../library/index'
import { FENCES, VEG, YARD, type BiomeId } from '../data/biomes'

export interface RealLotOptions {
  biome: BiomeId
  seed?: number
  /** false = unusable ground (water) */
  dry?: (x: number, z: number) => boolean
  /** real hedges: a lot never swallows one */
  hedges?: number[][][]
}
export interface RealLots {
  gardens: { site: string; corners: number[] }[]
  parcels: VillageParcel[]
  /** ids of the houses standing in a lot (no garden wall of their own) */
  covered: Set<string>
  lots: Lot[]
}

const CELL = 40
/** along-street margin beside the houses and yard depth behind them, tried from generous to tight */
const TRIES = [[9, 24], [7, 18], [5, 14], [3, 10], [1.5, 7]] as const

/** Everyday things found within 20 m of a house in hand-made WW2 villages: chance per lot (house / farm), half size (m),
 * and where they stand: against the back of the house, along a side wall, or free in the yard. */
const YARD_ITEMS: { guids: string[]; house: number; farm: number; r: number; at: 'house' | 'wall' | 'yard'; bush?: boolean }[] = [
  { guids: [YARD.well], house: 0.03, farm: 0.12, r: 1.3, at: 'yard' },
  { guids: [YARD.elder, YARD.elder2], house: 0.28, farm: 0.4, r: 1.2, at: 'wall', bush: true },
  { guids: [YARD.sackPile], house: 0.2, farm: 0.45, r: 0.9, at: 'house' },
  { guids: [YARD.cartwheel], house: 0.16, farm: 0.4, r: 0.8, at: 'house' },
  { guids: [YARD.brickMedium, YARD.brickSmall], house: 0.06, farm: 0.1, r: 1, at: 'wall' },
  { guids: [YARD.wheelbarrow], house: 0.09, farm: 0.2, r: 0.9, at: 'yard' },
]

class Cells<T> {
  private m = new Map<string, T[]>()
  add(x: number, z: number, v: T) {
    const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL), l = this.m.get(k)
    if (l) l.push(v)
    else this.m.set(k, [v])
  }
  near(x: number, z: number, r: number): T[] {
    const out: T[] = []
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) out.push(...(this.m.get(i + ',' + j) ?? []))
    return out
  }
}

/** Share of the template props kept, so that neighbouring yards differ; plants always stay */
const propShare = (guid: string) =>
  /Beehive/.test(guid) ? 0.1 : /Haystack/.test(guid) ? 0.15 : /Firewood|WoodLog/.test(guid) ? 0.25 : 1

/** outbuildings a lot limit may run into */
const SMALL = /^(annex|shed)$/

/** The wall line without the parts that run through a building; stubs under 4 m are dropped */
function clipWall(pts: number[], blds: Placed[]): number[][] {
  const out: number[][] = []
  let cur: number[] = []
  const flush = () => {
    let len = 0
    for (let i = 2; i < cur.length; i += 2) len += Math.hypot(cur[i] - cur[i - 2], cur[i + 1] - cur[i - 1])
    if (len >= 4) {
      // keep the ends and the corners only
      const keep = cur.slice(0, 2)
      for (let i = 2; i < cur.length - 2; i += 2) {
        const c = (cur[i] - cur[i - 2]) * (cur[i + 3] - cur[i + 1]) - (cur[i + 1] - cur[i - 1]) * (cur[i + 2] - cur[i])
        if (Math.abs(c) > 1e-3) keep.push(cur[i], cur[i + 1])
      }
      out.push([...keep, ...cur.slice(-2)])
    }
    cur = []
  }
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]) / 0.5))
    for (let k = i ? 1 : 0; k <= n; k++) {
      const x = pts[i] + ((pts[i + 2] - pts[i]) * k) / n, z = pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * k) / n
      if (blds.some((b) => inside(b.corners, x, z))) flush()
      else cur.push(x, z)
    }
  }
  flush()
  return out
}

export function realLots(placed: Placed[], roads: Road[], o: RealLotOptions): RealLots {
  const res: RealLots = { gardens: [], parcels: [], covered: new Set(), lots: [] }
  const seed = o.seed ?? 1, ri = roadIndex(roads), lib = defaultLibrary()
  const blds = new Cells<Placed>(), done = new Cells<number[]>(), hedge = new Cells<[number, number]>()
  for (const p of placed) blds.add(p.x, p.z, p)
  for (const l of o.hedges ?? []) for (let i = 0; i + 1 < l.length; i++) {
    const [ax, az] = l[i], [bx, bz] = l[i + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 3))
    for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; hedge.add(x, z, [x, z]) }
  }
  const home = (p: Placed) => (/^house/.test(p.cat) || p.cat === 'farm') && p.corners.length === 8

  for (const p of placed) {
    if (!home(p) || res.covered.has(p.id)) continue
    const farm = p.cat === 'farm'
    const st = ri.nearest(p.x, p.z, 38)
    if (!st || st.d < st.half + 2) continue
    const nx = (p.x - st.x) / st.d, nz = (p.z - st.z) / st.d, ux = nz, uz = -nx
    // street frame of the seed house: a along the street, b away from the street centre line
    const A = (x: number, z: number) => (x - st.x) * ux + (z - st.z) * uz
    const B = (x: number, z: number) => (x - st.x) * nx + (z - st.z) * nz
    const ext = (g: Placed[]) => {
      const e = { a0: Infinity, a1: -Infinity, b0: Infinity, b1: -Infinity }
      for (const q of g) for (let i = 0; i < 8; i += 2) {
        const a = A(q.corners[i], q.corners[i + 1]), b = B(q.corners[i], q.corners[i + 1])
        e.a0 = Math.min(e.a0, a); e.a1 = Math.max(e.a1, a); e.b0 = Math.min(e.b0, b); e.b1 = Math.max(e.b1, b)
      }
      return e
    }
    const rand = rng(hash(p.id, seed))
    const max = 1 + Math.floor(rand() * 3), maxW = farm ? 70 : 60
    const mates = blds.near(p.x, p.z, 45)
      .filter((q) => q !== p && home(q) && !res.covered.has(q.id) && Math.abs(B(q.x, q.z) - st.d) < 9 && Math.abs(A(q.x, q.z)) < 45)
      .sort((q, r) => Math.abs(A(q.x, q.z)) - Math.abs(A(r.x, r.z)))
    // the largest group first, then fewer neighbours; every group tries the four margins
    let made = false
    for (let n = Math.min(max, mates.length + 1); n >= 1 && !made; n--) {
      const grp = [p, ...mates.slice(0, n - 1)], e = ext(grp)
      if (e.a1 - e.a0 + 6 > maxW) continue
      for (const [m0, y0] of TRIES) {
        const w = Math.min(maxW, Math.max(e.a1 - e.a0 + 2 * m0, m0 === 9 ? 30 : 0))
        const yard = farm ? y0 * 1.5 : y0
        const f = st.half + 1.5, d = e.b1 + yard - f
        const ca = (e.a0 + e.a1) / 2, cb = f + d / 2
        const lot: Lot = { cx: st.x + ux * ca + nx * cb, cz: st.z + uz * ca + nz * cb, ux, uz, nx, nz, w, d, s: 0 }
        const c = lotCorners(lot), R = Math.hypot(w, d) / 2
        if (done.near(lot.cx, lot.cz, R + 60).some((q) => overlap(c, q, -0.3))) continue
        if (hedge.near(lot.cx, lot.cz, R).some(([x, z]) => inside(c, x, z))) continue
        // no wall through a house or a big building; it may stop against a terrace neighbour or an outbuilding (clipWall)
        const touching = blds.near(lot.cx, lot.cz, R + 30).filter((q) => q.corners.length === 8 && overlap(c, q.corners, 0.6))
        const whole = (q: Placed) => { for (let i = 0; i < 8; i += 2) if (!inside(c, q.corners[i], q.corners[i + 1])) return false; return true }
        if (touching.some((q) => !SMALL.test(q.cat) && !whole(q) && overlap(c, q.corners, -1.2))) continue
        let ok = true
        for (let a = -w / 2; a <= w / 2 + 0.01 && ok; a += w / Math.ceil(w / 5))
          for (let b = 0; b <= d + 0.01 && ok; b += d / Math.ceil(d / 5)) {
            const [x, z] = lotPoint(lot, a, b)
            if (ri.onRoad(x, z, 1) || (o.dry && !o.dry(x, z))) ok = false
          }
        if (!ok) continue

        for (const q of touching) if (home(q) && whole(q)) res.covered.add(q.id)
        done.add(lot.cx, lot.cz, c)
        res.lots.push(lot)
        // yard = the strip behind the houses; walls run back from the house fronts, the street side stays open
        const gd = yard - 0.5, gb = d - gd / 2
        const [gx, gz] = lotPoint(lot, 0, gb)
        const g: Lot = { ...lot, cx: gx, cz: gz, d: gd }
        res.gardens.push({ site: 'OSM', corners: lotCorners(g) })
        const free = (x: number, z: number, r = 0.8) => inside(c, x, z) && !touching.some((q) => overlap([x - r, z - r, x + r, z - r, x + r, z + r, x - r, z + r], q.corners, 0.3))
        const items = gardenParcel(lib, o.biome, lot, g, hash(`${p.id}-lot`, seed)).items.filter((it) => free(it.x, it.z) && rand() < propShare(it.guid))
        // bushes against the walls: hazel stands near one house in four in hand-made villages
        if (rand() < 0.45) for (let k = 1 + Math.floor(rand() * 3); k > 0; k--) {
          const side = rand() < 0.5 ? -1 : 1, [x, z] = lotPoint(lot, side * (w / 2 - 1.6), e.b1 - f + rand() * (yard - 2))
          if (free(x, z)) items.push({ guid: rand() < 0.5 ? VEG.hazel : VEG.hazel2, kind: 'bush', x, z, yaw: rand() * 360, footprint: { minX: -1, maxX: 1, minZ: -1, maxZ: 1, h: 2 } })
        }
        // sacks, cartwheels, bricks... never on top of one another (own random stream: the rest of the lot does not change)
        const yr = rng(hash(`${p.id}-yard`, seed)), back = e.b1 - f
        for (const y of YARD_ITEMS) {
          if (yr() >= (farm ? y.farm : y.house)) continue
          for (let t = 0; t < 6; t++) {
            const sd = yr() < 0.5 ? -1 : 1, u = yr(), v = yr()
            const a = y.at === 'wall' ? sd * (w / 2 - y.r - 0.5) : (u - 0.5) * (w - 2 * y.r - 2)
            const b = y.at === 'house' ? back + y.r + 0.4 : back + y.r + 0.4 + v * Math.max(0, yard - 2 * y.r - 1)
            const [x, z] = lotPoint(lot, a, b)
            if (!free(x, z, y.r) || items.some((it) => Math.hypot(it.x - x, it.z - z) < y.r + Math.max(it.footprint.maxX, it.footprint.maxZ, 0.4))) continue
            items.push({ guid: y.guids[Math.floor(yr() * y.guids.length)], kind: y.bush ? 'bush' : 'prop', x, z, yaw: yr() * 360, footprint: { minX: -y.r, maxX: y.r, minZ: -y.r, maxZ: y.r, h: y.bush ? 2 : 1 } })
            break
          }
        }
        const wb = Math.max(0, e.b0 - f), side = w / 2
        const pts = [lotPoint(lot, -side, wb), lotPoint(lot, -side, d), lotPoint(lot, side, d), lotPoint(lot, side, wb)].flat()
        const r = rand()
        const guid = r < 0.55 ? FENCES.stone1 : r < 0.85 ? FENCES.stone2 : FENCES.wood2
        res.parcels.push({ site: 'OSM', items, fences: clipWall(pts, touching).map((q) => ({ guid, pts: q })) })
        made = true
        break
      }
    }
  }
  return res
}
