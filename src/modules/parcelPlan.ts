// A parcel plan: the WW2 ensembles of a real place at their historical spots, read from a file and placed in one go.
// Pure part: reading the file, and what the generated coast belt must leave to the placed parcels.

import type { ProjectEntity } from '../project'
import { airFootprint, inFoot } from './airClear'
import type { Box } from './gen-common'
import type { ZoneItem } from './zones'
import type { EnsembleJson } from './parcelDig'

/** `yaw` left out: the parcel follows the real road (or the beach), as when it is placed by hand.
 *  `bridge`: the parcel is a bridge, its road along local +X: it takes the place of the generated bridge nearest to the spot.
 *  `level`: height of the parcel's zero in metres above the sea, instead of standing on the ground (a lock, a weir);
 *  for a bridge, the height of its deck, else the mean of its two roads */
export interface PlanItem { parcel: string; x: number; z: number; yaw?: number; why?: string; bridge?: boolean; level?: number }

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
  return list.filter((q): q is PlanItem => !!q && typeof q.parcel === 'string' && Number.isFinite(q.x) && Number.isFinite(q.z) && (q.yaw === undefined || Number.isFinite(q.yaw)) && (q.level === undefined || Number.isFinite(q.level)))
}

/** the two ends of a bridge parcel laid on its gap, local +X along the road */
export function deckEnds(bounds: { w: number }, x: number, z: number, yaw: number): [[number, number], [number, number]] {
  const a = (yaw * Math.PI) / 180, ux = (Math.cos(a) * bounds.w) / 2, uz = (-Math.sin(a) * bounds.w) / 2
  return [[x - ux, z - uz], [x + ux, z + uz]]
}

/** the gaps taken by a bridge parcel end where its deck ends: the banks are raised up to there */
export function gapsToDecks<G extends Gap>(gaps: G[], decks: [[number, number], [number, number]][], levels: (number | undefined)[] = []): (G & { level?: number })[] {
  return gaps.map((g) => {
    const k = decks.findIndex(([a, b]) => Math.hypot((g.from[0] + g.to[0] - a[0] - b[0]) / 2, (g.from[1] + g.to[1] - a[1] - b[1]) / 2) < 3)
    return k >= 0 ? { ...g, from: decks[k][0], to: decks[k][1], ...(levels[k] !== undefined ? { level: levels[k] } : {}) } : g
  })
}

/** roads cut at the water stop short of a deck: their ends are drawn on to it, `lap` metres in. `reach` also covers the leftover
 *  under 15 m that splitAtWater drops between the bank and the next road; such a long way is a new segment, the bend before it stays. */
export function reachDecks<S extends { closed: boolean; points: number[] }>(shapes: S[], decks: [[number, number], [number, number]][], reach = 20, lap = 0.3): S[] {
  if (!decks.length) return shapes
  return shapes.map((s) => {
    if (s.closed || s.points.length < 4) return s
    let pts = s.points
    for (const last of [false, true]) for (const [a, b] of decks) for (const [p, q] of [[a, b], [b, a]]) {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L
      const at = last ? pts.length - 2 : 0, dx = pts[at] - p[0], dz = pts[at + 1] - p[1], along = dx * ux + dz * uz
      if (along > 0 || along < -reach || Math.abs(dx * uz - dz * ux) > 1.5 + Math.max(0, -along - 6) * 0.15) continue
      const end = [Math.round((p[0] + ux * lap) * 100) / 100, Math.round((p[1] + uz * lap) * 100) / 100]
      if (along < -6) pts = last ? [...pts, ...end] : [...end, ...pts]
      else { pts = [...pts]; pts[at] = end[0]; pts[at + 1] = end[1] }
      break
    }
    return pts === s.points ? s : { ...s, points: pts }
  })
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
