// Building pack: a list of models from another addon, used for the real houses instead of the vanilla ones.
// The list is a local JSON file (never part of the site): [{ prefab, w, d, cat, use?, unique?, door?, cx?, cz? }], sizes in
// metres, w along the street (local X), d away from it, front on local +Z. Kept in this browser until it is cleared.
// Entries with `parts` are sets of models that stand together (buildingSets.ts).
import type { Building, BuildingCat } from '../data/buildings'
import { isSet, readSets, type BuildingSet } from './buildingSets'

const KEY = 'mg.buildingPack'
const CATS: BuildingCat[] = ['houseS', 'houseM', 'houseL', 'farm', 'annex', 'shed', 'civic']
const USES = ['town', 'country', 'church']
let cache: { text: string; pool: Building[] | null; sets: BuildingSet[] } | null = null

/** the models of a pack file; throws on a file that is not one */
export function readPack(json: unknown): Building[] {
  if (!Array.isArray(json) || !json.length) throw new Error('not a building pack')
  readSets(json)
  return json.filter((e) => !isSet(e)).map((e) => {
    const { prefab, w, d, cat, use, unique, door, cx = 0, cz = 0 } = (e ?? {}) as Record<string, any>
    if (typeof prefab !== 'string' || !/^\{[0-9A-F]{16}\}.+\.et$/.test(prefab) || !(w > 0) || !(d > 0) || !CATS.includes(cat) || (use !== undefined && !USES.includes(use))) throw new Error('not a building pack')
    return { prefab, cat, minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, ...(use ? { use } : {}), ...(unique ? { unique: true } : {}), ...(Number.isFinite(door) ? { door } : {}) }
  })
}

const load = () => {
  const text = localStorage.getItem(KEY) ?? ''
  if (cache?.text !== text) {
    let pool: Building[] | null = null, sets: BuildingSet[] = []
    try { if (text) { const json = JSON.parse(text); pool = readPack(json); sets = readSets(json) } } catch { /* damaged entry: vanilla houses */ }
    cache = { text, pool, sets }
  }
  return cache!
}
/** the pack loaded in this browser, null without one */
export const buildingPack = (): Building[] | null => load().pool
/** its sets of models, [] without one */
export const buildingSets = (): BuildingSet[] => load().sets

/** stores a pack file (null clears it); returns the number of models */
export function setBuildingPack(text: string | null): number {
  if (text === null) { localStorage.removeItem(KEY); return 0 }
  const json = JSON.parse(text), n = readPack(json).length
  localStorage.setItem(KEY, JSON.stringify(json))
  return n
}
