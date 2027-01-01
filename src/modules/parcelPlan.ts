// A parcel plan: the WW2 ensembles of a real place at their historical spots, read from a file and placed in one go.
// Pure part: reading the file, and what the generated coast belt must leave to the placed parcels.

import type { ProjectEntity } from '../project'
import { airFootprint, inFoot } from './airClear'
import type { Box } from './gen-common'
import type { ZoneItem } from './zones'

/** `yaw` left out: the parcel follows the real road (or the beach), as when it is placed by hand */
export interface PlanItem { parcel: string; x: number; z: number; yaw?: number; why?: string }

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
    /** the centre of a generated strongpoint would stand on, or right beside, a parcel */
    held: (x: number, z: number) => own.some((b) => inFoot(b, x, z, STRONGPOINT_REACH)),
    /** the belt without the pieces that stand inside a parcel */
    trim: (ents: ProjectEntity[]) => (own.length ? ents.filter((e) => !own.some((b) => inFoot(b, e.x, e.z))) : ents),
  }
}
