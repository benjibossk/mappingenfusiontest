// 1944 relief corrections on a real-place terrain grid (option "1944" of the real-place window).
// Real data only, no erosion: small, local edits driven by OpenStreetMap lines and the DEM itself.
//  - modern embankments (rail / road fills, post-war dikes) that stand sharply above both sides are cut down 1-2 m
//  - causeways across the flooded marshes behind Utah stay 0.5-1 m above the marsh level
//  - the foreshore is reshaped to about 1:150 from the waterline to the dune foot, so LCVP / LCM3 beach
//  - a low seawall (about 1.7 m) runs along the dune foot behind the sand
import type { WorldExport } from '../bridge'
import type { OsmResult } from './osm'

export interface Relief1944Options {
  causewayLift: number // m above the marsh level (0.5-1)
  embankmentMin: number // m: a fill higher than this above both sides is modern and lowered
  embankmentCut: number // m: the most it is lowered (1-2)
  foreshoreSlope: number // rise per metre (1:100 = 0.01)
  foreshoreMax: number // m: widest foreshore from the waterline
  seawall: number // m: seawall height above the dune foot, 0 = none
}
export const RELIEF1944_DEFAULTS: Relief1944Options = {
  causewayLift: 0.8, embankmentMin: 1.5, embankmentCut: 1.8, foreshoreSlope: 1 / 150, foreshoreMax: 500, seawall: 1.7,
}

export interface Relief1944Stats { embankmentCells: number; causewayCells: number; foreshoreCells: number; seawallCells: number }

/** fills a closed ring (flat x,z list, local metres) on the grid: mask[k] = id */
function rasterRing(w: WorldExport, ring: number[], mask: Int32Array, id: number) {
  const { cols, rows, step } = w, n = ring.length / 2
  if (n < 3) return
  let z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < n; i++) { z0 = Math.min(z0, ring[i * 2 + 1]); z1 = Math.max(z1, ring[i * 2 + 1]) }
  const r0 = Math.max(0, Math.ceil(z0 / step)), r1 = Math.min(rows - 1, Math.floor(z1 / step))
  const xs: number[] = []
  for (let r = r0; r <= r1; r++) {
    const z = r * step
    xs.length = 0
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = ring[i * 2], zi = ring[i * 2 + 1], xj = ring[j * 2], zj = ring[j * 2 + 1]
      if ((zi > z) !== (zj > z)) xs.push(xi + ((z - zi) / (zj - zi)) * (xj - xi))
    }
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil(xs[k] / step)), c1 = Math.min(cols - 1, Math.floor(xs[k + 1] / step))
      for (let c = c0; c <= c1; c++) mask[r * cols + c] = id
    }
  }
}

/** calls f(k, d, t) for grid cells within `half` m of the polyline, d = distance, t = along-line unit direction */
function alongLine(w: WorldExport, pts: number[], half: number, f: (k: number, d: number, dx: number, dz: number, px: number, pz: number) => void) {
  const { cols, rows, step } = w
  const seen = new Map<number, number>()
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-6) continue
    const ux = (bx - ax) / L, uz = (bz - az) / L
    const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - half) / step)), c1 = Math.min(cols - 1, Math.ceil((Math.max(ax, bx) + half) / step))
    const r0 = Math.max(0, Math.floor((Math.min(az, bz) - half) / step)), r1 = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + half) / step))
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const x = c * step, z = r * step
      const t = Math.max(0, Math.min(L, (x - ax) * ux + (z - az) * uz))
      const px = ax + ux * t, pz = az + uz * t, d = Math.hypot(x - px, z - pz)
      if (d > half) continue
      const k = r * cols + c, old = seen.get(k)
      if (old !== undefined && old <= d) continue
      seen.set(k, d)
      f(k, d, ux, uz, px, pz)
    }
  }
}

function heightAt(w: WorldExport, h: ArrayLike<number>, x: number, z: number) {
  const c = Math.max(0, Math.min(w.cols - 1, Math.round(x / w.step))), r = Math.max(0, Math.min(w.rows - 1, Math.round(z / w.step)))
  return h[r * w.cols + c]
}

/** distance (m) from every land cell to the nearest sea cell (height <= 0 and connected to the map edge is not
 *  checked: any cell at or below 0 counts as sea), chamfer 3-4 */
function landToSea(w: WorldExport, h: number[]): Float32Array {
  const { cols, rows, step } = w, n = cols * rows, d = new Float32Array(n)
  for (let k = 0; k < n; k++) d[k] = h[k] <= 0 ? 0 : 1e9
  const a = step, b = step * Math.SQRT2
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = r * cols + c
    if (!d[k]) continue
    let v = d[k]
    if (c > 0) v = Math.min(v, d[k - 1] + a)
    if (r > 0) { v = Math.min(v, d[k - cols] + a); if (c > 0) v = Math.min(v, d[k - cols - 1] + b); if (c < cols - 1) v = Math.min(v, d[k - cols + 1] + b) }
    d[k] = v
  }
  for (let r = rows - 1; r >= 0; r--) for (let c = cols - 1; c >= 0; c--) {
    const k = r * cols + c
    if (!d[k]) continue
    let v = d[k]
    if (c < cols - 1) v = Math.min(v, d[k + 1] + a)
    if (r < rows - 1) { v = Math.min(v, d[k + cols] + a); if (c < cols - 1) v = Math.min(v, d[k + cols + 1] + b); if (c > 0) v = Math.min(v, d[k + cols - 1] + b) }
    d[k] = v
  }
  return d
}

/** a cutting or fill dug after the war: the ground inside the outline is rebuilt from its rim, as a smooth sheet */
export function smoothEarthworks(w: WorldExport, rings: number[][]): number {
  const { cols, rows, heights: h } = w, mask = new Int32Array(rings.length ? cols * rows : 0)
  rings.forEach((r, i) => rasterRing(w, r, mask, i + 1))
  const cells: number[][] = rings.map(() => [])
  for (let k = 0; k < mask.length; k++) if (mask[k]) cells[mask[k] - 1].push(k)
  let done = 0
  for (const own of cells) {
    // the map edge has no rim to read
    const list = own.filter((k) => k % cols > 0 && k % cols < cols - 1 && k >= cols && k < cols * (rows - 1))
    if (!list.length) continue
    const inside = new Set(list), rim: number[] = []
    for (const k of list) for (const q of [k - 1, k + 1, k - cols, k + cols]) if (!inside.has(q)) rim.push(h[q])
    const mean = rim.reduce((s, v) => s + v, 0) / rim.length
    for (const k of list) h[k] = mean
    for (let i = 0; i < 4000; i++) {
      let move = 0
      for (const k of list) { const v = (h[k - 1] + h[k + 1] + h[k - cols] + h[k + cols]) / 4, d = (v - h[k]) * 1.8; h[k] += d; move = Math.max(move, Math.abs(d)) }
      if (move < 0.001) break
    }
    done += list.length
  }
  return done
}

/** applies the 1944 corrections to world.heights in place (heights in metres above sea, already exaggerated by
 *  `exag`: the offsets are scaled the same way) */
export function relief1944(world: WorldExport, osm: OsmResult, exag = 1, o: Relief1944Options = RELIEF1944_DEFAULTS): Relief1944Stats {
  if (osm.earthworks?.length) smoothEarthworks(world, osm.earthworks)
  const { cols, rows } = world, n = cols * rows, h = world.heights
  const src = Float32Array.from(h) // profiles are read on the untouched DEM
  const stats: Relief1944Stats = { embankmentCells: 0, causewayCells: 0, foreshoreCells: 0, seawallCells: 0 }

  // wetlands: id per marsh, flood level = 25th percentile of its cells (the open water, not the banks)
  const marsh = new Int32Array(n).fill(-1)
  osm.wetlands.forEach((ring, i) => rasterRing(world, ring, marsh, i))
  const levels: number[] = []
  {
    const per: number[][] = osm.wetlands.map(() => [])
    for (let k = 0; k < n; k++) if (marsh[k] >= 0) per[marsh[k]].push(src[k])
    per.forEach((v, i) => { v.sort((a, b) => a - b); levels[i] = v.length ? v[Math.floor(v.length / 4)] : NaN })
  }

  // 1. modern embankments: centre clearly above both sides of the line -> cut down (not in the marshes: there the
  //    raised roads are the 1944 causeways)
  for (const road of osm.roads) {
    if (road.bridge) continue
    const half = (road.width ?? 6) / 2, side = half + 12, band = half + 8
    const cut = new Map<number, number>()
    alongLine(world, road.pts, band, (k, d, ux, uz, px, pz) => {
      if (marsh[k] >= 0) return
      const c0 = heightAt(world, src, px, pz)
      const l = heightAt(world, src, px - uz * side, pz + ux * side), r = heightAt(world, src, px + uz * side, pz - ux * side)
      const rise = c0 - Math.max(l, r)
      if (rise < o.embankmentMin * exag) return
      const fall = d <= half + 2 ? 1 : 1 - (d - half - 2) / (band - half - 2)
      cut.set(k, Math.min(o.embankmentCut * exag, rise - 0.3 * exag) * fall)
    })
    for (const [k, v] of cut) if (v > 0) { h[k] -= v; stats.embankmentCells++ }
  }

  // 2. causeways: roads across a marsh stay above the flood level
  for (const road of osm.roads) {
    if (road.bridge || road.rail) continue
    const half = (road.width ?? 5) / 2 + 1
    alongLine(world, road.pts, half + 3, (k, d) => {
      const m = marsh[k]
      if (m < 0 || Number.isNaN(levels[m])) return
      const top = levels[m] + o.causewayLift * exag
      const want = d <= half ? top : top - ((d - half) / 3) * o.causewayLift * exag // 1:3-ish shoulders
      if (h[k] < want) { h[k] = want; stats.causewayCells++ }
    })
  }

  // 3. foreshore ~1:100 from the waterline to the dune foot, on the sand (OSM beaches) or, without beaches,
  //    on the low ground next to the sea
  const dist = landToSea(world, Array.from(src))
  const sand = new Int32Array(n).fill(-1)
  osm.beaches.forEach((b, i) => { if (!b.dune) rasterRing(world, b.pts, sand, i) })
  const anySand = osm.beaches.some((b) => !b.dune)
  const fore = new Uint8Array(n)
  for (let k = 0; k < n; k++) {
    const d = dist[k]
    if (d <= 0 || d > o.foreshoreMax) continue
    const p = d * o.foreshoreSlope * exag
    // trim only: bumps above the 1:100 line come down by at most 0.5 m, nothing is dug (LiDAR sand already sits
    // near the line; a full reshape cut a 2 m trench in front of the dunes on the real Utah data)
    if (anySand ? sand[k] >= 0 : Math.abs(src[k] - p) < 2 * exag && d < 200) { h[k] = Math.min(src[k], Math.max(p, src[k] - 0.5 * exag)); fore[k] = 1; stats.foreshoreCells++ }
  }
  // sea cells off the shore: same 1:100 slope out 400 m (about 4 m deep), only ever raised
  {
    const sea = new Uint8Array(n)
    for (let k = 0; k < n; k++) sea[k] = src[k] <= 0 ? 1 : 0
    // distance from sea cells to the foreshore
    const off = landToSea(world, Array.from(sea, (s, k) => (s ? 1 : fore[k] ? 0 : 1)))
    for (let k = 0; k < n; k++) if (sea[k] && off[k] < 400) h[k] = Math.max(h[k], -(0.05 + off[k] * o.foreshoreSlope) * exag) // to -4 m: low tide approach
  }

  // 4. seawall along the landward edge of the foreshore (dune foot), only where the sea lies east / north-east
  //    (bearing 30-135 deg, the Utah stretch) and on sand when OSM has beaches
  if (o.seawall > 0) {
    for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
      const k = r * cols + c
      if (!fore[k]) continue
      const nb = [k - 1, k + 1, k - cols, k + cols]
      // landward edge: a neighbour that is land, not foreshore, and further from the sea
      if (!nb.some((j) => !fore[j] && src[j] > 0 && dist[j] > dist[k])) continue
      // Utah only: open-sea sand beach facing east / north-east (the sea lies east of the cell)
      if (anySand && sand[k] < 0) continue
      const c2 = Math.min(cols - 1, c + 3), c1 = Math.max(0, c - 3), r2 = Math.min(rows - 1, r + 3), r1 = Math.max(0, r - 3)
      const gx = dist[r * cols + c1] - dist[r * cols + c2], gz = dist[r1 * cols + c] - dist[r2 * cols + c] // seaward vector
      if (!(gx > 0 && gx >= -gz * 0.4 && Math.atan2(gx, gz) > Math.PI / 6 && Math.atan2(gx, gz) < Math.PI * 0.75)) continue
      h[k] = Math.max(h[k], src[k] + o.seawall * exag)
      stats.seawallCells++
    }
  }
  return stats
}
