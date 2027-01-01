// A parcel plan: the WW2 ensembles of a real place at their historical spots, read from a file and placed in one go.
// Pure part: reading the file, and what the generated coast belt must leave to the placed parcels.

import type { ProjectEntity } from '../project'
import { airFootprint, inFoot } from './airClear'
import type { Box } from './gen-common'
import type { ZoneItem } from './zones'
import type { EnsembleJson } from './parcelDig'

/** `yaw` left out: the parcel follows the real road (or the beach), as when it is placed by hand.
 *  `bridge`: the parcel is a bridge, its road along local +X: it takes the place of the generated bridge nearest to the spot */
export interface PlanItem { parcel: string; x: number; z: number; yaw?: number; why?: string; bridge?: boolean }

/** parcels drawn for one place only, written in the plan file itself: {ensembles: [...]}, same format as the library */
export function planEnsembles(v: unknown): EnsembleJson[] {
  const list = (v as { ensembles?: unknown } | null)?.ensembles
  return Array.isArray(list) ? list.filter((e): e is EnsembleJson => !!e && typeof e.name === 'string' && Array.isArray(e.items) && Array.isArray(e.bounds) && e.bounds.length === 4) : []
}

interface Gap { id: string; from: [number, number]; to: [number, number] }
/** the road gap over water nearest to a spot: its middle, and the yaw that lays local +X along the road */
export function gapAt<G extends Gap>(gaps: G[], x: number, z: number, reach = 40): { gap: G; x: number; z: number; yaw: number; length: number } | null {
  let best: G | null = null, bd = reach
  for (const g of gaps) { const d = Math.hypot((g.from[0] + g.to[0]) / 2 - x, (g.from[1] + g.to[1]) / 2 - z); if (d < bd) { bd = d; best = g } }
  if (!best) return null
  const dx = best.to[0] - best.from[0], dz = best.to[1] - best.from[1]
  return { gap: best, x: (best.from[0] + best.to[0]) / 2, z: (best.from[1] + best.to[1]) / 2, yaw: (((Math.atan2(-dz, dx) * 180) / Math.PI) + 360) % 360, length: Math.hypot(dx, dz) }
}

/** the entries of a plan file: {parcels: [...]} or a bare list. Entries without a name or a position are left out. */
export function readPlan(v: unknown): PlanItem[] {
  const list = Array.isArray(v) ? v : (v as { parcels?: unknown } | null)?.parcels
  if (!Array.isArray(list)) return []
  return list.filter((q): q is PlanItem => !!q && typeof q.parcel === 'string' && Number.isFinite(q.x) && Number.isFinite(q.z) && (q.yaw === undefined || Number.isFinite(q.yaw)))
}

/** half a seawall piece: a generated piece centred closer than this would run into the parcel */
const COAST_GAP = 3
/** a generated strongpoint (trench ring, MG nests) reaches about this far from its centre */
const STRONGPOINT_REACH = 75

/** ground held by the placed WW2 parcels, as the coast belt sees it */
export function parcelsOnCoast(zones: ZoneItem[]) {
  const own = zones.filter((z) => z.sub.startsWith('parcel:ww2')).map((z) => airFootprint(z, COAST_GAP)).filter((b): b is Box => !!b)
  return {
    /** surveyed bunkers of a plan are on the map: no strongpoint is made up between them */
    surveyed: zones.some((z) => /^parcel:ww2-(casemate|mg-bunker|ringstand)-/.test(z.sub)),
    /** the centre of a generated strongpoint would stand on, or right beside, a parcel */
    held: (x: number, z: number) => own.some((b) => inFoot(b, x, z, STRONGPOINT_REACH)),
    /** the belt without the pieces that stand inside a parcel */
    trim: (ents: ProjectEntity[]) => (own.length ? ents.filter((e) => !own.some((b) => inFoot(b, e.x, e.z))) : ents),
  }
}
