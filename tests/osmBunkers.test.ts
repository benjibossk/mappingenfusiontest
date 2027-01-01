import test from 'node:test'
import assert from 'node:assert/strict'
import { osmToMap } from '../src/modules/osm'

const opts = { mainRoads: true, minorRoads: true, tracks: true, paths: true, water: true, forests: true, fields: true, places: true, buildings: true, minForest: 0 }
const way = (id: number, x: number, tags: Record<string, string>) => ({ type: 'way', id, tags, geometry: [[x, 100], [x + 10, 100], [x + 10, 115], [x, 115], [x, 100]].map(([lon, lat]) => ({ lon, lat })) })

test('a bunker footprint is kept apart from the houses', () => {
  const r = osmToMap({ elements: [way(1, 100, { building: 'bunker' }), way(2, 200, { building: 'yes', military: 'bunker' }), way(3, 300, { building: 'house' })] }, (lon, lat) => [lon, lat], 1000, opts)
  assert.equal(r.bunkers?.length, 2)
  assert.equal(r.buildings.length, 1)
})
