// Sets of a building pack: several models that stand together as one farm or one manor (a long range, an L, a U).
// An entry of the pack file with `parts` instead of `prefab`:
//   { set, parts: [{ prefab: path | [path of look 1, look 2...], x, z, yaw, w, d, cx?, cz? }], outline? }
// in the set's own frame, metres, yard on local +Z. All parts of a set stand at one height (pads.ts) and share one look.
// `outline`: the real footprint the set was drawn for, in the same frame: it goes there, and nowhere else.
// Pure (no DOM).
import type { Building } from '../data/buildings'

export interface SetPart { prefab: string[]; x: number; z: number; yaw: number; w: number; d: number; cx?: number; cz?: number } // cx, cz: centre of the model when it is not its origin
export interface BuildingSet { set: string; parts: SetPart[]; outline?: number[]; area: number; box: [number, number, number, number] } // box: minX minZ maxX maxZ
export interface SetPose { set: BuildingSet; x: number; z: number; yaw: number; iou: number }

const PATH = /^\{[0-9A-F]{16}\}.+\.et$/
export const isSet = (e: unknown) => !!e && typeof e === 'object' && 'parts' in e

const rot = (x: number, z: number, yaw: number): [number, number] => {
  const a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  return [x * c + z * s, -x * s + z * c]
}
/** footprint of a part, in the frame of the set */
const partCorners = (p: SetPart) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const [x, z] = rot((p.cx ?? 0) + (u * p.w) / 2, (p.cz ?? 0) + (v * p.d) / 2, p.yaw); return [p.x + x, p.z + z] })

/** the sets of a pack file; throws on a damaged one */
export function readSets(json: unknown): BuildingSet[] {
  if (!Array.isArray(json)) return []
  return json.filter(isSet).map((e) => {
    const { set, parts, outline } = e as Record<string, any>
    if (typeof set !== 'string' || !Array.isArray(parts) || !parts.length || (outline !== undefined && !(Array.isArray(outline) && outline.length >= 6 && outline.every(Number.isFinite)))) throw new Error('not a building pack')
    const ps: SetPart[] = parts.map((p) => {
      const prefab = Array.isArray(p?.prefab) ? p.prefab : [p?.prefab]
      if (!prefab.length || !prefab.every((q: unknown) => typeof q === 'string' && PATH.test(q)) || ![p.x, p.z, p.yaw].every(Number.isFinite) || !(p.w > 0) || !(p.d > 0)) throw new Error('not a building pack')
      return { prefab, x: p.x, z: p.z, yaw: p.yaw, w: p.w, d: p.d, ...(Number.isFinite(p.cx) ? { cx: p.cx } : {}), ...(Number.isFinite(p.cz) ? { cz: p.cz } : {}) }
    })
    const c = ps.flatMap(partCorners), xs = c.map((q) => q[0]), zs = c.map((q) => q[1])
    return { set, parts: ps, ...(outline ? { outline } : {}), area: ps.reduce((a, p) => a + p.w * p.d, 0), box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] }
  })
}

export const ringArea = (p: number[]) => { let a = 0; for (let i = 0, n = p.length; i < n; i += 2) a += p[i] * p[(i + 3) % n] - p[(i + 2) % n] * p[i + 1]; return Math.abs(a) / 2 }
const inRing = (p: number[], x: number, z: number) => {
  let r = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) r = !r
  return r
}

const STEP = 0.75 // m, sampling of a footprint
const SAME = 0.35 // m, an outline drawn from this very footprint

/** the pose that lays a set's own outline on a ring, null when the ring is another building */
export function poseOnOutline(ring: number[], s: BuildingSet): SetPose | null {
  const o = s.outline
  if (!o || Math.abs(o.length - ring.length) > 2) return null // a ring may repeat its first point
  const n = Math.min(o.length, ring.length) / 2
  let ox = 0, oz = 0, rx = 0, rz = 0
  for (let i = 0; i < n; i++) { ox += o[i * 2] / n; oz += o[i * 2 + 1] / n; rx += ring[i * 2] / n; rz += ring[i * 2 + 1] / n }
  let dot = 0, cross = 0
  for (let i = 0; i < n; i++) {
    const ax = o[i * 2] - ox, az = o[i * 2 + 1] - oz, bx = ring[i * 2] - rx, bz = ring[i * 2 + 1] - rz
    dot += ax * bx + az * bz; cross += az * bx - ax * bz
  }
  const yaw = (Math.atan2(cross, dot) * 180) / Math.PI
  for (let i = 0; i < n; i++) { const [x, z] = rot(o[i * 2] - ox, o[i * 2 + 1] - oz, yaw); if (Math.hypot(rx + x - ring[i * 2], rz + z - ring[i * 2 + 1]) > SAME) return null }
  const [x, z] = rot(ox, oz, yaw)
  return { set: s, x: rx - x, z: rz - z, yaw, iou: 1 }
}

/** the poses of the sets on a footprint, best shared area first. `yaw`: direction of one of its long walls;
 *  `yard`: where the yard of a straight range should look, [dx, dz]. Parts at right angles only. */
export function fitSets(ring: number[], sets: BuildingSet[], yaw: number, min = 0.6, yard?: [number, number]): SetPose[] {
  const area = ringArea(ring), out: (SetPose & { score: number })[] = []
  const near = sets.filter((s) => !s.outline && Math.min(s.area, area) / Math.max(s.area, area) >= min)
  if (!near.length) return []
  for (const turn of [0, 90, 180, 270]) {
    const y = Math.round(yaw + turn)
    // the footprint in the frame of the set
    const q: number[] = []
    for (let i = 0; i < ring.length; i += 2) q.push(...rot(ring[i], ring[i + 1], -y))
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); z0 = Math.min(z0, q[i + 1]); z1 = Math.max(z1, q[i + 1]) }
    const pts: number[] = []
    for (let x = x0 + STEP / 2; x < x1; x += STEP) for (let z = z0 + STEP / 2; z < z1; z += STEP) if (inRing(q, x, z)) pts.push(x, z)
    const k = pts.length / 2
    if (!k) continue
    const [vx, vz] = yard ? rot(yard[0], yard[1], -y) : [0, 0], look = yard ? (0.03 * vz) / (Math.hypot(vx, vz) || 1) : 0
    for (const s of near) {
      const [a0, b0, a1, b1] = s.box
      if (Math.abs(a1 - a0 - (x1 - x0)) > 8 || Math.abs(b1 - b0 - (z1 - z0)) > 8) continue
      let best: SetPose | null = null
      for (const ox of [x0 - a0, (x0 + x1 - a0 - a1) / 2, x1 - a1]) for (const oz of [z0 - b0, (z0 + z1 - b0 - b1) / 2, z1 - b1]) {
        let hit = 0
        for (let i = 0; i < pts.length; i += 2) for (const p of s.parts) {
          const side = Math.abs(Math.round(p.yaw / 90)) % 2
          if (Math.abs(pts[i] - ox - p.x) <= (side ? p.d : p.w) / 2 && Math.abs(pts[i + 1] - oz - p.z) <= (side ? p.w : p.d) / 2) { hit++; break }
        }
        const both = (hit / k) * area, iou = both / (area + s.area - both)
        if (!best || iou > best.iou) { const [x, z] = rot(ox, oz, y); best = { set: s, x, z, yaw: y, iou } }
      }
      if (best && best.iou >= min) out.push({ ...best, score: best.iou + look })
    }
  }
  return out.sort((a, b) => b.score - a.score).map(({ score: _, ...p }) => p)
}

/** the models of a set at a pose: world position and footprint of each */
export function setParts(p: SetPose, look = 0) {
  return p.set.parts.map((q) => {
    const [dx, dz] = rot(q.x, q.z, p.yaw), x = p.x + dx, z = p.z + dz, yaw = (((p.yaw + q.yaw) % 360) + 360) % 360
    return { prefab: q.prefab[look % q.prefab.length], x, z, yaw: Math.round(yaw * 100) / 100, corners: partCorners(q).flatMap(([u, v]) => { const [a, b] = rot(u, v, p.yaw); return [p.x + a, p.z + b] }) }
  })
}

/** shared area of a footprint and one model laid on its enclosing rectangle (w x d, `fill` of it built) */
export function singleIou(w: number, d: number, fill: number, b: Building, turned: boolean) {
  const bw = b.maxX - b.minX, bd = b.maxZ - b.minZ, [u, v] = turned ? [bd, bw] : [bw, bd]
  const both = Math.min(w, u) * Math.min(d, v) * fill
  return both / (w * d * fill + bw * bd - both)
}
