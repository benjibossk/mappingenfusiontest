// Grass strip round every crop parcel: between two parcels, and between a parcel and the road, a few metres stay
// uncropped (layout studied on the Belleau Wood map, where parcels are painted edge to edge with a grass strip).
// Pastures and orchards are grass already: no strip. The band is `under`: roads, yards and shoulders keep their pixels.
import { CODE_CROP, CODE_GREEN_CEREAL, CODE_PLOUGHED, CODE_RIPE_CEREAL, CODE_TILLED } from './bocage'

export interface EdgeBand { points: number[]; half: number; edge: number; core: string; under: true }

const CROPS = new Set([CODE_CROP, CODE_PLOUGHED, CODE_RIPE_CEREAL, CODE_TILLED, CODE_GREEN_CEREAL])

export function parcelEdgeMasks(areas: { kind: string; code?: number; pts: number[] }[], half = 2, edge = 1.5, core = 'Grass_01'): EdgeBand[] {
  const out: EdgeBand[] = []
  for (const a of areas) {
    if (a.kind !== 'field' || !CROPS.has(a.code ?? CODE_CROP) || a.pts.length < 6) continue
    const p = a.pts, n = p.length
    // a band is an open polyline: close the ring
    const points = p[0] === p[n - 2] && p[1] === p[n - 1] ? p : [...p, p[0], p[1]]
    out.push({ points, half, edge, core, under: true })
  }
  return out
}
