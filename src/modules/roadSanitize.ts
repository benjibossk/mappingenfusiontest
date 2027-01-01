// Road splines sent to the Workbench (RoadGeneratorEntity on a SplineShapeEntity): the generator logs
// "There are N invalid segments" on points too close together, duplicates, hairpins (backtracking point)
// and turns tighter than the road width. sanitizeRoad() removes those interior points; the end points
// are always kept (they are the junction / snap points).
import type { ProjectShape } from '../project'

/** a RoadGeneratorEntity prefab (Prefabs/WEGenerators/Roads/...) */
export const isRoadGenerator = (gen: string) => /\/WEGenerators\/Roads\//i.test(gen) || /\/RG_[^/]*\.et$/i.test(gen)

/** road width of a shape: its RoadWidth param, else a default */
export function roadWidthOf(sh: ProjectShape, def = 6): number {
  const i = sh.paramKeys?.indexOf('RoadWidth') ?? -1
  const w = i >= 0 ? Number(sh.paramValues?.[i]) : NaN
  return Number.isFinite(w) && w > 0 ? w : def
}

/** flat [x,z,...] → cleaned flat [x,z,...]; minimum spacing max(2, width/2), turns <= maxTurnDeg, radius >= width */
export function sanitizeRoad(pts: number[], width = 6, maxTurnDeg = 120): number[] {
  const P: number[][] = []
  for (let k = 0; k + 1 < pts.length; k += 2) P.push([pts[k], pts[k + 1]])
  if (P.length < 2) return pts.slice()
  const minD = Math.max(2, 0.5 * width), cosMax = Math.cos((maxTurnDeg * Math.PI) / 180)
  const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1])
  // 1. spacing: drop interior points too close to the previous kept one; the last point replaces a too close interior one
  let out: number[][] = [P[0]]
  for (let i = 1; i < P.length; i++) {
    const last = i === P.length - 1
    if (dist(P[i], out[out.length - 1]) >= minD) out.push(P[i])
    else if (last) {
      if (out.length > 1) out[out.length - 1] = P[i]
      else if (dist(P[i], out[0]) > 0.01) out.push(P[i]) // a short road: keep both ends
    }
  }
  // 2. backtracking and tight turns: drop the worst interior point, repeat
  for (let guard = 0; guard < 10000 && out.length > 2; guard++) {
    let worst = -1, worstScore = 0
    for (let i = 1; i < out.length - 1; i++) {
      const a = out[i - 1], b = out[i], c = out[i + 1]
      const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]
      const la = Math.hypot(ux, uz), lb = Math.hypot(vx, vz)
      const cos = (ux * vx + uz * vz) / (la * lb)
      const turn = Math.acos(Math.max(-1, Math.min(1, cos)))
      let score = 0
      if (cos < cosMax) score = 10 + turn // backtracking point
      else if (turn > 1e-3) {
        const radius = Math.min(la, lb) / (2 * Math.tan(turn / 2)) // radius of the arc fitted in the corner
        if (radius < width) score = width / radius
      }
      if (score > worstScore) { worstScore = score; worst = i }
    }
    if (worst < 0) break
    out.splice(worst, 1)
  }
  return out.flatMap((q) => q)
}

/** road-generator shapes: always sent as spline (a RoadGeneratorEntity requires a SplineShapeEntity), points sanitized */
export function sanitizeRoadShape(sh: ProjectShape): ProjectShape {
  if (!isRoadGenerator(sh.generator) || sh.lift?.length) return sh
  return { ...sh, kind: 'spline', points: sanitizeRoad(sh.points, roadWidthOf(sh)).map((v) => Math.round(v * 100) / 100) }
}

/** road mesh height over the ground (m) at each spline point: the RoadEntity is a straight mesh between the points and
 *  the generators keep AdjustHeightMap off, so on a village slope (picture 120 cam 10, 13 %) the 2 m terrain cells rose
 *  through it and the street showed only as the painted Asphalt_01 mask with round grass spots. Arland's roads sit on
 *  ground flattened by the generator; here the mesh is lifted a little instead, points no more than 5 m apart */
export const ROAD_MESH_LIFT = 0.15
const ROAD_LIFT_SPACING = 5
export function liftRoadShape(sh: ProjectShape): ProjectShape {
  if (!isRoadGenerator(sh.generator) || sh.lift?.length || sh.points.length < 4) return sh
  const p = sh.points, out: number[] = []
  for (let i = 0; i + 1 < p.length; i += 2) {
    if (i) {
      const ax = p[i - 2], az = p[i - 1], n = Math.ceil(Math.hypot(p[i] - ax, p[i + 1] - az) / ROAD_LIFT_SPACING)
      for (let k = 1; k < n; k++) out.push(Math.round((ax + ((p[i] - ax) * k) / n) * 100) / 100, Math.round((az + ((p[i + 1] - az) * k) / n) * 100) / 100)
    }
    out.push(p[i], p[i + 1])
  }
  return { ...sh, points: out, lift: out.filter((_, i) => i % 2 === 0).map(() => ROAD_MESH_LIFT) }
}

// ---------------------------------------------------------------------------------------------------------------
// Final road pass, run LAST before a road spline is sent (main.ts toWb). One set of rules, the ones the
// RoadGeneratorEntity checks ("There are N invalid segments on the road"):
//   segment >= max(3, width/2); turn per vertex <= 60 deg (a sharper corner becomes an arc); corner radius
//   >= max(width, 8), i.e. min(la, lb) >= 2R tan(turn/2); no self-intersection.
// Lift points (5 m) are added afterwards on the straight part of each leg only, never inside a corner's
// tangent length, and the lift heights are interpolated onto the final points.
export const ROAD_MAX_TURN_DEG = 60
export const roadMinSeg = (width: number) => Math.max(3, width / 2)
export const roadMinRadius = (width: number) => Math.max(width, 8)

type P2 = [number, number]
const d2 = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1])
const toPts = (flat: number[]): P2[] => { const o: P2[] = []; for (let k = 0; k + 1 < flat.length; k += 2) o.push([flat[k], flat[k + 1]]); return o }
/** turn angle (rad) at b, and leg lengths */
function corner(a: P2, b: P2, c: P2) {
  const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]
  const la = Math.hypot(ux, uz), lb = Math.hypot(vx, vz)
  const cos = la && lb ? (ux * vx + uz * vz) / (la * lb) : 1
  return { turn: Math.acos(Math.max(-1, Math.min(1, cos))), la, lb }
}
/** length of a leg a corner with this turn needs on each side: 2R tan(turn/2) */
const needLen = (turn: number, R: number) => (turn > 1e-3 ? 2 * R * Math.tan(turn / 2) : 0)
function segCross(a: P2, b: P2, c: P2, d: P2): boolean {
  const o = (p: P2, q: P2, r: P2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  return o1 * o2 < 0 && o3 * o4 < 0
}
/** first pair (i, j), j > i + 1, of crossing segments, or null */
function firstCross(P: P2[]): [number, number] | null {
  for (let i = 0; i + 1 < P.length; i++) for (let j = i + 2; j + 1 < P.length; j++) if (segCross(P[i], P[i + 1], P[j], P[j + 1])) return [i, j]
  return null
}

/** flat [x,z,...] → flat points following the road rules (see above). End points are kept. */
export function sanitizeRoadFinal(flat: number[], width = 6): number[] {
  let P = toPts(flat)
  if (P.length < 2) return flat.slice()
  // small margins: the points are rounded to 1 cm afterwards
  const minSeg = roadMinSeg(width) + 0.05, Rmin = roadMinRadius(width) * 1.02, maxTurn = ((ROAD_MAX_TURN_DEG - 0.5) * Math.PI) / 180
  // 1. spacing (end point replaces a too close interior one)
  let out: P2[] = [P[0]]
  for (let i = 1; i < P.length; i++) {
    const last = i === P.length - 1
    if (d2(P[i], out[out.length - 1]) >= minSeg) out.push(P[i])
    else if (last) { if (out.length > 1) out[out.length - 1] = P[i]; else if (d2(P[i], out[0]) > 0.01) out.push(P[i]) }
  }
  // 2. self-intersections: cut the loop
  for (let g = 0, x = firstCross(out); x && g < 1000; g++, x = firstCross(out)) out.splice(x[0] + 1, x[1] - x[0])
  // 3. corners sharper than 60 deg → arc of radius R (tangent points inside each leg's half), when it fits
  const R = Rmin / 0.85
  const arced: P2[] = [out[0]]
  for (let i = 1; i < out.length - 1; i++) {
    const a = out[i - 1], b = out[i], c = out[i + 1], { turn, la, lb } = corner(a, b, c)
    const t = R * Math.tan(turn / 2)
    const availA = i - 1 === 0 ? la - minSeg : la / 2, availB = i + 1 === out.length - 1 ? lb - minSeg : lb / 2
    if (turn <= maxTurn || turn >= Math.PI * 0.95 || t > availA || t > availB) { arced.push(b); continue }
    const ua: P2 = [(b[0] - a[0]) / la, (b[1] - a[1]) / la], ub: P2 = [(c[0] - b[0]) / lb, (c[1] - b[1]) / lb]
    const A: P2 = [b[0] - ua[0] * t, b[1] - ua[1] * t]
    const side = Math.sign(ua[0] * ub[1] - ua[1] * ub[0]) // +1 left turn
    const nA: P2 = [-ua[1] * side, ua[0] * side], C: P2 = [A[0] + nA[0] * R, A[1] + nA[1] * R]
    const a0 = Math.atan2(A[1] - C[1], A[0] - C[0]), n = Math.ceil(turn / ((50 * Math.PI) / 180))
    for (let k = 0; k <= n; k++) { const ang = a0 + side * (turn * k) / n; arced.push([C[0] + R * Math.cos(ang), C[1] + R * Math.sin(ang)]) }
  }
  arced.push(out[out.length - 1])
  out = arced
  // 4. safety net: drop the worst vertex (short leg, turn > 60, radius too small) until clean
  for (let guard = 0; guard < 10000 && out.length > 2; guard++) {
    let worst = -1, worstScore = 0
    for (let i = 1; i < out.length - 1; i++) {
      const { turn, la, lb } = corner(out[i - 1], out[i], out[i + 1])
      let s = 0
      if (Math.min(la, lb) < minSeg - 1e-6) s = 100 + minSeg / Math.max(1e-3, Math.min(la, lb))
      else if (turn > maxTurn + 1e-6) s = 10 + turn
      else if (turn > 1e-3 && Math.min(la, lb) < needLen(turn, Rmin) - 1e-6) s = needLen(turn, Rmin) / Math.min(la, lb)
      if (s > worstScore) { worstScore = s; worst = i }
    }
    if (worst < 0) break
    out.splice(worst, 1)
  }
  for (let g = 0, x = firstCross(out); x && g < 1000; g++, x = firstCross(out)) out.splice(x[0] + 1, x[1] - x[0])
  return out.flatMap((q) => q)
}

/** adds points every <= 5 m on the straight part of each leg (outside both corners' tangent length) */
export function densifyStraight(flat: number[], width = 6, spacing = ROAD_LIFT_SPACING): number[] {
  const P = toPts(flat), Rmin = roadMinRadius(width) * 1.02, minSeg = roadMinSeg(width) + 0.05 // margin: points are rounded to 1 cm
  if (P.length < 2) return flat.slice()
  const need = P.map((_, i) => (i === 0 || i === P.length - 1 ? 0 : needLen(corner(P[i - 1], P[i], P[i + 1]).turn, Rmin)))
  const out: P2[] = [P[0]]
  for (let i = 0; i + 1 < P.length; i++) {
    const a = P[i], b = P[i + 1], L = d2(a, b)
    // gentle corners at both ends: equal legs. Keeping minSeg clear of each corner here gave 3 / 5 / 3 m legs all
    // along a smooth curve
    const m = Math.ceil(L / spacing)
    if (m > 1 && L / m >= Math.max(need[i], need[i + 1], minSeg)) {
      for (let k = 1; k < m; k++) out.push([a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m])
      out.push(b)
      continue
    }
    const s0 = Math.max(need[i], minSeg), s1 = L - Math.max(need[i + 1], minSeg)
    if (s1 - s0 > Math.max(spacing, minSeg)) {
      let n = Math.ceil((s1 - s0) / spacing)
      if ((s1 - s0) / n < minSeg) n = Math.floor((s1 - s0) / minSeg)
      for (let k = 0; k <= n; k++) { const s = s0 + ((s1 - s0) * k) / n; out.push([a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L]) }
    }
    out.push(b)
  }
  return out.flatMap((q) => q)
}

/** lift at each new point: interpolated along the original polyline (nearest projection) */
function interpLift(orig: P2[], lift: number[], pts: P2[]): number[] {
  return pts.map((p) => {
    let best = Infinity, v = lift[0] ?? ROAD_MESH_LIFT
    for (let i = 0; i + 1 < orig.length; i++) {
      const a = orig[i], b = orig[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz
      const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0
      const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1])
      if (d < best) { best = d; v = (lift[i] ?? ROAD_MESH_LIFT) * (1 - t) + (lift[i + 1] ?? ROAD_MESH_LIFT) * t }
    }
    return Math.round(v * 1000) / 1000
  })
}

/** the single last pass for a road-generator shape: sanitize, densify the straights, lift. Others untouched. */
export function finalizeRoadShape(sh: ProjectShape): ProjectShape {
  if (!isRoadGenerator(sh.generator) || sh.points.length < 4) return sh
  const w = roadWidthOf(sh), orig = toPts(sh.points)
  const lift0 = sh.lift?.length === orig.length ? sh.lift : orig.map(() => ROAD_MESH_LIFT)
  const pts = toPts(densifyStraight(sanitizeRoadFinal(sh.points, w), w)).map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100] as P2)
  return { ...sh, kind: 'spline', points: pts.flatMap((q) => q), lift: interpLift(orig, lift0, pts) }
}

export interface RoadIssue { kind: 'sharp-angle' | 'short-segment' | 'tight-radius' | 'self-cross' | 'acute-junction'; at: [number, number]; value: number }
/** pure check of a road shape against the rules above (for the 2D validator). `others`: roads for the junction test */
export function roadGeometryIssues(sh: ProjectShape, others: ProjectShape[] = []): RoadIssue[] {
  const w = roadWidthOf(sh), P = toPts(sh.points), issues: RoadIssue[] = []
  const minSeg = roadMinSeg(w), Rmin = roadMinRadius(w), maxTurn = (ROAD_MAX_TURN_DEG * Math.PI) / 180
  for (let i = 0; i + 1 < P.length; i++) { const L = d2(P[i], P[i + 1]); if (L < minSeg - 1e-6) issues.push({ kind: 'short-segment', at: P[i], value: L }) }
  for (let i = 1; i + 1 < P.length; i++) {
    const { turn, la, lb } = corner(P[i - 1], P[i], P[i + 1])
    if (turn > maxTurn + 1e-6) issues.push({ kind: 'sharp-angle', at: P[i], value: (turn * 180) / Math.PI })
    else if (turn > 1e-3 && Math.min(la, lb) < needLen(turn, Rmin) - 1e-6) issues.push({ kind: 'tight-radius', at: P[i], value: Math.min(la, lb) / (2 * Math.tan(turn / 2)) })
  }
  for (let i = 0; i + 1 < P.length; i++) for (let j = i + 2; j + 1 < P.length; j++) if (segCross(P[i], P[i + 1], P[j], P[j + 1])) issues.push({ kind: 'self-cross', at: P[i + 1], value: j })
  // junctions: an end of this road on another road, at less than 30 deg to it
  if (P.length >= 2) for (const [e, nb] of [[P[0], P[1]], [P[P.length - 1], P[P.length - 2]]] as [P2, P2][]) {
    const dir: P2 = [nb[0] - e[0], nb[1] - e[1]]
    for (const o of others) {
      if (o === sh || !isRoadGenerator(o.generator)) continue
      const Q = toPts(o.points)
      if (!Q.length || d2(e, Q[0]) < 1.5 || d2(e, Q[Q.length - 1]) < 1.5) continue // end to end: a continuation, not a junction
      for (let i = 0; i + 1 < Q.length; i++) {
        const a = Q[i], b = Q[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz
        if (!L2) continue
        const t = Math.max(0, Math.min(1, ((e[0] - a[0]) * dx + (e[1] - a[1]) * dz) / L2))
        if (Math.hypot(a[0] + dx * t - e[0], a[1] + dz * t - e[1]) > 1.5) continue
        const cos = Math.abs(dir[0] * dx + dir[1] * dz) / (Math.hypot(dir[0], dir[1]) * Math.sqrt(L2))
        const ang = (Math.acos(Math.min(1, cos)) * 180) / Math.PI
        if (ang < 30) issues.push({ kind: 'acute-junction', at: e, value: ang })
        break
      }
    }
  }
  return issues
}

/** splits a road where the ground between two consecutive points is steeper than maxGrade (cliff, dune face,
 *  quay edge: real data crossing it gives the road generator "invalid segments"). Pieces under 2 points are dropped. */
export function splitRoadAtCliffs(sh: ProjectShape, heightAt: (x: number, z: number) => number, maxGrade = 0.5): ProjectShape[] {
  if (!isRoadGenerator(sh.generator)) return [sh]
  const P = toPts(sh.points), L = sh.lift, parts: number[][] = [[0]]
  for (let i = 0; i + 1 < P.length; i++) {
    const h = d2(P[i], P[i + 1]), dy = Math.abs(heightAt(P[i + 1][0], P[i + 1][1]) - heightAt(P[i][0], P[i][1]))
    if (h > 1e-3 && dy / h > maxGrade) parts.push([i + 1])
    else parts[parts.length - 1].push(i + 1)
  }
  if (parts.length === 1) return [sh]
  return parts.filter((ix) => ix.length >= 2).map((ix, k) => ({
    ...sh, id: `${sh.id}_c${k + 1}`, points: ix.flatMap((i) => P[i]), lift: L?.length === P.length ? ix.map((i) => L[i]) : sh.lift,
  }))
}
