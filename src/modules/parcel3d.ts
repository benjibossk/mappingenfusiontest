// Volumes of the ensembles for the 3D view (src/view3d): real sizes of the prefabs, no model. Pure (no DOM).

import { prefabDims, type PrefabDims } from '../library/dims'
import type { Box3D } from '../view3d'
import type { ZoneItem } from './zones'
import { toWorld } from './gen-common'

const cache = new Map<string, PrefabDims | null>()
/** size of a prefab; a colour variant missing from the catalogue has the size of the plain one */
function dims(p: string): PrefabDims | null {
  let d = cache.get(p)
  if (d === undefined) cache.set(p, d = prefabDims(p) ?? prefabDims(p.replace(/^\{[0-9A-F]{16}\}/i, '').replace(/_white\.et$/, '.et')))
  return d
}
export interface Solids { houses: Box3D[]; props: Box3D[]; walls: { pts: number[]; h: number; t: number; hedge?: boolean }[]; trees: number[]; kinds: number[] }

/** a house box with a gabled roof: 45 degree slopes under the ridge, chimneys not counted */
export function gable(b: Box3D): Box3D {
  const short = Math.min(b.w, b.d)
  if (short < 3 || short > 16 || b.h < 2.5) return b
  const eaves = Math.min(b.h * 0.7, Math.max(b.h * 0.45, b.h - short / 2 - 1))
  return { ...b, eaves, h: Math.min(b.h, eaves + short / 2) }
}
/** houses, walls, trees, bushes and small objects of the placed ensembles */
export function ensembleSolids(zones: ZoneItem[]): Solids {
  const o: Solids = { houses: [], props: [], walls: [], trees: [], kinds: [] }
  for (const z of zones) if (z.sub.startsWith('parcel:ww2')) for (const e of z.entities) {
    const n = e.prefab.split('/').pop()!, d = dims(e.prefab), yaw = e.yaw ?? 0
    if (/^[tbp]_/i.test(n)) {
      const tree = /^t_/i.test(n)
      o.trees.push(e.x, e.z, d ? Math.max(0.2, Math.min(1.8, d.h / (tree ? 14 : 3.5))) : 0.6)
      o.kinds.push(tree ? (/_(pinus|picea|abies|larix)_/i.test(n) ? 1 : 0) : 2)
      continue
    }
    if (!d) continue
    const [cx, cz] = toWorld(e.x, e.z, yaw, d.cx, d.cz)
    if (/Wall|Fence|Hedge|DirtCover/i.test(n) && Math.max(d.w, d.dz) > 1) {
      const wide = d.w >= d.dz, L = (wide ? d.w : d.dz) / 2, a = toWorld(cx, cz, yaw, wide ? -L : 0, wide ? 0 : -L), b = toWorld(cx, cz, yaw, wide ? L : 0, wide ? 0 : L)
      o.walls.push({ pts: [...a, ...b], h: d.h, t: Math.max(0.15, Math.min(d.w, d.dz)), ...(/Hedge|DirtCover/i.test(n) ? { hedge: true } : {}) })
      continue
    }
    const box: Box3D = { cx, cz, w: d.w, d: d.dz, h: d.h, yaw: (-yaw * Math.PI) / 180 }
    if (/Structures\//.test(e.prefab) && d.w * d.dz > 12 && d.h > 2 && !/Ruin|Pole|Trench|Gate/i.test(n)) o.houses.push(gable(box))
    else if (d.h >= 0.25) o.props.push(box)
  }
  return o
}
