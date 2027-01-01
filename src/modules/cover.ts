// Land cover on the terrain grid: forest and field areas (OpenStreetMap, realWorld.ts) rasterised to one
// code per grid vertex, used by computeSurfaces to paint forest floor and crop field instead of grass.
//   0 nothing, 1 broadleaved forest, 2 needleleaved forest, 3 mixed forest, 4 field,
//   5 shrubs / heath, 6 built-up, 7 bare ground (5-7 come from ESA WorldCover only), 8 ploughed field
//   (generated plots, fieldlayout.ts), 9 sand beach, 10 dunes (OSM), 11 pasture,
//   12 orchard (bocage.ts: RPG parcels / OSM meadow, orchard), 13 marsh (OSM natural=wetland),
//   14 ripe cereal, 15 tilled, 16 green cereal (bocage.ts: RPG crop parcels)

import type { Grid } from './island'

export interface CoverArea { kind: 'forest' | 'field' | 'beach' | 'dune'; leaf?: 'broad' | 'needle' | 'mixed'; pts: number[]; code?: number }

const CODE = { broad: 1, needle: 2, mixed: 3 } as const

export function rasterCover(grid: Grid, areas: CoverArea[], base?: Uint8Array): Uint8Array | undefined {
  if (!areas.length && !base) return undefined
  const { cols, rows, step, minX, minZ } = grid
  // the land-cover grid (WorldCover) first, the drawn areas over it
  const out = base && base.length === cols * rows ? base.slice() : new Uint8Array(cols * rows)
  // fields first: a forest drawn over a meadow wins
  // marshes (code 13) after the fields: a crop parcel never paints over a mapped wetland
  const order = [...areas.filter((a) => a.kind === 'field' && a.code !== 13), ...areas.filter((a) => a.kind === 'field' && a.code === 13), ...areas.filter((a) => a.kind === 'beach' || a.kind === 'dune'), ...areas.filter((a) => a.kind === 'forest')]
  for (const a of order) {
    const p = a.pts
    if (p.length < 6) continue
    const code = a.code ?? (a.kind === 'field' ? 4 : a.kind === 'beach' ? 9 : a.kind === 'dune' ? 10 : CODE[a.leaf ?? 'mixed'])
    let z0 = Infinity, z1 = -Infinity
    for (let k = 1; k < p.length; k += 2) { z0 = Math.min(z0, p[k]); z1 = Math.max(z1, p[k]) }
    const r0 = Math.max(0, Math.ceil((z0 - minZ) / step)), r1 = Math.min(rows - 1, Math.floor((z1 - minZ) / step))
    // scanline fill: crossings of each row with the polygon edges
    for (let r = r0; r <= r1; r++) {
      const z = minZ + r * step
      const xs: number[] = []
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const za = p[i + 1], zb = p[j + 1]
        if (za > z !== zb > z) xs.push(p[i] + ((z - za) * (p[j] - p[i])) / (zb - za))
      }
      xs.sort((u, v) => u - v)
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - minX) / step)), c1 = Math.min(cols - 1, Math.floor((xs[k + 1] - minX) / step))
        for (let c = c0; c <= c1; c++) out[r * cols + c] = code
      }
    }
  }
  return out
}

/** ESA WorldCover class -> cover code (grass, snow, water, wetland: nothing, the terrain rules decide) */
export const WORLDCOVER: Record<number, number> = { 10: 1, 20: 5, 40: 4, 50: 6, 60: 7, 95: 1, 100: 5 }
/** temperate lowlands (Normandy bocage): ESA "shrubland" is hedgerow and rough pasture, not heath */
export const WORLDCOVER_TEMPERATE: Record<number, number> = { ...WORLDCOVER, 20: 11, 100: 11 }

/** run-length text of a cover grid, for the saved project ("code,count;code,count…") */
export function rle(a: Uint8Array) {
  const out: string[] = []
  for (let i = 0; i < a.length;) {
    let j = i
    while (j < a.length && a[j] === a[i]) j++
    out.push(`${a[i]},${j - i}`)
    i = j
  }
  return out.join(';')
}
export function unrle(s: string, n: number): Uint8Array | null {
  const a = new Uint8Array(n)
  let k = 0
  for (const part of s.split(';')) {
    const [v, c] = part.split(',').map(Number)
    if (!Number.isFinite(v) || !Number.isFinite(c) || k + c > n) return null
    a.fill(v, k, k + c)
    k += c
  }
  return k === n ? a : null
}
