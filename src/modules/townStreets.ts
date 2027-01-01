// Real-place towns (1944 Normandy look): which roads run through a built-up area, which way a house
// should face, and the sidewalks laid along town streets.
// Sidewalks use the vanilla tile pavement wall generator (a polyline, kerb included), on both sides of a
// street wherever enough buildings stand close by; the run stops where it would cut into a house.

import type { Road } from './roads'
import { centreLine, roadHalf } from './roads'
import type { Placed } from './settlements'
import type { ProjectShape } from '../project'

/** vanilla wall generators (asset_search "Pavement", base game) */
export const PAVEMENT = {
  tile: '{7CF39B1DB9EBBDB7}PrefabLibrary/DefaultLibrary/Generators/Pavements/Tile/WG_TilePavement_01_Narrow.et',
  tileWide: '{C290227A0992EDB6}PrefabLibrary/DefaultLibrary/Generators/Pavements/Tile/WG_TilePavement_01_Wide.et',
} as const

const CELL = 40
const SIDE_GAP = 0.6 // m between the road edge and the sidewalk line
const TOWN_R = 35 // m: buildings counted around a road point
const TOWN_MIN = 4 // that many buildings within TOWN_R = a street of the town
const PAVED = /asphalt|cobble|concrete/ // tracks and trails never get sidewalks

interface Seg { ax: number; az: number; bx: number; bz: number; half: number }

/** spatial index of road centre-line segments, for "nearest road" queries */
export function roadIndex(roads: Road[]) {
  const grid = new Map<string, Seg[]>()
  for (const r of roads) {
    if (r.pts.length < 4) continue
    const c = centreLine(r.pts, 6), half = roadHalf(r)
    for (let i = 0; i + 3 < c.length; i += 2) {
      const s: Seg = { ax: c[i], az: c[i + 1], bx: c[i + 2], bz: c[i + 3], half }
      const gx0 = Math.floor(Math.min(s.ax, s.bx) / CELL), gx1 = Math.floor(Math.max(s.ax, s.bx) / CELL)
      const gz0 = Math.floor(Math.min(s.az, s.bz) / CELL), gz1 = Math.floor(Math.max(s.az, s.bz) / CELL)
      for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) {
        const k = gx + ',' + gz
        let l = grid.get(k)
        if (!l) grid.set(k, (l = []))
        l.push(s)
      }
    }
  }
  /** closest road point within `max` m: {x, z, d (distance to the centre line), half} */
  const nearest = (x: number, z: number, max = CELL) => {
    let best: { x: number; z: number; d: number; half: number } | null = null
    const g0 = Math.floor((x - max) / CELL), g1 = Math.floor((x + max) / CELL), h0 = Math.floor((z - max) / CELL), h1 = Math.floor((z + max) / CELL)
    for (let gx = g0; gx <= g1; gx++) for (let gz = h0; gz <= h1; gz++) for (const s of grid.get(gx + ',' + gz) ?? []) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0
      const px = s.ax + dx * t, pz = s.az + dz * t, d = Math.hypot(x - px, z - pz)
      if (d <= max && (!best || d < best.d)) best = { x: px, z: pz, d, half: s.half }
    }
    return best
  }
  /** true when the point is on a road surface (+ margin) */
  const onRoad = (x: number, z: number, margin = 0.5) => {
    // every road counts, not only the nearest centre line: a wide road further away may reach here too
    for (let gx = Math.floor((x - 12) / CELL); gx <= Math.floor((x + 12) / CELL); gx++) for (let gz = Math.floor((z - 12) / CELL); gz <= Math.floor((z + 12) / CELL); gz++) for (const s of grid.get(gx + ',' + gz) ?? []) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0
      if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.half + margin) return true
    }
    return false
  }
  return { nearest, onRoad }
}
export type RoadIndex = ReturnType<typeof roadIndex>

/** cost added to a building orientation whose front (local +Z) does not face the nearest street:
 *  0 facing it, `weight` with its back to it; nothing when no road is within 30 m */
export function facePenalty(ri: RoadIndex, cx: number, cz: number, yawDeg: number, weight = 0.3) {
  const n = ri.nearest(cx, cz, 30)
  if (!n || n.d < 0.1) return 0
  const a = (yawDeg * Math.PI) / 180
  const dot = (Math.sin(a) * (n.x - cx) + Math.cos(a) * (n.z - cz)) / n.d
  return (weight * (1 - dot)) / 2
}

/** a wall of the footprint stands on a road: checked all along, a road bend may cut a wall between its corners */
export function footprintOnRoad(ri: RoadIndex, corners: number[]) {
  const n = corners.length / 2
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const x = corners[i * 2], z = corners[i * 2 + 1], dx = corners[j * 2] - x, dz = corners[j * 2 + 1] - z
    const k = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 1.5))
    for (let s = 0; s < k; s++) if (ri.onRoad(x + (dx * s) / k, z + (dz * s) / k, 0.9)) return true
  }
  return false
}

const inPoly = (x: number, z: number, p: number[]) => {
  let inside = false
  for (let i = 0, j = p.length / 2 - 1; i < p.length / 2; j = i++) {
    const xi = p[i * 2], zi = p[i * 2 + 1], xj = p[j * 2], zj = p[j * 2 + 1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

/** sidewalk polylines along the paved streets of built-up areas, both sides */
export function townSidewalks(roads: Road[], placed: Placed[]): ProjectShape[] {
  const grid = new Map<string, Placed[]>()
  for (const p of placed) {
    const k = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL)
    let l = grid.get(k)
    if (!l) grid.set(k, (l = []))
    l.push(p)
  }
  const near = (x: number, z: number, r: number) => {
    const out: Placed[] = []
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++)
        for (const p of grid.get(gx + ',' + gz) ?? []) if (Math.hypot(p.x - x, p.z - z) < r) out.push(p)
    return out
  }
  const streets = roads.filter((r) => PAVED.test(r.type) && !r.bridge && r.pts.length >= 4)
  const ri = roadIndex(streets)
  const out: ProjectShape[] = []
  const r2 = (v: number) => Math.round(v * 100) / 100
  for (const r of streets) {
    const c = centreLine(r.pts, 4), n = c.length / 2, half = roadHalf(r)
    if (n < 3) continue
    const town: boolean[] = []
    for (let i = 0; i < n; i++) town.push(near(c[i * 2], c[i * 2 + 1], TOWN_R).length >= TOWN_MIN)
    for (const side of [1, -1]) {
      let run: number[] = []
      const flush = () => {
        if (run.length >= 8) out.push({ id: `TOWN_Sidewalk_${out.length + 1}`, kind: 'polyline', closed: false, points: run.map(r2), generator: PAVEMENT.tile })
        run = []
      }
      for (let i = 0; i < n; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1)
        const tx = c[i1 * 2] - c[i0 * 2], tz = c[i1 * 2 + 1] - c[i0 * 2 + 1], tl = Math.hypot(tx, tz) || 1
        const off = half + SIDE_GAP
        const x = c[i * 2] + (side * tz * off) / tl, z = c[i * 2 + 1] - (side * tx * off) / tl
        // stops in the countryside, inside a house, and across another road (junctions)
        const other = ri.nearest(x, z, 12)
        const blocked = !town[i] || near(x, z, 25).some((p) => inPoly(x, z, p.corners)) || (!!other && other.d < other.half + 0.3)
        if (blocked) { flush(); continue }
        run.push(x, z)
      }
      flush()
    }
  }
  return out
}

/** a square of tile pavement round each church (the parvis of a Norman village) */
export function churchSquares(placed: Placed[], margin = 7): ProjectShape[] {
  const out: ProjectShape[] = []
  for (const p of placed) {
    if (!/Church_/.test(p.prefab)) continue
    const n = p.corners.length / 2
    let cx = 0, cz = 0
    for (let i = 0; i < n; i++) { cx += p.corners[i * 2] / n; cz += p.corners[i * 2 + 1] / n }
    const pts: number[] = []
    for (let i = 0; i < n; i++) {
      const dx = p.corners[i * 2] - cx, dz = p.corners[i * 2 + 1] - cz, l = Math.hypot(dx, dz) || 1
      pts.push(Math.round((p.corners[i * 2] + (dx / l) * margin * 1.41) * 100) / 100, Math.round((p.corners[i * 2 + 1] + (dz / l) * margin * 1.41) * 100) / 100)
    }
    out.push({ id: `TOWN_ChurchSquare_${out.length + 1}`, kind: 'polyline', closed: true, points: pts, generator: PAVEMENT.tileWide })
  }
  return out
}

const STONE_WALL = '{4B79744D3A369B0D}PrefabLibrary/DefaultLibrary/Generators/Walls/Stone/WG_StoneWall_01.et'

/** a walled back garden (low vanilla stone wall, U shape) behind each house that fronts a street;
 *  left out where it would cross another building or a road */
export function gardenWalls(roads: Road[], placed: Placed[], depth = 12, skip?: Set<string>): ProjectShape[] {
  const ri = roadIndex(roads)
  const out: ProjectShape[] = []
  const r2 = (v: number) => Math.round(v * 100) / 100
  for (const p of placed) {
    if (!/^house/.test(p.cat) || p.corners.length !== 8 || skip?.has(p.id)) continue
    const n = ri.nearest(p.x, p.z, 20)
    if (!n) continue
    const a = (p.yaw * Math.PI) / 180, bx = -Math.sin(a) * depth, bz = -Math.cos(a) * depth
    const [x0, z0, x1, z1] = p.corners // local -Z side: the back of the house
    const pts = [x0, z0, x0 + bx, z0 + bz, x1 + bx, z1 + bz, x1, z1]
    let ok = true
    for (let k = 1; k <= 2 && ok; k++) {
      const x = pts[k * 2], z = pts[k * 2 + 1]
      if (ri.onRoad(x, z, 1) || placed.some((o) => o !== p && Math.abs(o.x - x) < 30 && Math.abs(o.z - z) < 30 && inPoly(x, z, o.corners))) ok = false
      // the middle of each new side too
      const mx = (pts[k * 2 - 2] + x) / 2, mz = (pts[k * 2 - 1] + z) / 2
      if (ri.onRoad(mx, mz, 1) || placed.some((o) => o !== p && Math.abs(o.x - mx) < 30 && Math.abs(o.z - mz) < 30 && inPoly(mx, mz, o.corners))) ok = false
    }
    if (ok) out.push({ id: `TOWN_GardenWall_${out.length + 1}`, kind: 'polyline', closed: false, points: pts.map(r2), generator: STONE_WALL })
  }
  return out
}
