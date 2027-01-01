// WW1/WW2 trench position (pure): one closed irregular ring of 6 m pieces around a point, communication trenches
// from vanilla junction pieces, and the dressing that makes it read as dug and lived in. Vanilla prefabs only.
// Proportions measured on hand-made trench maps: more bends than straights, sandbags at every bend and junction,
// spoil 3.4-5.7 m from the axis, a roof on about one piece in five, wire 10-45 m outside, foxholes in groups 13 m apart.
// Pieces run along their local X axis, wire along its local Z axis.

import type { ProjectEntity } from '../project'
import { rng, toWorld } from './gen-common'
import { trenchBanks } from './trenchBanks'

const TR = 'Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_'
const DC = 'Prefabs/Structures/Military/Fortifications/DirtCover_01/DirtCover_01_'
const SB = 'Prefabs/Props/Military/Sandbags/Sandbag_01_'
export const TRENCH_PREFABS = {
  wood: `{918E6FC14B162369}${TR}6m_wood.et`,
  woodEnd: `{349214338129EA51}${TR}6m_wood_end.et`,
  bare: `{56DC80CF8932FC9A}${TR}6m_bare.et`,
  junction: `{52C856CC92708A12}${TR}6m_junction.et`,
  roof: `{B369D66D87013A7A}${TR}roof_4m.et`,
  dirt: [`{39F7EE885940DC8F}${DC}long_v1.et`, `{55A3DA68E58453A1}${DC}long_v2.et`, `{B03F9691E961C4CA}${DC}long_v3.et`],
  dirtShort: `{C1576E5555582214}${DC}short.et`,
  bagWall: `{9C9C4BED9E19C374}${SB}wall_solid_burlap.et`,
  bagSingle: `{C7A49C5B54C86903}${SB}single_burlap.et`,
  bagRound: `{B31A14BC1A0E7776}${SB}round_burlap.et`,
  wire: '{EC478E1FDB403908}Prefabs/Structures/Walls/BarbedWire/BarbedTape_01/BarbedTape_01_Triple_noStake.et',
  wireStake: '{B969F8CD82FE7C1F}Prefabs/Structures/Walls/BarbedWire/BarbedTape_01/BarbedTape_01_Stake.et',
} as const

export interface TrenchNetOptions {
  x: number
  z: number
  /** heading of the enemy side, degrees (0 = +z): the wire and the foxholes go there */
  facing: number
  seed: number | string
  /** half length across the front / half depth, m */
  halfWidth?: number
  halfDepth?: number
  /** communication trenches leaving the rear of the ring */
  branches?: number
  /** a disc of radius r at x, z may carry a piece (dry, no road, no building) */
  free?: (x: number, z: number, r: number) => boolean
  /** id prefix */
  id: string
  /** false: leave the hollow rims of the pieces open, the caller closes them (trenchBanks) */
  banks?: boolean
}

const STEP = 6
const yawAlong = (dx: number, dz: number) => (Math.atan2(-dz, dx) * 180) / Math.PI // local X axis on (dx, dz)
const turnOf = (a: number, b: number) => ((b - a + 540) % 360) - 180

interface Piece { x: number; z: number; yaw: number; kind: 'mid' | 'junction' | 'gap'; shift?: number }

/** a junction mesh is half a slot long: it sits in the half next to the sharper bend, the filler piece overlaps the straighter neighbour */
function junctionShift(ring: Piece[], i: number): number {
  const n = ring.length, p = ring[i]
  const before = Math.abs(turnOf(ring[(i + n - 1) % n].yaw, p.yaw)), after = Math.abs(turnOf(p.yaw, ring[(i + 1) % n].yaw))
  return after <= before ? 0 : 2.9
}

/** points exactly STEP apart along the closed polygon (chord walk), so the pieces chain without overlap */
function chordWalk(poly: [number, number][]): [number, number][] {
  const pts: [number, number][] = [poly[0]]
  let [cx, cz] = poly[0]
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const dx = b[0] - a[0], dz = b[1] - a[1], len2 = dx * dx + dz * dz
    if (len2 < 1e-6) continue
    for (let t0 = 0; ;) {
      // farthest crossing of the circle (c, STEP) with a + t (b - a)
      const fx = a[0] - cx, fz = a[1] - cz
      const B = fx * dx + fz * dz, D = B * B - len2 * (fx * fx + fz * fz - STEP * STEP)
      if (D < 0) break
      const t = (-B + Math.sqrt(D)) / len2
      if (t < t0 || t > 1) break
      cx = a[0] + dx * t; cz = a[1] + dz * t; t0 = t
      pts.push([cx, cz])
    }
  }
  return pts
}

export function makeTrenchNet(o: TrenchNetOptions): ProjectEntity[] {
  const P = TRENCH_PREFABS, rand = rng(o.seed)
  const free = o.free ?? (() => true)
  const W = o.halfWidth ?? 75, D = o.halfDepth ?? 32
  const out: ProjectEntity[] = []
  const put = (prefab: string, x: number, z: number, yaw: number, r: number, extra?: Partial<ProjectEntity>) => {
    if (!free(x, z, r)) return false
    out.push({ id: `${o.id}_${out.length + 1}`, prefab, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, yaw: Math.round((((yaw % 360) + 360) % 360) * 100) / 100, ...extra })
    return true
  }
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length) % a.length]

  // ring: an ellipse whose radius steps in and out every 10-20 m (traverses: one blast or burst never sweeps the line)
  const poly: [number, number][] = []
  let side = 1
  for (let a = 0; a < 2 * Math.PI - 0.12;) {
    const k = 1 + side * (0.05 + rand() * 0.05)
    // clockwise seen from above (+x right, +z up): local +z of every piece then points outwards
    poly.push(toWorld(o.x, o.z, o.facing, -Math.cos(a) * W * k, Math.sin(a) * D * k))
    const arc = Math.hypot(Math.sin(a) * W, Math.cos(a) * D)
    a += (9 + rand() * 8) / Math.max(arc, 8)
    side = -side
  }
  const pts = chordWalk(poly)
  // the walk stops less than one piece short of its start: a last piece overlaps there so the ring is closed
  const last = pts[pts.length - 1]
  if (Math.hypot(last[0] - pts[0][0], last[1] - pts[0][1]) > 1) pts.push(pts[0])
  const ring: Piece[] = []
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1]
    const x = (ax + bx) / 2, z = (az + bz) / 2
    ring.push({ x, z, yaw: yawAlong(bx - ax, bz - az), kind: free(x, z, 4) ? 'mid' : 'gap' })
  }
  const n = ring.length
  if (n < 8 || ring.filter((p) => p.kind === 'mid').length < n / 2) return [] // no room for a position here

  // rear pieces become junctions, evenly spread; the branch leaves at local (-2.5, +4.7), 79 degrees off the axis
  const [rx, rz] = toWorld(0, 0, o.facing, 0, -1)
  const want = o.branches ?? 2
  const rear = ring.map((p, i) => ({ p, i })).filter(({ p }) => p.kind === 'mid' && (p.x - o.x) * rx + (p.z - o.z) * rz > D * 0.45)
  for (let b = 0; b < want && rear.length; b++) {
    const { p, i } = rear[Math.min(rear.length - 1, Math.floor(((b + 0.5) / want) * rear.length))]
    if (p.kind !== 'mid' || ring[(i + 1) % n].kind === 'junction' || ring[(i + n - 1) % n].kind === 'junction') continue
    p.kind = 'junction'
    p.shift = junctionShift(ring, i)
    let [x, z] = toWorld(p.x, p.z, p.yaw, p.shift - 2.5, 4.7)
    let yaw = p.yaw + 79 + 180 // local X now points away from the ring
    const target = o.facing + 90 + (rand() - 0.5) * 50 // rearwards
    const count = 6 + Math.floor(rand() * 6)
    const arm: Piece[] = []
    for (let k = 0; k < count && free(x, z, 4); k++) {
      arm.push({ x, z, yaw, kind: 'mid' })
      const d = turnOf(yaw, target + (k % 4 < 2 ? 22 : -22))
      const next = yaw + Math.max(-28, Math.min(28, d)) // pieces were never bent by more than about 30 degrees
      const [ex, ez] = toWorld(x, z, yaw, STEP / 2, 0)
      ;[x, z] = toWorld(ex, ez, next, STEP / 2, 0)
      yaw = next
    }
    arm.forEach((q, k) => {
      put(k === arm.length - 1 ? P.woodEnd : k % 3 === 2 ? P.bare : P.wood, q.x, q.z, k === arm.length - 1 ? q.yaw + 180 : q.yaw, 0)
      if (k > 0 && k % 2 === 0) for (const s of [-1, 1]) if (rand() < 0.6) { const [dx, dz] = toWorld(q.x, q.z, q.yaw, 0, s * (3.8 + rand())); put(pick(P.dirt), dx, dz, q.yaw + (rand() - 0.5) * 16, 1.5) }
    })
  }

  for (let i = 0; i < n; i++) {
    const p = ring[i]
    if (p.kind === 'gap') continue
    const prev = ring[(i + n - 1) % n], next = ring[(i + 1) % n]
    const at = (lx: number, lz: number) => toWorld(p.x, p.z, p.yaw, lx, lz)
    if (p.kind === 'junction') {
      // the junction mesh only covers local x -2.8..0: a plain piece fills the other half of the slot
      const shift = p.shift ?? 0
      const [jx, jz] = at(shift, 0), [fx, fz] = at(shift ? -2.9 : 2.7, 0)
      put(P.junction, jx, jz, p.yaw, 0)
      put(P.bare, fx, fz, p.yaw, 0)
    }
    else if (next.kind === 'gap') put(P.woodEnd, p.x, p.z, p.yaw + 180, 0)
    else if (prev.kind === 'gap') put(P.woodEnd, p.x, p.z, p.yaw, 0)
    else put(rand() < 0.15 ? P.bare : P.wood, p.x, p.z, p.yaw, 0)
    const straight = p.kind === 'mid' && next.kind !== 'gap' && prev.kind !== 'gap'
    if (straight && rand() < 0.18) put(P.roof, p.x, p.z, p.yaw, 0)

    // spoil: continuous on the enemy side, patchy behind
    if (rand() < 0.85) { const [x, z] = at((rand() - 0.5) * 1.5, 3.8 + rand() * 0.8); put(pick(P.dirt), x, z, p.yaw + (rand() - 0.5) * 14, 1.5) }
    if (p.kind === 'mid' && rand() < 0.4) { const [x, z] = at((rand() - 0.5) * 2, -(4 + rand() * 1.5)); put(P.dirtShort, x, z, p.yaw + (rand() - 0.5) * 30, 1.5) }
    if (rand() < 0.45) { const [x, z] = at((rand() - 0.5) * 2, 1.7); put(P.bagWall, x, z, p.yaw, 1) }

    // the wedge left on the outer side of every bend is closed by a sandbag cluster
    const bend = next.kind === 'gap' ? 0 : turnOf(p.yaw, next.yaw)
    if (Math.abs(bend) > 12 || p.kind === 'junction') {
      const s = bend > 0 ? 1 : -1, mid = p.yaw + bend / 2
      const [ex, ez] = at(STEP / 2, 0)
      const [x, z] = toWorld(ex, ez, mid, 0, s * 1.8)
      put(P.bagWall, x, z, mid, 1)
      for (let k = 0; k < 2; k++) { const [bx, bz] = toWorld(ex, ez, mid, (rand() - 0.5) * 3, s * (2.2 + rand() * 0.8)); put(P.bagSingle, bx, bz, rand() * 360, 0.5) }
    }
  }

  // wire: a belt 18-26 m in front of the ring, enemy half only, 6 m apart with a way through every 9th piece
  for (let i = 0; i < n; i++) {
    const p = ring[i]
    const front = -((p.x - o.x) * rx + (p.z - o.z) * rz)
    if (front < D * 0.2 || i % 9 === 4) continue
    const dx = (p.x - o.x) / Math.hypot(p.x - o.x, p.z - o.z), dz = (p.z - o.z) / Math.hypot(p.x - o.x, p.z - o.z)
    const x = p.x + dx * (21 + rand() * 3), z = p.z + dz * (21 + rand() * 3)
    put(P.wire, x, z, p.yaw + 90, 2)
    if (i % 2 === 0) { const [sx, sz] = toWorld(x, z, p.yaw, 3, 0); put(P.wireStake, sx, sz, p.yaw + 90, 0.5) }
  }

  // foxholes: no vanilla prefab, so a low horseshoe of spoil and sandbags open to the rear, 2-5 per flank, 13 m apart
  for (const flank of [-1, 1]) {
    const count = 2 + Math.floor(rand() * 4)
    for (let k = 0; k < count; k++) {
      const [x, z] = toWorld(o.x, o.z, o.facing, flank * (W + 16 + k * 13), -4 + (rand() - 0.5) * 14)
      if (!free(x, z, 3)) continue
      const yaw = o.facing + (rand() - 0.5) * 40
      for (const [lx, lz, a] of [[0, 1.6, 0], [-1.6, 0.2, 90], [1.6, 0.2, 90]]) { const [dx, dz] = toWorld(x, z, yaw, lx, lz); put(P.dirtShort, dx, dz, yaw + a, 0) }
      const [sx, sz] = toWorld(x, z, yaw, 0, 0.9)
      put(P.bagRound, sx, sz, yaw, 0)
    }
  }
  if (o.banks !== false) for (const m of trenchBanks(out.map((e) => ({ p: e.prefab, x: e.x, z: e.z, yaw: e.yaw ?? 0 })), free)) put(m.p, m.x, m.z, m.yaw, 0)
  return out
}
