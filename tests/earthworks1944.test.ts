import test from 'node:test'
import assert from 'node:assert/strict'
import { smoothEarthworks } from '../src/modules/relief1944'
import { osmToMap } from '../src/modules/osm'
import type { WorldExport } from '../src/bridge'

const ring = [20, 20, 60, 20, 60, 60, 20, 60]
const opts = { mainRoads: true, minorRoads: true, tracks: true, paths: true, water: true, forests: true, fields: true, places: true, buildings: true, minForest: 0 }

test('a cutting inside the outline is filled along the slope around it, the rest stays', () => {
  const cols = 50, rows = 50, step = 2, slope = (c: number, r: number) => 5 + c * 0.1 + r * 0.05
  const heights = Array.from({ length: cols * rows }, (_, k) => slope(k % cols, Math.floor(k / cols)))
  for (let r = 15; r < 25; r++) for (let c = 15; c < 25; c++) heights[r * cols + c] = 1
  const w = { minX: 0, minZ: 0, step, cols, rows, heights } as unknown as WorldExport
  assert.ok(smoothEarthworks(w, [ring]) > 300)
  for (let k = 0; k < cols * rows; k++) assert.ok(Math.abs(w.heights[k] - slope(k % cols, Math.floor(k / cols))) < 0.05)
})

test('the outline is read from the map data only for 1944', () => {
  const geometry = [[20, 20], [60, 20], [60, 60], [20, 60], [20, 20]].map(([lon, lat]) => ({ lon, lat }))
  const data = { elements: [{ type: 'way', id: 1, tags: { earthworks: 'modern' }, geometry }] }, at = (lon: number, lat: number): [number, number] => [lon - 50, lat - 50]
  assert.equal(osmToMap(data, at, 100, { ...opts, era1944: true }).earthworks?.length, 1)
  assert.equal(osmToMap(data, at, 100, opts).earthworks, undefined)
})
