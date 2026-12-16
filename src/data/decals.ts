// Vanilla ground decals (Prefabs/Decals/...), resolved against the base game with asset_search.
// Used by the zone generators to dress lots, yards, camps and aprons: scatterDecals() spreads them
// by a per-zone density table, away from footprints, water and steep ground.

const D = (guid: string, path: string) => `{${guid}}Prefabs/Decals/${path}.et`

export const DECALS = {
  oil: [D('EE58596A0C85394E', 'Fluids/Decal_OilStain_01_small'), D('091747817467C504', 'Fluids/Decal_OilStain_01_medium'), D('B38FBA56FA69E392', 'Fluids/Decal_OilStain_01_large'), D('D53741D03AB3A652', 'Fluids/Decal_OilStain_01_extralarge')],
  petrol: [D('2ACD219E71A51B54', 'Fluids/Decal_PetrolStain_01_V1'), D('CDDCF6AC97F06199', 'Fluids/Decal_PetrolStain_01_V2'), D('2840BA559B15F6F2', 'Fluids/Decal_PetrolStain_01_V3'), D('15749F6DEE797FC5', 'Fluids/Decal_PetrolStain_01_V4')],
  puddle: [D('443FC2CC3AF45EA1', 'Fluids/Decal_Puddle_01_small'), D('438BFAD516A0E18F', 'Fluids/Decal_Puddle_01_medium'), D('19E821F0CC18847D', 'Fluids/Decal_Puddle_01_large'), D('F1AE53B165066255', 'Fluids/Decal_Puddle_01_extralarge')],
  cracks: [D('0B6336953A280DC2', 'Asphalt/Decal_Asphalt_Cracks_01'), D('77C91FAB81C2F906', 'Asphalt/Decal_Asphalt_Cracks_02'), D('925553528D276E6D', 'Asphalt/Decal_Asphalt_Cracks_03'), D('AF61766AF84BE75A', 'Asphalt/Decal_Asphalt_Cracks_04'), D('4AFD3A93F4AE7031', 'Asphalt/Decal_Asphalt_Cracks_05')],
  asphaltCrossroad: [D('7C184D5F132A8987', 'Asphalt/Decal_Asphalt_Crossroad_01'), D('104C79BFAFEE06A9', 'Asphalt/Decal_Asphalt_Crossroad_02')],
  manhole: [D('64EE12C783AE788D', 'Asphalt/Decal_Asphalt_Manhole_01')],
  asphaltPatch: [D('96F86A5624E9C5E3', 'Asphalt/Decal_Asphalt_Patch_Blob_01'), D('FAAC5EB6982D4ACD', 'Asphalt/Decal_Asphalt_Patch_Blob_02'), D('1F30124F94C8DDA6', 'Asphalt/Decal_Asphalt_Patch_Blob_03'), D('8C484B448BC8F500', 'Asphalt/Decal_Asphalt_Patch_BlobCluster_01'), D('E01C7FA4370C7A2E', 'Asphalt/Decal_Asphalt_Patch_BlobCluster_02'), D('0580335D3BE9ED45', 'Asphalt/Decal_Asphalt_Patch_BlobCluster_03')],
  smudge: [D('247656678ABE6215', 'Asphalt/Decal_Asphalt_Smudge_01_large'), D('B66B888533BE90E1', 'Asphalt/Decal_Asphalt_Smudge_01_medium')],
  dirtCrossroad: [D('D0ADBF5A3B6783C0', 'Dirt/Decal_Dirt_Crossroad_01'), D('B7AF69D585D9C715', 'Dirt/Decal_Dirt_Crossroad_01_V2'), D('BCF98BBA87A30CEE', 'Dirt/Decal_Dirt_Crossroad_02'), D('BD0A399833C93492', 'Dirt/Decal_Dirt_Crossroad_02_V2')],
  footprints: [D('FC56FA6166DEE7B7', 'Dirt/Decal_Dirt_Footprints_01'), D('A8F7CB83AA7FE99B', 'Dirt/Decal_Dirt_Footprints_02')],
  dirtPatch: [D('BAA55688399B3545', 'Dirt/Decal_Dirt_Patch_01'), D('AF4AA779A4546D51', 'Dirt/Decal_Dirt_Patch_02'), D('4AD6EB80A8B1FA3A', 'Dirt/Decal_Dirt_Patch_03'), D('ACAEDB73441F87DB', 'Dirt/Decal_Dirt_Patch_04'), D('4932978A48FA10B0', 'Dirt/Decal_Dirt_Patch_05'), D('2566A36AF43E9F9E', 'Dirt/Decal_Dirt_Patch_06'), D('C0FAEF93F8DB08F5', 'Dirt/Decal_Dirt_Patch_07')],
  tracks: [D('25AB7FF81B8EDEF9', 'Dirt/Decal_Dirt_Tracks_01')],
  burnt: [D('4E2502622DA0DB28', 'Miscellaneous/Decal_Damage_Burnt_01'), D('D1D104EBCB9C5E2D', 'Miscellaneous/Decal_Damage_Burnt_02'), D('80B1153302345834', 'Miscellaneous/Decal_Damage_Burnt_03')],
  soil: [D('6101CDF87726A87E', 'Soil/Decal_Soil_01')],
} as const
export type DecalCat = keyof typeof DECALS

export interface DecalRule { cat: DecalCat; per100m2: number; minSpacing?: number; surface: 'paved' | 'dirt' }
/** per-zone scatter density (decals per 100 m2) */
export const DECAL_RULES: Record<string, DecalRule[]> = {
  parking: [{ cat: 'oil', per100m2: 0.15, surface: 'paved' }, { cat: 'cracks', per100m2: 0.05, surface: 'paved' }],
  townSquare: [{ cat: 'smudge', per100m2: 0.12, surface: 'paved' }, { cat: 'asphaltPatch', per100m2: 0.04, surface: 'paved' }],
  farm: [{ cat: 'dirtPatch', per100m2: 0.08, surface: 'dirt' }, { cat: 'footprints', per100m2: 0.03, surface: 'dirt' }, { cat: 'puddle', per100m2: 0.03, surface: 'dirt' }, { cat: 'soil', per100m2: 0.02, surface: 'dirt' }],
  industrial: [{ cat: 'oil', per100m2: 0.12, surface: 'paved' }, { cat: 'petrol', per100m2: 0.06, surface: 'paved' }, { cat: 'smudge', per100m2: 0.04, surface: 'paved' }],
  harbour: [{ cat: 'oil', per100m2: 0.1, surface: 'paved' }, { cat: 'petrol', per100m2: 0.06, surface: 'paved' }, { cat: 'puddle', per100m2: 0.04, surface: 'paved' }],
  military: [{ cat: 'tracks', per100m2: 0.05, surface: 'dirt' }, { cat: 'burnt', per100m2: 0.015, surface: 'dirt' }, { cat: 'oil', per100m2: 0.05, surface: 'dirt' }, { cat: 'dirtPatch', per100m2: 0.05, surface: 'dirt' }],
  junkyard: [{ cat: 'oil', per100m2: 0.12, surface: 'dirt' }, { cat: 'petrol', per100m2: 0.05, surface: 'dirt' }, { cat: 'burnt', per100m2: 0.02, surface: 'dirt' }, { cat: 'dirtPatch', per100m2: 0.06, surface: 'dirt' }],
  cemetery: [{ cat: 'soil', per100m2: 0.03, surface: 'dirt' }],
  construction: [{ cat: 'dirtPatch', per100m2: 0.08, surface: 'dirt' }, { cat: 'tracks', per100m2: 0.03, surface: 'dirt' }, { cat: 'puddle', per100m2: 0.03, surface: 'dirt' }],
}
/** which DECAL_RULES set a site / module type uses */
export const SITE_DECAL_SET: Record<string, string> = { parking: 'parking', pasture: 'farm', orchard: 'farm', vineyard: 'farm', junkyard: 'junkyard', camp: 'military', cemetery: 'cemetery', construction: 'construction', checkpoint: 'military' }

export interface DecalPlacement { prefab: string; x: number; z: number; yaw: number }
export interface ScatterOpts {
  rand: () => number
  density?: number // multiplier, 0 = off (UI setting)
  avoid?: number[][] // footprints (closed polygons x,z,...)
  water?: (x: number, z: number) => boolean
  ok?: (x: number, z: number) => boolean
  slope?: (x: number, z: number) => number // gradient magnitude
  maxSlope?: number // default 0.15
  existing?: { x: number; z: number }[] // already placed decals (spacing)
}

function inPoly(p: number[], x: number, z: number) {
  let c = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}
function area(p: number[]) { let a = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]; return Math.abs(a) / 2 }

/** true when a decal may sit at x,z (no footprint, water, steep slope) */
export function decalSpotOk(x: number, z: number, o: ScatterOpts) {
  if (o.water?.(x, z)) return false
  if (o.ok && !o.ok(x, z)) return false
  if (o.slope && o.slope(x, z) > (o.maxSlope ?? 0.15)) return false
  for (const a of o.avoid ?? []) if (inPoly(a, x, z)) return false
  return true
}

/** spread the rules' decals in a polygon; random yaw, minSpacing (default 3 m) between all decals */
export function scatterDecals(polygon: number[], rules: DecalRule[], o: ScatterOpts): DecalPlacement[] {
  const dens = o.density ?? 1, out: DecalPlacement[] = []
  if (dens <= 0 || polygon.length < 6) return out
  const placed = [...(o.existing ?? [])]
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < polygon.length; i += 2) { x0 = Math.min(x0, polygon[i]); x1 = Math.max(x1, polygon[i]); z0 = Math.min(z0, polygon[i + 1]); z1 = Math.max(z1, polygon[i + 1]) }
  const A = area(polygon)
  for (const r of rules) {
    const want = Math.min(400, Math.round((A / 100) * r.per100m2 * dens)), sp = r.minSpacing ?? 3, list = DECALS[r.cat]
    for (let n = 0, tries = 0; n < want && tries < want * 20; tries++) {
      const x = x0 + o.rand() * (x1 - x0), z = z0 + o.rand() * (z1 - z0)
      if (!inPoly(polygon, x, z) || !decalSpotOk(x, z, o)) continue
      if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < sp)) continue
      out.push({ prefab: list[Math.floor(o.rand() * list.length)], x, z, yaw: o.rand() * 360 }); placed.push({ x, z }); n++
    }
  }
  return out
}

/** decals along a road centre line: cracks every ~40 m at 30 % (paved), manholes every ~60 m (town streets) */
export function roadDecals(pts: number[], paved: boolean, town: boolean, o: ScatterOpts): DecalPlacement[] {
  const out: DecalPlacement[] = []
  if (!paved || (o.density ?? 1) <= 0) return out
  let acc = 0, nextCrack = 40, nextHole = 60
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const dx = pts[i + 2] - pts[i], dz = pts[i + 3] - pts[i + 1], L = Math.hypot(dx, dz)
    if (!L) continue
    const yaw = (Math.atan2(dx, dz) * 180) / Math.PI
    while (nextCrack <= acc + L || (town && nextHole <= acc + L)) {
      const crack = nextCrack <= nextHole || !town, d = crack ? nextCrack : nextHole, t = (d - acc) / L
      const x = pts[i] + dx * t, z = pts[i + 1] + dz * t
      if (crack) { if (o.rand() < 0.3 * (o.density ?? 1) && decalSpotOk(x, z, o)) out.push({ prefab: DECALS.cracks[Math.floor(o.rand() * DECALS.cracks.length)], x, z, yaw: o.rand() * 360 }); nextCrack += 40 }
      else { if (decalSpotOk(x, z, o)) out.push({ prefab: DECALS.manhole[0], x: x + (-dz / L) * 1.5, z: z + (dx / L) * 1.5, yaw }); nextHole += 60 }
    }
    acc += L
  }
  return out
}

/** decals on a junction: paved = asphalt crossroad + 1-2 patches, dirt = dirt crossroad */
export function junctionDecals(x: number, z: number, yaw: number, paved: boolean, o: ScatterOpts): DecalPlacement[] {
  if ((o.density ?? 1) <= 0 || !decalSpotOk(x, z, o)) return []
  const pick = (l: readonly string[]) => l[Math.floor(o.rand() * l.length)]
  if (!paved) return [{ prefab: pick(DECALS.dirtCrossroad), x, z, yaw }]
  const out = [{ prefab: pick(DECALS.asphaltCrossroad), x, z, yaw }]
  for (let k = 0, n = 1 + Math.floor(o.rand() * 2); k < n; k++) {
    const a = o.rand() * Math.PI * 2, r = 3 + o.rand() * 3, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
    if (decalSpotOk(px, pz, o)) out.push({ prefab: pick(DECALS.asphaltPatch), x: px, z: pz, yaw: o.rand() * 360 })
  }
  return out
}
