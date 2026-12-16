// Island coast for maps made from a picture: the land is shrunk into an island with the SAME coast the random
// island generator draws (island.ts generateIsland: sea margin over the outer 20 % of the map, rounded-square
// distance to the edge + low-frequency noise, land fading with pow(land, 1.3) to a ~1 m beach, sea shelf
// land * seaDepth * 6 down to the sea floor). The 6 % ramp of Sculpt.compose left picture 120 a raised block with a
// sheer wall, and a first 150-300 m smoothstep band (round 19) still read as a straight uniform ramp.
// Content (roads, objects) is cut where that coast put the ground under the sea; areas are kept inside coastRect().

import { noise2 } from './island'
import type { Project, ProjectShape } from '../project'

/** land share of the generator's default island (worldParams landRatio): the coast sits where margin = ISLAND_LAND */
export const ISLAND_LAND = 0.6
/** generator constants (island.ts): rounded corner radius, margin width, noise amplitude (map fractions) */
export const MARGIN_CORNER = 0.3, MARGIN_WIDTH = 0.2, MARGIN_NOISE = 0.3
/** ground under this (m) inside the margin is sea: content there is cut */
export const SEA_CUT = 0.5

/** generator noise for a map seed (same call as generateIsland) */
/** multi-scale coast noise (args in 600 m units): bays and headlands of a few hundred m, coves of ~80 m, so the coast
 *  is not a square ring (round 20, picture 120) */
export function coastNoise(seed: number) {
  const a = noise2(seed), b = noise2(seed + 101), c = noise2(seed + 202)
  return (u: number, v: number) => 0.55 * a(u, v) + 0.3 * b(u * 2.7 + 3.1, v * 2.7 - 1.7) + 0.15 * c(u * 7.5 - 5.3, v * 7.5 + 2.9)
}

/** sea margin of island.ts at grid cell (c, r): 0 inland, up to 1.2 at the map edge */
export function islandMargin(c: number, r: number, cols: number, rows: number, k: number): number {
  const ex = Math.min(c, cols - 1 - c) / (cols - 1), ez = Math.min(r, rows - 1 - r) / (rows - 1)
  const edge = MARGIN_CORNER - Math.hypot(Math.max(0, MARGIN_CORNER - ex), Math.max(0, MARGIN_CORNER - ez)) + (k - 0.5) * MARGIN_NOISE
  return Math.max(0, (MARGIN_WIDTH - edge) / MARGIN_WIDTH) * 1.2
}

/** one height through the generator's coast: land scaled by pow(land / L, 1.3) toward a 1 m beach, sea shelf below */
export function coastHeight(h: number, margin: number, seaDepth: number): number {
  if (margin <= 0) return h
  const land = ISLAND_LAND - margin
  if (land > 0) {
    const f = Math.pow(Math.min(1, land / ISLAND_LAND), 1.3)
    return h > 1 ? 1 + (h - 1) * f : h
  }
  // a shallow shelf first (sand under the waves), then the drop: the straight land * seaDepth * 6 put a 2-3 m step at
  // the waterline, steep enough to be painted rock all round picture 120 (round 21: no beach anywhere)
  return Math.min(h, -seaDepth * Math.pow(Math.min(1, -land / 0.2), 1.8))
}

/** applies the island coast to a square grid of heights (in place) */
export function applyIslandCoast(heights: { [i: number]: number }, cols: number, rows: number, step: number, seed: number, seaDepth: number) {
  const n = coastNoise(seed)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const m = islandMargin(c, r, cols, rows, n((c * step) / 600, (r * step) / 600))
    if (m > 0) heights[r * cols + c] = coastHeight(heights[r * cols + c], m, seaDepth)
  }
  return heights
}

/** areas (forests, zones) stay inside this rectangle: the coast at its nominal place (margin = ISLAND_LAND, no noise) */
export function coastRect(minX: number, minZ: number, size: number): [number, number, number, number] {
  const m = MARGIN_WIDTH * (1 - ISLAND_LAND / 1.2) * size
  return [minX + m, minZ + m, minX + size - m, minZ + size - m]
}

type Rect = [number, number, number, number]
const inside = (R: Rect, x: number, z: number) => x >= R[0] && x <= R[2] && z >= R[1] && z <= R[3]

/** open polyline cut to the rectangle: one run per stretch inside (Liang-Barsky per segment), runs < minLen dropped */
export function clipLineToRect(pts: number[], R: Rect, minLen = 30): number[][] {
  const runs: number[][] = []
  let cur: number[] = []
  const push = (x: number, z: number) => { const n = cur.length; if (n < 2 || Math.hypot(cur[n - 2] - x, cur[n - 1] - z) > 1e-6) cur.push(x, z) }
  const end = () => { if (cur.length >= 4) runs.push(cur); cur = [] }
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const x0 = pts[i], z0 = pts[i + 1], dx = pts[i + 2] - x0, dz = pts[i + 3] - z0
    let t0 = 0, t1 = 1, ok = true
    for (const [p, q] of [[-dx, x0 - R[0]], [dx, R[2] - x0], [-dz, z0 - R[1]], [dz, R[3] - z0]]) {
      if (p === 0) { if (q < 0) ok = false; continue }
      const t = q / p
      if (p < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t)
    }
    if (!ok || t0 > t1) { end(); continue }
    if (t0 > 0) end()
    push(x0 + dx * t0, z0 + dz * t0); push(x0 + dx * t1, z0 + dz * t1)
    if (t1 < 1) end()
  }
  end()
  const len = (p: number[]) => { let L = 0; for (let i = 0; i + 3 < p.length; i += 2) L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return L }
  return runs.filter((p) => len(p) >= minLen)
}

/** closed ring clipped to the rectangle (Sutherland-Hodgman; a convex clip keeps one ring) */
export function clipRingToRect(pts: number[], R: Rect): number[] {
  let poly: number[][] = []
  for (let i = 0; i + 1 < pts.length; i += 2) poly.push([pts[i], pts[i + 1]])
  const edges: [(p: number[]) => boolean, (a: number[], b: number[]) => number[]][] = [
    [(p) => p[0] >= R[0], (a, b) => { const t = (R[0] - a[0]) / (b[0] - a[0]); return [R[0], a[1] + t * (b[1] - a[1])] }],
    [(p) => p[0] <= R[2], (a, b) => { const t = (R[2] - a[0]) / (b[0] - a[0]); return [R[2], a[1] + t * (b[1] - a[1])] }],
    [(p) => p[1] >= R[1], (a, b) => { const t = (R[1] - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), R[1]] }],
    [(p) => p[1] <= R[3], (a, b) => { const t = (R[3] - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), R[3]] }],
  ]
  for (const [ins, cut] of edges) {
    const out: number[][] = []
    for (let i = 0; i < poly.length; i++) {
      const a = poly[(i + poly.length - 1) % poly.length], b = poly[i]
      if (ins(b)) { if (!ins(a)) out.push(cut(a, b)); out.push(b) } else if (ins(a)) out.push(cut(a, b))
    }
    poly = out
    if (!poly.length) return []
  }
  return poly.flat()
}

const isWater = (s: ProjectShape) => s.id.startsWith('WATER_') || /WEGenerators\/Water\//i.test(s.generator)

/** open line cut where `sea(x, z)` (sampled every `stepM` m): one run per stretch on land, runs < minLen dropped */
export function cutLineAtSea(pts: number[], sea: (x: number, z: number) => boolean, stepM = 4, minLen = 30): number[][] {
  const runs: number[][] = []
  let cur: number[] = []
  let lx: number | null = null, lz: number | null = null // last land sample since the last kept point
  const end = () => { if (cur.length >= 4) runs.push(cur); cur = [] }
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = pts[i], z = pts[i + 1]
    if (i > 0) {
      const px = pts[i - 2], pz = pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(x - px, z - pz) / stepM))
      for (let k = 1; k < n; k++) {
        const qx = px + ((x - px) * k) / n, qz = pz + ((z - pz) * k) / n
        if (sea(qx, qz)) { if (lx !== null && (cur[cur.length - 2] !== lx || cur[cur.length - 1] !== lz)) cur.push(lx, lz!); end(); lx = lz = null } else { if (!cur.length) cur.push(qx, qz); lx = qx; lz = qz }
      }
    }
    if (sea(x, z)) { if (lx !== null && cur.length && (cur[cur.length - 2] !== lx || cur[cur.length - 1] !== lz)) cur.push(lx, lz!); end(); lx = lz = null } else { cur.push(x, z); lx = lz = null }
  }
  end()
  const len = (p: number[]) => { let L = 0; for (let i = 0; i + 3 < p.length; i += 2) L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return L }
  return runs.filter((p) => len(p) >= minLen)
}

/** the project kept on the island: lines cut where the coast put the ground under the sea (roads stop on the
 *  shore), objects there dropped, areas clipped to `R`; water shapes kept (rivers reach the sea) */
export function keepOnIsland(p: Project, sea: (x: number, z: number) => boolean, R: Rect): Project {
  const shapes: ProjectShape[] = []
  for (const s of p.shapes) {
    if (isWater(s)) { shapes.push(s); continue }
    let ok = true
    for (let i = 0; i + 1 < s.points.length; i += 2) if (sea(s.points[i], s.points[i + 1]) || (s.closed && !inside(R, s.points[i], s.points[i + 1]))) { ok = false; break }
    if (ok && !s.closed) for (const run of cutLineAtSea(s.points, sea, 4, 0)) if (run.length !== s.points.length) { ok = false; break }
    if (ok) { shapes.push(s); continue }
    if (s.lift || s.junctions || s.perPoint) {
      // per-point data (water lift, poles, junctions): keep the original points on land, no new point
      const runs: number[][] = [[]]
      for (let i = 0; i + 1 < s.points.length; i += 2) {
        if (!sea(s.points[i], s.points[i + 1]) && (!s.closed || inside(R, s.points[i], s.points[i + 1]))) runs[runs.length - 1].push(i / 2)
        else if (runs[runs.length - 1].length) runs.push([])
      }
      runs.filter((ix) => ix.length >= (s.closed ? 3 : 2)).forEach((ix, k, all) => shapes.push({
        ...s, id: all.length > 1 ? `${s.id}_C${k + 1}` : s.id, points: ix.flatMap((j) => [s.points[2 * j], s.points[2 * j + 1]]),
        lift: s.lift && ix.map((j) => s.lift![j]), junctions: s.junctions?.filter((j) => ix.includes(j)).map((j) => ix.indexOf(j)),
        powerSource: s.powerSource && ix[0] === 0,
      }))
      continue
    }
    if (s.closed) {
      const ring = clipRingToRect(s.points, R)
      if (ring.length >= 6) shapes.push({ ...s, points: ring })
    } else cutLineAtSea(s.points, sea).forEach((pts, k, all) => shapes.push({ ...s, id: all.length > 1 ? `${s.id}_C${k + 1}` : s.id, points: pts }))
  }
  return { ...p, shapes, entities: p.entities?.filter((e) => !sea(e.x, e.z)) }
}

/** river mouth: how far a river cut at the coast runs on into the sea (m) */
export const RIVER_MOUTH_M = 25

/** a river run cut out of `orig` at the coast: each end that was cut (not an end of the original line) runs on
 *  RIVER_MOUTH_M m in its direction, so the bed opens into the sea instead of stopping short of it */
export function riverMouths(run: number[], orig: number[], ext: number): number[] {
  const out = run.slice(), n = out.length
  const same = (x: number, z: number, i: number) => Math.hypot(x - orig[i], z - orig[i + 1]) < 1e-6
  if (n >= 4 && !same(out[0], out[1], 0)) { const dx = out[0] - out[2], dz = out[1] - out[3], L = Math.hypot(dx, dz) || 1; out.unshift(out[0] + (dx / L) * ext, out[1] + (dz / L) * ext) }
  const m = out.length
  if (m >= 4 && !same(out[m - 2], out[m - 1], orig.length - 2)) { const dx = out[m - 2] - out[m - 4], dz = out[m - 1] - out[m - 3], L = Math.hypot(dx, dz) || 1; out.push(out[m - 2] + (dx / L) * ext, out[m - 1] + (dz / L) * ext) }
  return out
}

/** a closed ring whose vertex average lies in the sea */
export function polyCentroidSea(pts: number[], sea: (x: number, z: number) => boolean): boolean {
  let x = 0, z = 0, n = 0
  for (let i = 0; i + 1 < pts.length; i += 2) { x += pts[i]; z += pts[i + 1]; n++ }
  return n > 0 && sea(x / n, z / n)
}

// --- natural map-edge ramp (random / real-place maps: every map but the picture ones) ---
// The legacy ramp forced the last 6 % of the map down to the sea floor at the same distance all round: a square
// uniform border. Same idea as the generator's island margin (and giorbev/Map-generator's radial island falloff
// modulated by noise), rewritten for a thin ramp: the ramp width varies along the coast (fbm over a domain-warped
// position: coves where it widens, headlands where it narrows), corners are rounded, and the profile exponent varies
// too (low = wide shallow beach, high = land kept high to a steep drop, a cliff). Seeded: same seed, same coast.

/** nominal / min / max ramp width (map fractions) */
export const EDGE_RAMP = 0.06, EDGE_RAMP_MIN = 0.025, EDGE_RAMP_MAX = 0.13
const EDGE_CORNER = 0.14
const stretch = (k: number) => Math.min(1, Math.max(0, (k - 0.5) * 2.4 + 0.5)) // fbm sits around 0.5: use the range

/** noise of the natural edge ramp for a seed: (x, z in 600 m units) -> width fraction + profile exponent */
export function edgeRampNoise(seed: number) {
  const n = coastNoise(seed * 17 + 3), wx = noise2(seed * 29 + 11, 3), wz = noise2(seed * 29 + 12, 3), s = noise2(seed * 43 + 5, 3)
  return (x: number, z: number) => {
    // domain warp (~250 m): the coves bend instead of lining up with the noise lattice
    const u = x + 0.9 * (wx(x * 0.7, z * 0.7) - 0.5), v = z + 0.9 * (wz(x * 0.7 + 4.1, z * 0.7 - 2.3) - 0.5)
    const k = stretch(n(u, v))
    const width = Math.min(EDGE_RAMP_MAX, Math.max(EDGE_RAMP_MIN, EDGE_RAMP * (0.4 + 1.3 * k)))
    // narrow ramp = steep coast: the exponent leans to the cliff there, to the beach where the ramp is wide
    const p = 0.55 + 1.6 * stretch(0.5 * s(u * 1.3, v * 1.3) + 0.5 * k)
    return { width, p }
  }
}

/** 0 at the map edge (sea floor) .. 1 inland (untouched); `p` the profile exponent already applied */
export function edgeRampT(c: number, r: number, cols: number, rows: number, step: number, nz: ReturnType<typeof edgeRampNoise>): number {
  const ex = Math.min(c, cols - 1 - c) / Math.max(1, cols - 1), ez = Math.min(r, rows - 1 - r) / Math.max(1, rows - 1)
  const e = EDGE_CORNER - Math.hypot(Math.max(0, EDGE_CORNER - ex), Math.max(0, EDGE_CORNER - ez)) // rounded corners
  if (e >= EDGE_RAMP_MAX) return 1
  const { width, p } = nz((c * step) / 600, (r * step) / 600)
  if (e >= width) return 1
  return Math.pow(Math.max(0, e / width), p)
}

/** the natural edge ramp on a square grid of heights (in place): floor at the edge, land eased down to it */
export function applyEdgeRamp(heights: { [i: number]: number }, cols: number, rows: number, step: number, seed: number, seaDepth: number) {
  const nz = edgeRampNoise(seed), floor = -seaDepth
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = edgeRampT(c, r, cols, rows, step, nz)
    if (t >= 1) continue
    const i = r * cols + c, h = heights[i]
    heights[i] = floor + (Math.min(h, -2) - floor) * t * t + (h - Math.min(h, -2)) * t * t * t
  }
  return heights
}

/** 0..1 share of the edge ramp at each cell (1 = on the ramp), for the surface paint (island.ts computeSurfaces) */
export function edgeRampShare(cols: number, rows: number, step: number, seed: number): Float32Array {
  const nz = edgeRampNoise(seed), out = new Float32Array(cols * rows)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ex = Math.min(c, cols - 1 - c) / Math.max(1, cols - 1), ez = Math.min(r, rows - 1 - r) / Math.max(1, rows - 1)
    if (Math.min(ex, ez) >= EDGE_RAMP_MAX * 1.1) continue
    const t = edgeRampT(c, r, cols, rows, step, nz)
    out[r * cols + c] = t >= 1 ? 0 : Math.min(1, (1 - t) / 0.15)
  }
  return out
}

/** sea test of the edge ramp for content (roads, houses, prefabs): ground under SEA_CUT on the ramp, plus a
 *  `marginM` shore band so nothing stands on the wet beach. Pure grid lookup, precomputed. */
export function edgeSeaMask(heights: ArrayLike<number>, cols: number, rows: number, step: number, seed: number, marginM = 30): Uint8Array {
  const nz = edgeRampNoise(seed), wet = new Uint8Array(cols * rows)
  const band = Math.ceil((EDGE_RAMP_MAX * (cols - 1) * step + marginM) / step)
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (Math.min(c, r, cols - 1 - c, rows - 1 - r) > band) continue
    const i = r * cols + c
    if (heights[i] < SEA_CUT && (edgeRampT(c, r, cols, rows, step, nz) < 1 || Math.min(c, r, cols - 1 - c, rows - 1 - r) <= 1)) wet[i] = 1
  }
  // dilate by the margin (chessboard passes, cheap)
  const k = Math.max(0, Math.round(marginM / step))
  let cur = wet
  for (let s = 0; s < k; s++) {
    const nx = cur.slice()
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c
      if (cur[i] || Math.min(c, r, cols - 1 - c, rows - 1 - r) > band) continue
      if ((c > 0 && cur[i - 1]) || (c < cols - 1 && cur[i + 1]) || (r > 0 && cur[i - cols]) || (r < rows - 1 && cur[i + cols])) nx[i] = 1
    }
    cur = nx
  }
  return cur
}
