// WW2 coastal defences (pure): Utah-style Atlantic Wall belt along a north coast, vanilla prefabs only.
// From the 1944 photos and German defence plans (WN5 La Madeleine, WN7, WN8): rows of Czech hedgehogs on the
// foreshore between low tide and the high-water line, barbed wire along the top of the beach and the dune foot,
// a zig-zag trench line behind the dunes with MG sandbag nests and a bunker every strongpoint (~1 km apart).
// Input: a ground height function (sea < 0); output: ProjectEntity placements. No terrain change.

import type { ProjectEntity } from '../project'
import { rng } from './gen-common'
import { makeTrenchNet } from './trenchNet'

export const WW2_COAST_PREFABS = {
  hedgehog: '{AE28D47CF26E91EA}Prefabs/Props/Military/Fortification/CzechHedgehog_01_rusty.et',
  hedgehog2: '{A46D45922F8CAD6C}Prefabs/Props/Military/Fortification/CzechHedgehog_01_painted.et',
  knifeRest: '{DDF59362051B28BC}Prefabs/Props/Military/Fortification/BarbedTape_KnifeRest.et',
  trench: '{918E6FC14B162369}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood.et',
  trenchEnd: '{349214338129EA51}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood_end.et',
  mgNest: '{8B547947F5804285}Prefabs/Compositions/Misc/SubCompositions/Fortifications/Sandbag_MG_US_01.et',
  // smooth retaining wall, +Z face to the sea (never the WG_ConcreteWall_USSR_03 panel fence: post-war)
  seawall: '{FD1CE2903D41D4A7}Prefabs/Structures/Walls/Concrete/ConcreteRetainingWall_01/ConcreteRetainingWall_01_8m.et',
  // concrete pillbox, embrasure on +Z (Bunker_SPS is a post-war Soviet turret post)
  bunker: '{A2726797F70F52D8}Prefabs/Structures/Military/Bunkers/Bunker_01/Bunker_01_1fp_Camo.et',
  // war-zone dressing (vanilla): tilted logs = Rommel stakes / log ramps, wire, shell marks, wrecks, exit blocks
  stakes: [
    '{270E41754E399C97}PrefabLibrary/DefaultLibrary/Props/Forest/WoodLog_01_A.et',
    '{4B5A7595F2FD13B9}PrefabLibrary/DefaultLibrary/Props/Forest/WoodLog_01_B.et',
    '{AEC6396CFE1884D2}PrefabLibrary/DefaultLibrary/Props/Forest/WoodLog_01_C.et',
    '{93F21C548B740DE5}PrefabLibrary/DefaultLibrary/Props/Forest/WoodLog_01_D.et',
  ],
  wireStake: '{B969F8CD82FE7C1F}Prefabs/Structures/Walls/BarbedWire/BarbedTape_01/BarbedTape_01_Stake.et',
  wireTriple: '{EC478E1FDB403908}Prefabs/Structures/Walls/BarbedWire/BarbedTape_01/BarbedTape_01_Triple_noStake.et',
  craters: [
    '{86571585DB88CB6A}Prefabs/Decals/Logistics/Explosion/Decal_Logistics_Explosion_01_large.et',
    '{703C9A0E83C56979}Prefabs/Decals/Logistics/Explosion/Decal_Logistics_Explosion_01_medium.et',
    '{DB80F6B92D6411B6}Prefabs/Decals/Logistics/Explosion/Decal_Logistics_Explosion_01_small.et',
  ],
  wrecks: [
    '{4923E218F59644B9}Prefabs/Props/Wrecks/BoatWreck_01/BoatWreck_01.et',
    '{724FECB00EA5B033}PrefabLibrary/CainLibrary/Props/Naval/ShipWreckWooden_01_sunk.et',
  ],
  barricades: [
    '{3BAF6AA8C20D924E}Prefabs/Compositions/Misc/SubCompositions/Fortifications/Barricade_Logs_01.et',
    '{57FB5E487EC91D64}Prefabs/Compositions/Misc/SubCompositions/Fortifications/Barricade_Logs_02.et',
    '{B26712B1722C8A09}Prefabs/Compositions/Misc/SubCompositions/Fortifications/Barricade_Logs_03.et',
  ],
} as const

export interface CoastOptions {
  /** map extent: x and z in [min, max] */
  min: number
  max: number
  seed?: number
  /** only this x range of the coast is fortified (default: whole width) */
  fromX?: number
  toX?: number
  /** spacing between strongpoints along the coast, m; 0 = none (the real ones are placed) */
  strongpointEvery?: number
  /** a disc of radius r at x, z touches a road: trenches leave a gap there */
  blocked?: (x: number, z: number, r: number) => boolean
  /** a strongpoint centred at x, z is already there (a placed parcel): none is generated */
  held?: (x: number, z: number) => boolean
}

/** ground height of the top of the beach, and how far behind the waterline it is looked for, m */
const BEACH_TOP = 2.4, TOP_REACH = 260
/** seawall piece: length, and pivot offset (the top is 4.0 m over the pivot: 1.6 m shows on flat ground) */
const WALL_LEN = 8, WALL_SINK_CM = -240

const yawOf = (dx: number, dz: number) => ((Math.atan2(dx, dz) * 180) / Math.PI + 360) % 360
const alongX = (dx: number, dz: number) => (yawOf(dx, dz) + 270) % 360 // local X axis on (dx, dz), +Z to the sea
const r2 = (v: number) => Math.round(v * 100) / 100

/** scan each column from the north edge (max z) southwards for the first dry point: z of the shoreline, or null */
export function northShore(ground: (x: number, z: number) => number, x: number, min: number, max: number, step = 2): number | null {
  if (ground(x, max - 1) > 0) return null // land up to the edge: no beach here
  for (let z = max - 1; z > min; z -= step) if (ground(x, z) > 0) return z
  return null
}

/** first z south of `from` where the ground climbs above `h` (dune top / back of beach) */
function southTo(ground: (x: number, z: number) => number, x: number, from: number, h: number, maxDist: number): number {
  for (let d = 0; d < maxDist; d += 2) if (ground(x, from - d) >= h) return from - d
  return from - maxDist
}

export function makeWw2Coast(ground: (x: number, z: number) => number, o: CoastOptions): ProjectEntity[] {
  const rand = rng(o.seed ?? 1944)
  const P = WW2_COAST_PREFABS
  const out: ProjectEntity[] = []
  let n = 0
  const put = (prefab: string, x: number, z: number, yaw: number, extra?: Partial<ProjectEntity>) => {
    if (x < o.min + 20 || x > o.max - 20 || z < o.min + 20 || z > o.max - 20) return
    out.push({ id: `WW2C_${++n}`, prefab, x: r2(x), z: r2(z), yaw: r2(yaw), ...extra })
  }
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length) % a.length]
  const x0 = Math.max(o.fromX ?? o.min, o.min + 40), x1 = Math.min(o.toX ?? o.max, o.max - 40)

  // shoreline sampled every 6 m (one trench segment), lightly smoothed
  const xs: number[] = [], zs: (number | null)[] = []
  for (let x = x0; x <= x1; x += 6) { xs.push(x); zs.push(northShore(ground, x, o.min, o.max)) }
  const sm = zs.map((z, i) => {
    if (z == null) return null
    let s = 0, c = 0
    for (let k = -3; k <= 3; k++) { const v = zs[i + k]; if (v != null) { s += v; c++ } }
    return s / c
  })

  // 1. hedgehogs: 3 staggered rows on the foreshore, 40-110 m seaward of the high-water line, 9-14 m apart
  for (let i = 0; i < xs.length; i++) {
    const z = sm[i]
    if (z == null) continue
    for (const off of [35, 55, 75, 95, 115]) {
      if (rand() < 0.35) continue // gaps, as on the photos
      const hx = xs[i] + (rand() - 0.5) * 6, hz = z + off + (rand() - 0.5) * 6
      if (ground(hx, hz) > 0.5 || ground(hx, hz) < -3) continue // only on the drying foreshore
      put(rand() < 0.8 ? P.hedgehog : P.hedgehog2, hx, hz, rand() * 360)
    }
  }

  // 1b. Rommel stakes: tilted logs leaning seaward (some with a mine on top in 1944), 2 rows between hedgehogs,
  //     plus log ramps (two logs propped at 30 deg) — sampled on the drying foreshore only
  for (let i = 0; i < xs.length; i++) {
    const z = sm[i]
    if (z == null) continue
    for (const off of [25, 65, 105]) {
      if (rand() < 0.45) continue
      const sx = xs[i] + (rand() - 0.5) * 5, sz = z + off + (rand() - 0.5) * 5
      if (ground(sx, sz) > 0.5 || ground(sx, sz) < -3) continue
      const ramp = rand() < 0.2
      put(pick(P.stakes), sx, sz, (rand() - 0.5) * 30, { pitch: ramp ? -30 : -(50 + rand() * 25), roll: (rand() - 0.5) * 10, scalepm: 400 + Math.floor(rand() * 150) })
    }
  }

  // 1c. shell marks on the beach and the dunes, and a few wrecked boats stranded on the foreshore
  for (let i = 0; i < xs.length; i++) {
    const z = sm[i]
    if (z == null) continue
    const k = 1 + Math.floor(rand() * 3)
    for (let c = 0; c < k; c++) {
      const cx = xs[i] + (rand() - 0.5) * 6, cz = z + 30 - rand() * 160
      if (ground(cx, cz) < -0.5) continue
      put(pick(P.craters), cx, cz, rand() * 360)
    }
    if (rand() < 0.012) {
      const wz = z + 20 + rand() * 60
      if (ground(xs[i], wz) < 0.5 && ground(xs[i], wz) > -3) put(pick(P.wrecks), xs[i], wz, rand() * 360, { roll: (rand() - 0.5) * 20 })
    }
  }

  // 1d. dry sand above the high-water line (between the waterline and the wall foot): obstacles dragged up,
  //     loose wire, big shell holes, so the upper beach reads as a battlefield and not an empty strip
  for (let i = 0; i < xs.length; i++) {
    const z = sm[i]
    if (z == null) continue
    for (let c = 0; c < 3; c++) {
      const dx = xs[i] + (rand() - 0.5) * 6, dz = z - 2 - rand() * 22
      const g = ground(dx, dz)
      if (g <= 0 || g > 4) continue // dry sand only (Utah: the upper beach is flat, 0-0.3 m)
      const r = rand()
      if (r < 0.18) put(rand() < 0.8 ? P.hedgehog : P.hedgehog2, dx, dz, rand() * 360)
      else if (r < 0.32) put(pick(P.stakes), dx, dz, rand() * 360, { pitch: -(10 + rand() * 60), roll: (rand() - 0.5) * 30, scalepm: 400 + Math.floor(rand() * 150) })
      else if (r < 0.44) put(P.wireTriple, dx, dz, (alongX(12, (sm[i + 1] ?? z) - (sm[i - 1] ?? z)) + 90 + (rand() - 0.5) * 20 + 360) % 360) // along the shore: laid as a barrier
      else if (r < 0.70) put(P.craters[0], dx, dz, rand() * 360, { scalepm: 1500 + Math.floor(rand() * 1000) })
    }
    if (i % 40 === 20) {
      const bz = z - 8 - rand() * 10
      const g = ground(xs[i], bz)
      if (g > 0 && g < 4) put(pick(P.barricades), xs[i], bz, rand() * 360)
    }
  }

  // 2. top of the beach: first ground at +2.4 m behind the waterline (foot of the dune), lightly smoothed; null where
  //    the land stays flat. At La Madeleine the flats are 130 m wide: measured from the waterline the wall stood on wet sand.
  const raw = xs.map((x, i) => {
    if (sm[i] == null) return null
    const z = southTo(ground, x, sm[i]!, BEACH_TOP, TOP_REACH)
    return ground(x, z) >= BEACH_TOP ? z : null
  })
  const top = raw.map((z, i) => {
    if (z == null) return null
    const w = raw.slice(Math.max(0, i - 3), i + 4).filter((v): v is number => v != null)
    return w.reduce((a, v) => a + v, 0) / w.length
  })

  // 2a. wire behind the wall: concertina end to end, a second broken belt in front of it, knife rests and log
  //     barricades on the beach side. The concertina is 3.45 m long on its
  //     local Z: two pieces per 6 m step, turned a quarter. (BarbedTape_Coil is a new spool on a pallet: never here)
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = top[i], b = top[i + 1]
    if (a == null || b == null) continue
    const yaw = alongX(6, b - a), m = (a + b) / 2
    const open = (z: number) => !o.blocked?.(xs[i] + 3, z, 3) // the beach exits stay passable
    // both halves of the step, each on the line a -> b
    const belt = (off: number) => { for (const u of [0.25, 0.75]) put(P.wireTriple, xs[i] + 6 * u, a + (b - a) * u + off, (yaw + 90) % 360) }
    if (open(m - 3)) belt(-3)
    if (i % 25 === 0) put(P.knifeRest, xs[i], a + 8, yaw)
    if (i % 2 === 0 && open(m + 5)) belt(5)
    if (i % 4 === 0 && open(a + 5)) put(P.wireStake, xs[i], a + 5, yaw)
    if (i % 60 === 30) put(pick(P.barricades), xs[i], a + 14, yaw)
  }

  // 2b. low concrete seawall along that line (Utah 1944), 8 m pieces end to end, open at the beach exits
  const topAt = (x: number) => {
    const k = Math.floor((x - x0) / 6), a = top[k], b = top[k + 1]
    return a == null || b == null || Math.abs(b - a) > 12 ? null : a + ((b - a) * (x - xs[k])) / 6
  }
  for (let x = x0; ;) {
    const a = topAt(x)
    if (x >= x1) break
    if (a == null) { x += 6; continue }
    // next joint 8 m away along the line
    let dx = WALL_LEN, b: number | null = null
    for (let k = 0; k < 4; k++) { b = topAt(x + dx); if (b == null) break; dx *= WALL_LEN / Math.hypot(dx, b - a) }
    b = topAt(x + dx)
    if (b == null) { x += 6; continue }
    const mx = x + dx / 2, mz = (a + b) / 2
    if (!o.blocked?.(mx, mz, WALL_LEN / 2)) put(P.seawall, mx, mz, alongX(dx, b - a), { grel: WALL_SINK_CM })
    x += dx
  }

  // 3. strongpoints every `every` m, all of it behind the wall: pillbox in the front line of a trench ring that
  //    follows the shore, MG nests on both sides, communication trenches running inland
  const every = Math.max(200, o.strongpointEvery ?? 900)
  if (o.strongpointEvery !== 0) for (let x = x0 + every / 2; x <= x1; x += every) {
    const a = topAt(x - 30), b = topAt(x + 30), front = topAt(x)
    if (front == null) continue // no dune here: nothing to hold
    if (o.held?.(x, front - 38)) continue
    const slope = a == null || b == null ? 0 : (b - a) / 60, facing = (Math.atan(-slope) * 180) / Math.PI
    const l = Math.hypot(1, slope), at = (u: number, v: number): [number, number] => [x + (u - slope * v) / l, front + (slope * u + v) / l] // u along the shore, v to the sea
    const [bx, bz] = at(0, -11)
    put(P.bunker, bx, bz, facing)
    const keep: [number, number, number][] = [[bx, bz, 6]]
    for (const u of [-60, 60]) {
      const nx = at(u, 0)[0], nz = topAt(nx)
      if (nz == null || o.blocked?.(nx, nz - 7, 3)) continue
      put(P.mgNest, nx, nz - 7, facing)
      keep.push([nx, nz - 7, 4])
    }
    const [cx, cz] = at(0, -38)
    out.push(...makeTrenchNet({
      x: cx, z: cz, facing, halfDepth: 26, seed: `${o.seed ?? 1944}:${Math.round(x)}`, id: `WW2T${Math.round(x)}`,
      free: (px, pz, r) => {
        if (px <= o.min + 20 || px >= o.max - 20 || pz <= o.min + 20 || pz >= o.max - 20 || ground(px, pz) <= 0.5) return false
        const w = topAt(px)
        return (w == null || pz < w - 4) && !o.blocked?.(px, pz, r) && keep.every(([kx, kz, kr]) => Math.hypot(px - kx, pz - kz) > kr + r)
      },
    }))
  }
  return out
}

/** the same belt on whichever map edge faces the sea (Utah faces east): the north-coast builder runs in a frame
 *  rotated about the map centre, positions and yaws are turned back. */
export function makeWw2CoastAnySide(ground: (x: number, z: number) => number, o: CoastOptions): ProjectEntity[] {
  const C = (o.min + o.max) / 2, n = 24
  // sea fraction along each edge, 10 m inside: north (+z), east (+x), south (-z), west (-x)
  const edge = (rot: number) => { let w = 0; for (let k = 0; k < n; k++) { const u = o.min + ((k + 0.5) / n) * (o.max - o.min); const [x, z] = turn(u, o.max - 10, rot); if (ground(x, z) < 0) w++ } return w }
  const turn = (lx: number, lz: number, rot: number): [number, number] => {
    const a = (rot * Math.PI) / 180, dx = lx - C, dz = lz - C
    return [C + dx * Math.cos(a) + dz * Math.sin(a), C - dx * Math.sin(a) + dz * Math.cos(a)]
  }
  let rot = 0, best = -1
  for (const r of [0, 90, 180, 270]) { const w = edge(r); if (w > best) { best = w; rot = r } }
  if (best <= 0) return []
  const ents = makeWw2Coast((x, z) => ground(...turn(x, z, rot)), {
    ...o, blocked: o.blocked && ((x, z, r) => o.blocked!(...turn(x, z, rot), r)), held: o.held && ((x, z) => o.held!(...turn(x, z, rot))),
  })
  return ents.map((e) => { const [x, z] = turn(e.x, e.z, rot); return { ...e, x: r2(x), z: r2(z), yaw: r2((((e.yaw ?? 0) + rot) % 360 + 360) % 360) } })
}
