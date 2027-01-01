// Ensembles laid along the roads that already exist (survey or game world) instead of bringing their own.
// The main road of the ensemble is only a guide axis: every object keeps its distance along that road and its offset
// from the road edge, and is carried onto the real road, bends included. Side streets are matched to real junctions.
// The public roads of the ensemble are never sent; private ones (farm drive, church path) stay as paths. What would
// stand on another real road is left out. Pure (no DOM).

import type { Composition } from '../library/schema'
import { prefabDims } from '../library/dims'
import { boxesOverlap, toWorld, type Box } from './gen-common'
import { centreLine, roadHalf, type Road } from './roads'

type P = [number, number]
/** sampled centre line; s = arc length at each point, half = half width at each point */
interface Line { p: P[]; s: number[]; half: number[]; len: number }
interface Src { line: Line; id: number }
interface Arm { u: number; side: 1 | -1; ang: number; line: Line; src: number }

export type FitWhy = 'noRoad' | 'short' | 'bend' | 'junction' | 'crowded'
export type RoadFit =
  | { ok: true; parcel: Composition; x: number; z: number; yaw: number; dropped: number; outline: number[] }
  | { ok: false; why: FitWhy }

const STEP = 3
/** a road end this close to another road is joined to it (metres past the edge) */
const JOIN = 3
/** how far from the pointer a road may be, beyond the parcel's own depth */
const REACH = 40
const MAX_TURN = 45
/** share of the objects that may be left out before the place is refused */
export const DROP_MAX = 0.2
const DEG = 180 / Math.PI
const r2 = (v: number) => Math.round(v * 100) / 100
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180
const heading = (t: P) => Math.atan2(t[0], t[1]) * DEG

function mkLine(p: P[], half: number | number[]): Line {
  const s = [0]
  for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  return { p, s, half: typeof half === 'number' ? p.map(() => half) : half, len: s[s.length - 1] }
}
function sample(pts: number[], half: number): Line {
  const c = centreLine(pts, STEP), p: P[] = []
  for (let i = 0; i + 1 < c.length; i += 2) if (!p.length || Math.hypot(c[i] - p[p.length - 1][0], c[i + 1] - p[p.length - 1][1]) > 0.05) p.push([c[i], c[i + 1]])
  return mkLine(p, half)
}
const flip = (l: Line): Line => mkLine([...l.p].reverse(), [...l.half].reverse())

/** point at arc length s; past the ends the line goes straight on */
function at(l: Line, s: number): P {
  let i = 1
  if (s >= l.len) i = l.p.length - 1
  else if (s > 0) { let a = 0, b = l.s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (l.s[m] <= s) a = m; else b = m } i = b }
  const a = l.p[i - 1], b = l.p[i], k = (s - l.s[i - 1]) / (l.s[i] - l.s[i - 1] || 1)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
}
const halfAt = (l: Line, s: number) => l.half[Math.max(0, Math.min(l.half.length - 1, Math.round((s / (l.len || 1)) * (l.half.length - 1))))]
/** unit tangent over a chord of +-win metres */
function tangent(l: Line, s: number, win: number): P {
  const a = at(l, s - win), b = at(l, s + win), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]
}
/** nearest place on the line: arc length (beyond the ends too), signed offset (+ = left), distance */
function project(l: Line, x: number, z: number): { s: number; v: number; d: number } {
  let best = { s: 0, v: 0, d: Infinity }
  const n = l.p.length
  for (let i = 1; i < n; i++) {
    const [ax, az] = l.p[i - 1]
    // the line cannot come closer than the best place before it has run the difference: skip that far
    const spare = Math.sqrt((x - ax) * (x - ax) + (z - az) * (z - az)) - best.d - 0.01
    if (spare > l.s[i] - l.s[i - 1]) { const upTo = l.s[i - 1] + spare; while (i < n - 1 && l.s[i + 1] < upTo) i++; continue }
    const vx = l.p[i][0] - ax, vz = l.p[i][1] - az, L = Math.hypot(vx, vz) || 1
    const raw = ((x - ax) * vx + (z - az) * vz) / L
    const q = Math.max(i === 1 ? -Infinity : 0, Math.min(i === n - 1 ? Infinity : L, raw)), c = Math.max(0, Math.min(L, raw))
    const d = Math.hypot(x - ax - (vx / L) * c, z - az - (vz / L) * c)
    if (d < best.d - 1e-9) {
      const px = x - ax - (vx / L) * q, pz = z - az - (vz / L) * q
      best = { s: l.s[i - 1] + q, v: Math.hypot(px, pz) * (-vz * px + vx * pz >= 0 ? 1 : -1), d }
    }
  }
  return best
}
const slice = (l: Line, a: number, b: number): Line => mkLine(l.p.slice(a, b + 1), l.half.slice(a, b + 1))

/** the road followed through its junctions, straightest way on, up to `reach` metres past both ends */
function chain(net: Src[], start: Src, reach: number): Line {
  let l = start.line
  const used = new Set([start.id])
  for (const back of [false, true]) {
    if (back) l = flip(l)
    for (let more = reach; more > 0;) {
      const e = l.p[l.p.length - 1], t = tangent(l, l.len - 6, 6)
      let best: { line: Line; turn: number; id: number } | null = null
      for (const q of net) {
        if (used.has(q.id)) continue
        const j = project(q.line, e[0], e[1])
        if (j.d > JOIN + 1) continue
        let k = 0
        while (k < q.line.s.length - 1 && q.line.s[k] < j.s) k++
        for (const part of [slice(q.line, k, q.line.p.length - 1), flip(slice(q.line, 0, Math.max(0, k - (k > 0 && q.line.s[k] > j.s ? 1 : 0))))]) {
          if (part.p.length < 3 || part.len < 8) continue
          const turn = Math.abs(wrap(heading(tangent(part, 6, 6)) - heading(t)))
          if (turn < MAX_TURN && (!best || turn < best.turn)) best = { line: part, turn, id: q.id }
        }
      }
      if (!best) break
      used.add(best.id); more -= best.line.len
      const add = Math.hypot(best.line.p[0][0] - e[0], best.line.p[0][1] - e[1]) < 0.5 ? 1 : 0
      l = mkLine([...l.p, ...best.line.p.slice(add)], [...l.half, ...best.line.half.slice(add)])
    }
    if (back) l = flip(l)
  }
  return l
}

const widest = new WeakMap<Line, number>()
const maxHalf = (l: Line) => { let w = widest.get(l); if (w === undefined) widest.set(l, w = l.half.reduce((a, b) => Math.max(a, b), 0)); return w }

/** roads that leave the line: where, on which side, at which angle. A loop that comes back is not an arm. */
function armsOf(net: Src[], g: Line): { arms: Arm[]; loops: Set<number> } {
  const arms: Arm[] = [], loops = new Set<number>()
  for (const q of net) {
    const near: boolean[] = new Array(q.line.p.length).fill(false)
    for (let i = 0; i < near.length;) {
      const j = project(g, q.line.p[i][0], q.line.p[i][1])
      near[i] = j.d < halfAt(g, j.s) + JOIN
      const upTo = q.line.s[i] + j.d - maxHalf(g) - JOIN // no contact before that
      do i++; while (i < near.length && q.line.s[i] < upTo)
    }
    for (let i = 0; i < near.length; i++) {
      if (near[i]) continue
      let e = i
      while (e + 1 < near.length && !near[e + 1]) e++
      const a = i > 0, b = e < near.length - 1
      if (a && b) loops.add(q.id)
      else if (a || b) {
        const out = a ? slice(q.line, i, e) : flip(slice(q.line, i, e))
        if (out.p.length > 1 && out.len > 6) {
          const t = tangent(out, 6, 6), back = at(out, 0), j0 = project(g, back[0], back[1]), gt = tangent(g, j0.s, 6)
          // the contact is where the arm, prolonged backwards, meets the axis
          const across = Math.abs(gt[0] * t[1] - gt[1] * t[0]), along = gt[0] * t[0] + gt[1] * t[1]
          const u = j0.s - (across > 0.3 ? (Math.abs(j0.v) * along) / across : 0), p0 = at(g, u)
          const m = at(out, 9), side = project(g, m[0], m[1]).v >= 0 ? 1 : -1
          arms.push({ u, side, ang: Math.abs(wrap(heading(t) - heading(gt))), line: mkLine([p0, ...out.p], [out.half[0], ...out.half]), src: q.id })
        }
      }
      i = e
    }
  }
  return { arms, loops }
}

interface Design { guide: Line; arms: Arm[]; priv: { surface: string; width: number; line: Line }[]; all: Line[]; from: number; to: number; mid: number; side: number }
const designs = new WeakMap<Composition, Design | { none: true }>()
/** what the ensemble's own roads mean: the axis, the side streets, the private accesses; null = no road of its own */
function designOf(c: Composition): Design | null {
  const had = designs.get(c)
  if (had) return 'none' in had ? null : had
  const net = (c.roads ?? []).map((r, id): Src => ({ id, line: sample(r.pts, r.width / 2) })).filter((q) => q.line.p.length > 1)
  // a yard that closes on itself is not a road
  const big = net.filter((q) => { const [a, b] = [q.line.p[0], q.line.p[q.line.p.length - 1]]; return Math.hypot(a[0] - b[0], a[1] - b[1]) >= 0.4 * Math.max(c.size.w, c.size.d) })
  if (!big.length) { designs.set(c, { none: true }); return null }
  const main = big.reduce((a, b) => (b.line.half[0] > a.line.half[0] + 0.01 || (Math.abs(b.line.half[0] - a.line.half[0]) < 0.02 && b.line.len > a.line.len + 1) ? b : a))
  const guide = chain(net, main, 300)
  const { arms: every, loops } = armsOf(net, guide)
  const w = c.size.w / 2, d = c.size.d / 2
  const arms = every.filter((a) => { const e = a.line.p[a.line.p.length - 1]; return !loops.has(a.src) && a.line.len > 20 && Math.min(w - Math.abs(e[0]), d - Math.abs(e[1])) < 8 })
  const pub = new Set(arms.map((a) => a.src))
  const priv = net.filter((q) => q.id !== main.id && !pub.has(q.id) && q.line.p.some(([x, z]) => { const j = project(guide, x, z); return j.d > halfAt(guide, j.s) + 1 }))
    .map((q) => ({ surface: c.roads![q.id].surface, width: c.roads![q.id].width, line: q.line }))
  let from = Infinity, to = -Infinity
  for (const i of c.items) { const j = project(guide, i.x, i.z); if (nearestAxis(guide, arms, i.x, i.z) < 0) { from = Math.min(from, j.s); to = Math.max(to, j.s) } }
  if (!(to > from)) { from = 0; to = guide.len }
  // which side the plot is on: the mean offset of its objects
  const mean = c.items.reduce((s, i) => s + project(guide, i.x, i.z).v, 0) / c.items.length
  const out: Design = { guide, arms, priv, all: net.map((q) => q.line), from, to, mid: (from + to) / 2, side: Math.abs(mean) > 5 ? Math.sign(mean) : 0 }
  designs.set(c, out)
  return out
}
/** -1 = the axis, else the index of the side street the point belongs to */
function nearestAxis(guide: Line, arms: Arm[], x: number, z: number): number {
  const g = project(guide, x, z)
  let best = Math.abs(g.v) - halfAt(guide, g.s), k = -1
  arms.forEach((a, n) => { const j = project(a.line, x, z); if (j.s > 0 && Math.abs(j.v) - a.line.half[0] < best) { best = Math.abs(j.v) - a.line.half[0]; k = n } })
  return k
}

/** true when the ensemble follows a road (it has a public road of its own) */
export const followsRoad = (c: Composition) => !!c.ensemble && !!designOf(c)

const PLANT = /\/[tbp]_[^/]*\.et$/i
const BUILDING = /Structures\/(?!.*(Wall|Fence|Pole|Gate|Trench)).*(House|Barn|Church|Chapel|Villa|Shed|Hayloft|Farm)/i
type Item = Composition['items'][number]
/** ground box of an object; plants count as their trunk */
function boxOf(i: Item, x: number, z: number, yaw: number): Box {
  if (PLANT.test(i.prefab)) return { x, z, yaw, hw: 0.3, hd: 0.3 }
  const d = prefabDims(i.prefab) ?? prefabDims(i.prefab.replace(/^\{[0-9A-F]{16}\}/, '').replace(/_white\.et$/, '.et'))
  if (!d) return { x, z, yaw, hw: 0.5, hd: 0.5 }
  const [cx, cz] = toWorld(x, z, yaw, d.cx, d.cz)
  return { x: cx, z: cz, yaw, hw: d.w / 2, hd: d.dz / 2 }
}
/** the stretches of a line that pass within R of a point (long roads are walked in strides) */
function stretches(l: Line, x: number, z: number, R: number): Line[] {
  const out: Line[] = [], n = l.p.length, off = (i: number) => Math.hypot(l.p[i][0] - x, l.p[i][1] - z) - R
  for (let i = 0; i < n;) {
    const d = off(i)
    if (d > 0) { const upTo = l.s[i] + d; i++; while (i < n && l.s[i] < upTo) i++; continue }
    let e = i
    while (e + 1 < n && off(e + 1) <= 0) e++
    out.push(slice(l, Math.max(0, i - 1), Math.min(n - 1, e + 1)))
    i = e + 1
  }
  return out
}
/** how far the box reaches into the roads (metres, <= 0 = clear) */
function intoRoads(b: Box, lines: Line[]): number {
  let deep = -Infinity
  const R = Math.hypot(b.hw, b.hd), nx = Math.max(1, Math.ceil(b.hw / 1.5)), nz = Math.max(1, Math.ceil(b.hd / 1.5))
  for (const road of lines) for (const l of stretches(road, b.x, b.z, R + maxHalf(road) + STEP + 2)) {
    const c = project(l, b.x, b.z)
    if (c.d > R + halfAt(l, c.s) + 1) continue
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const [x, z] = toWorld(b.x, b.z, b.yaw, (b.hw * i) / nx, (b.hd * j) / nz), q = project(l, x, z)
      if (q.d < halfAt(l, q.s) + 2) deep = Math.max(deep, halfAt(l, q.s) - q.d)
    }
  }
  return deep
}
const TOUCH = 0.3

const netCache = new WeakMap<Road[], Src[]>()
/** the real roads, sampled once per list (pass the same array to reuse it) */
function network(roads: Road[]): Src[] {
  let n = netCache.get(roads)
  if (!n) netCache.set(roads, n = roads.filter((r) => r.pts.length >= 4).map((r, id) => ({ id, line: sample(r.pts, roadHalf(r)) })).filter((q) => q.line.p.length > 1))
  return n
}
interface Way { l: Line; arms?: Arm[] }
const wayCache = new WeakMap<Src[], Map<string, [Way, Way]>>()
/** a real road followed through its junctions, both ways round, with the roads that leave it: worked out once */
function waysOf(net: Src[], start: Src, reach: number): [Way, Way] {
  let m = wayCache.get(net)
  if (!m) wayCache.set(net, m = new Map())
  const key = start.id + ':' + reach
  let w = m.get(key)
  if (!w) { const l = chain(net, start, reach); m.set(key, w = [{ l }, { l: flip(l) }]) }
  return w
}
const around = (net: Src[], x: number, z: number, R: number) => net.filter((q) => q.line.p.some((p) => Math.abs(p[0] - x) < R && Math.abs(p[1] - z) < R))

interface Placed { item: Item; x: number; z: number; yaw: number }
/** leaves out what stands on a real road (unless made to stand on one) and what the bend pushed into a house */
function sift(items: Placed[], design: Line[], real: Line[]): Placed[] {
  const boxes = items.map((q) => boxOf(q.item, q.x, q.z, q.yaw)), was = items.map((q) => boxOf(q.item, q.item.x, q.item.z, q.item.yaw))
  const gone = items.map((_, k) => intoRoads(boxes[k], real) > TOUCH && !(design.length && intoRoads(was[k], design) > TOUCH))
  const area = (b: Box) => b.hw * b.hd * 4
  items.forEach((q, a) => {
    if (gone[a] || !BUILDING.test(q.item.prefab) || area(boxes[a]) < 20) return
    items.forEach((_, b) => {
      if (a === b || gone[b] || area(boxes[b]) > area(boxes[a]) || Math.hypot(boxes[a].x - boxes[b].x, boxes[a].z - boxes[b].z) > 40) return
      if (boxesOverlap(boxes[a], boxes[b], -0.3) && !boxesOverlap(was[a], was[b], -0.1)) gone[b] = true
    })
  })
  return items.filter((_, k) => !gone[k])
}

/** an ensemble without a road of its own: same place, minus what would stand on a real road */
export function dropOnRoads(c: Composition, roads: Road[], x: number, z: number, yaw: number): RoadFit {
  const near = around(network(roads), x, z, Math.hypot(c.size.w, c.size.d) / 2 + 20).map((q) => q.line)
  const all = c.items.map((item): Placed => { const [wx, wz] = toWorld(x, z, yaw, item.x, item.z); return { item, x: wx, z: wz, yaw: yaw + item.yaw } })
  const kept = near.length ? sift(all, [], near) : all, dropped = all.length - kept.length
  if (dropped > all.length * DROP_MAX) return { ok: false, why: 'crowded' }
  const w = c.size.w / 2, d = c.size.d / 2
  return { ok: true, parcel: dropped ? { ...c, items: kept.map((q) => q.item) } : c, x, z, yaw, dropped, outline: [[-w, -d], [w, -d], [w, d], [-w, d]].flatMap(([a, b]) => toWorld(x, z, yaw, a, b)) }
}

/**
 * The ensemble carried onto the real road nearest to (x, z). A one-sided plot (farm, church) goes to the side of the
 * road the pointer is on; `turn` puts a two-sided one the other way round. null = the ensemble has no road of its own.
 */
export function fitToRoads(c: Composition, roads: Road[], x: number, z: number, turn = false): RoadFit | null {
  const D = designOf(c)
  if (!D) return null
  const size = Math.max(c.size.w, c.size.d), net = around(network(roads), x, z, size * 2 + 200)
  let start: Src | null = null, sd = REACH + size / 2
  for (const q of net) { const d = project(q.line, x, z).d; if (d < sd) { sd = d; start = q } }
  if (!start) return { ok: false, why: 'noRoad' }
  const ways = waysOf(network(roads), start, Math.ceil((size + 100) / 50) * 50)
  let pick: { l: Line; s0: number; arms: Line[]; score: number } | null = null
  for (const rev of [false, true]) {
    const way = ways[rev ? 1 : 0], l = way.l, me = project(l, x, z)
    const wrong = D.side ? (Math.sign(me.v) !== D.side ? 1000 : 0) : rev !== turn ? 1000 : 0
    if (!D.arms.length) {
      if (wrong) continue
      pick = { l, s0: me.s - D.mid, arms: [], score: 0 }
      continue
    }
    const arms = way.arms ??= armsOf(network(roads), l).arms
    for (const first of arms) {
      const s0 = first.u - D.arms[0].u
      if (Math.abs(s0 + D.mid - me.s) > size) continue
      const got: Line[] = []
      let score = Math.abs(s0 + D.arms[0].u - me.s) / 5 + (rev !== turn ? 3 : 0)
      for (const a of D.arms) {
        let best: Arm | null = null, bs = Infinity
        for (const r of arms) {
          const du = Math.abs(r.u - s0 - a.u), da = Math.abs(r.ang - a.ang)
          if (r.side !== a.side || du > 12 || da > 40 || r.line.len < Math.min(30, a.line.len / 2) || got.includes(r.line)) continue
          if (du + da / 3 < bs) { bs = du + da / 3; best = r }
        }
        if (!best) break
        got.push(best.line); score += bs
      }
      if (got.length === D.arms.length && (!pick || score < pick.score)) pick = { l, s0, arms: got, score }
    }
  }
  if (!pick) return { ok: false, why: D.arms.length ? 'junction' : 'noRoad' }
  const { l } = pick, need = D.to - D.from
  let { s0 } = pick
  if (!D.arms.length) {
    // slide along the road rather than run past its end
    if (l.len < need - 6) return { ok: false, why: 'short' }
    s0 = Math.max(-D.from - 3, Math.min(l.len - D.to + 3, s0))
  } else if (s0 + D.from < -15 || s0 + D.to > l.len + 15) return { ok: false, why: 'short' }
  // the bends the parcel must swallow, seen over 60 m
  const whole = heading(tangent(l, s0 + D.mid, need / 2)) - heading(tangent(D.guide, D.mid, need / 2))
  let bent = 0
  for (let u = D.from; u <= D.to; u += 6) bent = Math.max(bent, Math.abs(wrap(heading(tangent(l, s0 + u, 30)) - heading(tangent(D.guide, u, 30)) - whole)))
  if (bent > MAX_TURN) return { ok: false, why: 'bend' }

  const move = (px: number, pz: number): { x: number; z: number; turn: number } => {
    const k = nearestAxis(D.guide, D.arms, px, pz), from = k < 0 ? D.guide : D.arms[k].line, to = k < 0 ? l : pick!.arms[k]
    const j = project(from, px, pz), s = k < 0 ? s0 + j.s : j.s, hd = halfAt(from, j.s), hr = halfAt(to, s)
    const v = Math.abs(j.v) > hd * 0.8 ? j.v + Math.sign(j.v) * (hr - hd) : (j.v * hr) / hd
    // the deeper the object, the longer the stretch of road it lines up with: back lots do not fan out in a bend
    const win = Math.max(10, Math.abs(v)), p = at(to, s), t = tangent(to, s, win)
    return { x: p[0] - t[1] * v, z: p[1] + t[0] * v, turn: heading(t) - heading(tangent(from, j.s, win)) }
  }
  const carry = (pts: P[]) => pts.map(([a, b]): P => { const q = move(a, b); return [q.x, q.z] })
  const all = c.items.map((item): Placed => { const q = move(item.x, item.z); return { item, x: q.x, z: q.z, yaw: item.yaw + q.turn } })
  const real = net.map((q) => q.line), kept = sift(all, D.all, real), dropped = all.length - kept.length
  if (dropped > all.length * DROP_MAX) return { ok: false, why: 'crowded' }

  // back to a composition in the frame of the road, centred on what is left
  const yaw = wrap(whole), a = yaw / DEG, cs = Math.cos(a), sn = Math.sin(a)
  const loc = (wx: number, wz: number): P => [wx * cs - wz * sn, wx * sn + wz * cs]
  const L = kept.map((q) => loc(q.x, q.z)), lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
  for (const q of L) for (const n of [0, 1]) { lo[n] = Math.min(lo[n], q[n]); hi[n] = Math.max(hi[n], q[n]) }
  const mx = (lo[0] + hi[0]) / 2, mz = (lo[1] + hi[1]) / 2, [ox, oz] = toWorld(0, 0, yaw, mx, mz)
  const local = (p: P[]) => p.flatMap(([wx, wz]) => { const q = loc(wx, wz); return [r2(q[0] - mx), r2(q[1] - mz)] })
  const w = c.size.w / 2, d = c.size.d / 2, rim: P[] = []
  for (const [p, q] of [[[-w, -d], [w, -d]], [[w, -d], [w, d]], [[w, d], [-w, d]], [[-w, d], [-w, -d]]]) for (let i = 0; i < 12; i++) rim.push([p[0] + ((q[0] - p[0]) * i) / 12, p[1] + ((q[1] - p[1]) * i) / 12])
  const paths = D.priv.flatMap((r) => {
    const p = carry(r.line.p), on = p.map(([px, pz]) => real.some((q) => { const j = project(q, px, pz); return j.d < halfAt(q, j.s) - 0.3 }))
    let i = 0, e = p.length - 1
    while (i < e && on[i]) i++
    while (e > i && on[e]) e--
    return e > i ? [{ surface: r.surface, width: r.width, pts: local(p.slice(i, e + 1)) }] : []
  })
  const { roads: _roads, ...rest } = c
  void _roads
  return {
    ok: true, x: r2(ox), z: r2(oz), yaw: r2(yaw), dropped, outline: carry(rim).flat(),
    parcel: {
      ...rest, size: { w: r2(hi[0] - lo[0] + 4), d: r2(hi[1] - lo[1] + 4) },
      items: kept.map((q, k) => ({ ...q.item, x: r2(L[k][0] - mx), z: r2(L[k][1] - mz), yaw: r2(wrap(q.yaw - yaw)) })),
      ...(paths.length ? { roads: paths } : {}),
      ...(c.cuts?.length ? { cuts: c.cuts.map((q) => ({ ...q, pts: local(carry(sample(q.pts, 1).p)) })) } : {}),
      ...(c.craters?.length ? { craters: c.craters.map((q) => { const [n] = carry([[q.x, q.z]]), [cx, cz] = local([n]); return { ...q, x: cx, z: cz } }) } : {}),
    },
  }
}

/** places along the real roads where the ensemble fits, best first (fewest objects left out) */
export function suggestRoadSpots(c: Composition, roads: Road[], o: { blocked: { x: number; z: number; r: number }[]; ok?: (x: number, z: number) => boolean; n?: number }): { x: number; z: number; yaw: number }[] {
  const D = designOf(c)
  if (!D) return []
  const net = network(roads), R = Math.min(c.size.w, c.size.d) / 2, got: { x: number; z: number; yaw: number; cx: number; cz: number; bad: number }[] = []
  const tries = net.flatMap((q) => { const out: P[] = [], n = Math.max(1, Math.round(q.line.len / Math.max(40, c.size.w * 0.6))); for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n) * q.line.len, p = at(q.line, s), t = tangent(q.line, s, 10); for (const v of D.side ? [8, -8] : [0]) out.push([p[0] - t[1] * v, p[1] + t[0] * v]) } return out })
  const every = Math.max(1, Math.ceil(tries.length / 250))
  tries.forEach(([x, z], k) => {
    if (k % every || (o.ok && !o.ok(x, z)) || o.blocked.some((b) => Math.hypot(b.x - x, b.z - z) < b.r)) return
    const f = fitToRoads(c, roads, x, z)
    if (!f?.ok || o.blocked.some((b) => Math.hypot(b.x - f.x, b.z - f.z) < b.r + R)) return
    if (o.ok) for (let i = 0; i < f.outline.length; i += 8) if (!o.ok(f.outline[i], f.outline[i + 1])) return
    got.push({ x, z, yaw: f.yaw, cx: f.x, cz: f.z, bad: f.dropped / c.items.length })
  })
  const out: typeof got = []
  for (const g of got.sort((a, b) => a.bad - b.bad)) if (out.length < (o.n ?? 5) && !out.some((p) => Math.hypot(p.cx - g.cx, p.cz - g.cz) < Math.max(c.size.w, c.size.d) * 0.8)) out.push(g)
  return out.map(({ x, z, yaw }) => ({ x, z, yaw }))
}
