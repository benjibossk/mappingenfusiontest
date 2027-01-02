// OSM buildings -> WW2 parcels ("Parcels instead of plain buildings" in the real-place dialog).
// A fitted OSM building whose category has a free parcel (farm, houseS/M/L, civic) takes the parcel:
// its main building replaces the prefab at the same place and yaw, and the yard, walls, orchard and
// props come with it at export (parcelItems). A parcel is only used where none of its objects falls
// on another building, another parcel, a road or water; otherwise the plain vanilla building stays.
import type { Placed } from './settlements'
import type { Parcel } from './templates'
import type { Road } from './roads'
import { footprintOnRoad, roadIndex } from './townStreets'

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

const inside = (x: number, z: number, c: number[]) => {
  let r = false
  for (let i = 0, j = c.length - 2; i < c.length; j = i, i += 2) {
    const xi = c[i], zi = c[i + 1], xj = c[j], zj = c[j + 1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) r = !r
  }
  return r
}

/** swaps buildings for parcels in place; returns how many were swapped.
 *  keepHouse: the building already chosen stays (building pack), only the yard of the parcel comes with it */
export function swapToParcels(placed: Placed[], parcels: Parcel[], roads: Road[], ok: (x: number, z: number) => boolean, keepHouse = false): number {
  const byCat = new Map<string, Parcel[]>()
  for (const p of parcels) if (p.free && p.cat && p.items.length) (byCat.get(p.cat) ?? byCat.set(p.cat, []).get(p.cat)!).push(p)
  if (!byCat.size) return 0
  const ri = roads.length ? roadIndex(roads) : null
  const taken: number[][] = [] // world rectangles of parcels already laid
  let n = 0
  // big ones first: a farmyard claims its ground before the cottages around it
  const order = placed.map((_, k) => k).sort((a, b) => (placed[b].cat === 'farm' ? 1 : 0) - (placed[a].cat === 'farm' ? 1 : 0))
  for (const k of order) {
    const q = placed[k], list = byCat.get(q.cat)
    if (!list || q.set) continue // a farm in several models has its own yard
    const p = list[hash(q.id) % list.length]
    for (const turn of [0]) { // front stays on the street side the fit chose
      const yaw = q.yaw + turn, a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
      const w = (x: number, z: number): [number, number] => [q.x + x * c + z * s, q.z - x * s + z * c]
      const [x0, z0, x1, z1] = p.bounds
      const rect = [...w(x0, z0), ...w(x1, z0), ...w(x1, z1), ...w(x0, z1)]
      let free = true
      for (const i of p.items.slice(1)) {
        const [x, z] = w(i.x, i.z)
        if (!ok(x, z) || taken.some((t) => inside(x, z, t))) { free = false; break }
        if (ri && footprintOnRoad(ri, [x - 0.8, z - 0.8, x + 0.8, z - 0.8, x + 0.8, z + 0.8, x - 0.8, z + 0.8])) { free = false; break }
        if (placed.some((o, j) => (keepHouse || j !== k) && inside(x, z, o.corners))) { free = false; break }
      }
      // no other building's centre inside the parcel either
      if (free && placed.some((o, j) => j !== k && inside(o.x, o.z, rect))) free = false
      if (!free) continue
      q.tpl = p.name; if (!keepHouse) q.prefab = p.anchor; q.yaw = ((yaw % 360) + 360) % 360
      taken.push(rect); n++
      break
    }
  }
  return n
}
