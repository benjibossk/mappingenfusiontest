// WW2 coastal defences (pure): Utah-style Atlantic Wall belt along a north coast, vanilla prefabs only.
// From the 1944 photos and German defence plans (WN5 La Madeleine, WN7, WN8): rows of Czech hedgehogs on the
// foreshore between low tide and the high-water line, barbed wire along the top of the beach and the dune foot,
// a zig-zag trench line behind the dunes with MG sandbag nests and a bunker every strongpoint (~1 km apart).
// Input: a ground height function (sea < 0); output: ProjectEntity placements. No terrain change.

import type { ProjectEntity, ProjectShape } from '../project'
import { rng } from './gen-common'

export const WW2_COAST_PREFABS = {
  hedgehog: '{AE28D47CF26E91EA}Prefabs/Props/Military/Fortification/CzechHedgehog_01_rusty.et',
  hedgehog2: '{A46D45922F8CAD6C}Prefabs/Props/Military/Fortification/CzechHedgehog_01_painted.et',
  coil: '{BE7B5BAFE1A16A50}Prefabs/Props/Military/Fortification/BarbedTape_Coil.et',
  coil2: '{EFE1C2E4D9CE5A1E}Prefabs/Props/Military/Fortification/BarbedTape_Coil_02/BarbedTape_Coil_02.et',
  knifeRest: '{DDF59362051B28BC}Prefabs/Props/Military/Fortification/BarbedTape_KnifeRest.et',
  trench: '{918E6FC14B162369}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood.et',
  trenchEnd: '{349214338129EA51}Prefabs/Structures/Military/Fortifications/Trenches/TrenchOld_01/TrenchOld_01_6m_wood_end.et',
  mgNest: '{8B547947F5804285}Prefabs/Compositions/Misc/SubCompositions/Fortifications/Sandbag_MG_US_01.et',
  sandbagWire: '{5519B339E041781E}Prefabs/Compositions/Misc/SubCompositions/Fortifications/Sandbag_Wall_BarbedWire_US_01.et',
  seawall: '{CB2D3046A8023287}Prefabs/WEGenerators/Walls/Concrete/WG_ConcreteWall_USSR_03.et',
  bunker: '{6214C73708EA0E2D}Prefabs/Structures/Military/Fortifications/Bunker_SPS/Bunker_SPS.et',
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
  /** spacing between strongpoints along the coast, m */
  strongpointEvery?: number
  /** receives the concrete seawall polylines along the top of the beach (local frame of this call) */
  shapes?: ProjectShape[]
}

const yawOf = (dx: number, dz: number) => ((Math.atan2(dx, dz) * 180) / Math.PI + 360) % 360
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
      else if (r < 0.44) put(P.wireTriple, dx, dz, rand() * 360)
      else if (r < 0.70) put(P.craters[0], dx, dz, rand() * 360, { scalepm: 1500 + Math.floor(rand() * 1000) })
    }
    if (i % 40 === 20) {
      const bz = z - 8 - rand() * 10
      const g = ground(xs[i], bz)
      if (g > 0 && g < 4) put(pick(P.barricades), xs[i], bz, rand() * 360)
    }
  }

  // 2. wire along the top of the beach (coils end to end) and knife rests at the beach exits
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = sm[i], b = sm[i + 1]
    if (a == null || b == null) continue
    const yaw = yawOf(6, b - a) // along the shore
    put(i % 3 === 0 ? P.coil2 : P.coil, xs[i] + 3, (a + b) / 2 - 4, yaw)
    if (i % 25 === 0) put(P.knifeRest, xs[i], a - 8, yaw)
    // second belt: triple concertina at the dune foot, every other segment, plus stakes
    if (i % 2 === 0) put(P.wireTriple, xs[i] + 3, (a + b) / 2 - 18, yaw)
    if (i % 4 === 0) put(P.wireStake, xs[i], a - 18, yaw)
    // beach exits: log barricades blocking the gaps between strongpoints
    if (i % 60 === 30) put(pick(P.barricades), xs[i], a - 30, yaw)
  }

  // 2b. concrete seawall at the top of the beach (Utah 1944: a low wall along the +2.5 m line), runs split at gaps
  if (o.shapes) {
    let wall: number[] = []
    const cut = () => { if (wall.length >= 8) o.shapes!.push({ id: `WW2C_Seawall_${o.shapes!.length + 1}`, kind: 'polyline', closed: false, points: wall, generator: P.seawall }); wall = [] }
    for (let i = 0; i < xs.length; i++) {
      const z = sm[i]
      if (z == null) { cut(); continue }
      // top of the beach: where the foreshore sand ends (≈2.4 m), capped at 70 m from the waterline
      // so a flat hinterland never pushes the wall into the fields
      const wz = Math.max(southTo(ground, xs[i], z, 2.4, 70), z - 70)
      const lz = wall.length ? wall[wall.length - 1] : wz
      if (Math.abs(wz - lz) > 12 || xs[i] < o.min + 30 || xs[i] > o.max - 30) { cut(); continue }
      wall.push(r2(xs[i]), r2(wz))
    }
    cut()
  }

  // 3. trench line behind the dunes: follow the back of the dune belt, 6 m segments chained end to end
  const back = xs.map((x, i) => (sm[i] == null ? null : southTo(ground, x, sm[i]!, 3, 160) - 15))
  let run: { x: number; z: number }[] = []
  const flush = () => {
    for (let k = 0; k + 1 < run.length; k++) {
      const p = run[k], q = run[k + 1]
      const end = k === 0 || k === run.length - 2
      put(end ? P.trenchEnd : P.trench, (p.x + q.x) / 2, (p.z + q.z) / 2, yawOf(q.x - p.x, q.z - p.z) + (k === 0 ? 180 : 0))
    }
    run = []
  }
  const every = Math.max(200, o.strongpointEvery ?? 900)
  for (let i = 0; i < xs.length; i++) {
    const z = back[i]
    // trenches only around strongpoints (±150 m), not as one 16 km ditch
    const near = Math.abs(((xs[i] - x0) % every) - every / 2) < 150
    if (z == null || !near || ground(xs[i], z) <= 0.5) { if (run.length > 1) flush(); else run = []; continue }
    const zig = (i % 4 < 2 ? 1 : -1) * 1.5 // light zig-zag, as dug in the dunes
    const last = run[run.length - 1]
    const zz = z + zig
    if (last && Math.hypot(xs[i] - last.x, zz - last.z) > 9) flush()
    run.push({ x: xs[i], z: zz })
  }
  if (run.length > 1) flush()

  // 4. strongpoints: bunker + MG nests on the dune crest + sandbag wire, every `every` m
  for (let x = x0 + every / 2; x <= x1; x += every) {
    const i = Math.round((x - x0) / 6)
    const z = sm[i], bz = back[i]
    if (z == null || bz == null || ground(x, bz) <= 0.5) continue
    put(P.bunker, x, bz - 12, 0) // embrasure north, facing the sea
    for (const dx of [-60, 60]) {
      const j = Math.round((x + dx - x0) / 6), s = sm[j]
      if (s == null) continue
      const cz = southTo(ground, x + dx, s, 2, 80)
      put(P.mgNest, x + dx, cz, 0)
    }
    put(P.sandbagWire, x, (z + bz) / 2, 90)
  }
  return out
}

/** the same belt on whichever map edge faces the sea (Utah faces east): the north-coast builder runs in a frame
 *  rotated about the map centre, positions and yaws are turned back. `shapes` receives the seawall polylines. */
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
  const local: ProjectShape[] = []
  const ents = makeWw2Coast((x, z) => ground(...turn(x, z, rot)), { ...o, shapes: o.shapes ? local : undefined })
  for (const sh of local) {
    const pts: number[] = []
    for (let k = 0; k + 1 < sh.points.length; k += 2) { const [x, z] = turn(sh.points[k], sh.points[k + 1], rot); pts.push(r2(x), r2(z)) }
    o.shapes!.push({ ...sh, points: pts })
  }
  return ents.map((e) => { const [x, z] = turn(e.x, e.z, rot); return { ...e, x: r2(x), z: r2(z), yaw: r2((((e.yaw ?? 0) + rot) % 360 + 360) % 360) } })
}
