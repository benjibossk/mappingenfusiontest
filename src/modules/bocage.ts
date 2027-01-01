// Real bocage for French real places: IGN hedgerows (BD Haie, HAIES.BOCAGES) and farm parcels (RPG), fused with the
// OpenStreetMap barrier=hedge lines and the hedges read from the satellite image (satfields.ts).
//   - hedges: one line per real hedgerow. Sources in priority order (BD Haie, OSM, image); a lower-priority line is
//     cut where it runs within `snap` metres of a kept one, only its uncovered runs stay (gap filling)
//   - fields: each parcel gets a cover code (cover.ts): 4 crop, 8 ploughed, 11 pasture, 12 orchard. 1944 Normandy was
//     mostly grazed grass: today's maize (fodder, post-war) is read as pasture, cider orchards ring the farmsteads.
// The WFS fetch is pure network + Cache API (no DOM); the rest is pure geometry.

export type Pt = [number, number]

export const CODE_CROP = 4, CODE_PLOUGHED = 8, CODE_PASTURE = 11, CODE_ORCHARD = 12
/** real (RPG) crop parcels in June: ripening cereal (paler), tilled ground, green cereal */
export const CODE_RIPE_CEREAL = 14, CODE_TILLED = 15, CODE_GREEN_CEREAL = 16

const WFS = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326'
export const IGN_HEDGES = 'HAIES.BOCAGES:haie'
export const IGN_RPG = 'RPG.LATEST:parcelles_graphiques'

interface Feat { id?: string; geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> }

/** paging needs a stable sort; the server refuses gml_id ("Illegal property name"), each layer has its own key */
const WFS_SORT: Record<string, string> = { [IGN_HEDGES]: 'cleabs', [IGN_RPG]: 'num_parcel' }

/** every feature of a Géoplateforme WFS layer in a lon/lat box, paged, responses kept in the browser cache */
export async function fetchWfs(layer: string, s: number, w: number, n: number, e: number, onPage?: (k: number) => void): Promise<Feat[]> {
  const out: Feat[] = [], page = 5000
  const seen = new Set<string>(), sort = WFS_SORT[layer]
  const cache = typeof caches !== 'undefined' ? await caches.open('rm-ign-wfs').catch(() => null) : null
  for (let start = 0, k = 1; ; start += page, k++) {
    const url = `${WFS}&TYPENAMES=${layer}&COUNT=${page}&STARTINDEX=${start}${sort ? `&SORTBY=${sort}` : ''}`
      + `&BBOX=${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)},urn:ogc:def:crs:EPSG::4326`
    let r = cache ? await cache.match(url) : undefined
    if (!r) {
      r = await fetch(url)
      if (!r.ok) throw new Error(`IGN WFS ${layer} ${r.status}`)
      if (cache) await cache.put(url, r.clone()).catch(() => undefined)
    }
    const j = (await r.json()) as { features: Feat[] }
    for (const f of j.features) { if (f.id) { if (seen.has(f.id)) continue; seen.add(f.id) } out.push(f) }
    onPage?.(k)
    if (j.features.length < page) return out
  }
}

/** RPG crop group (code_group) -> cover code, 1944 reading */
export function rpgCode(group: string | number | undefined): number {
  const g = Number(group)
  if (g === 20 || g === 22) return CODE_ORCHARD // vergers, fruits à coque
  if (g === 2 || g === 16 || g === 17 || g === 18 || g === 19 || g === 28) return CODE_PASTURE // maïs (fourrage, post-war), fourrage, prairies, divers
  if (g === 11 || g === 25) return CODE_TILLED // gel, légumes
  if (g === 3 || g === 4) return CODE_RIPE_CEREAL // orge, autres céréales: turning in early June
  return g > 0 ? CODE_GREEN_CEREAL : CODE_PASTURE
}

type ToLocal = (lon: number, lat: number) => Pt

/** IGN features -> local hedges (lines) and parcels (outer rings with their code), clipped to [0, size] */
export function ignToLocal(hedgeFeats: Feat[], rpgFeats: Feat[], toLocal: ToLocal, size: number) {
  const inBox = ([x, z]: Pt) => x >= 0 && z >= 0 && x <= size && z <= size
  const hedges: Pt[][] = []
  for (const f of hedgeFeats) {
    const g = f.geometry
    if (!g) continue
    const parts = (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) as number[][][]
    for (const p of parts) {
      let run: Pt[] = []
      for (const [lon, lat] of p) {
        const q = toLocal(lon, lat)
        if (inBox(q)) run.push(q)
        else { if (run.length >= 2) hedges.push(run); run = [] }
      }
      if (run.length >= 2) hedges.push(run)
    }
  }
  const fields: { pts: Pt[]; code: number; ha: number }[] = []
  for (const f of rpgFeats) {
    const g = f.geometry
    if (!g) continue
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as number[][][][]
    for (const poly of polys) {
      const ring = poly[0].map(([lon, lat]) => toLocal(lon, lat))
      if (ring.length < 4 || !ring.every(inBox)) continue // a parcel cut by the map edge is left to the other sources
      const pts = ring.slice(0, -1)
      fields.push({ pts, code: rpgCode(f.properties.code_group as string), ha: ringArea(pts) / 10000 })
    }
  }
  return { hedges, fields }
}

export function ringArea(r: Pt[]) {
  let a = 0
  for (let k = 0, j = r.length - 1; k < r.length; j = k++) a += (r[j][0] + r[k][0]) * (r[j][1] - r[k][1])
  return Math.abs(a / 2)
}
const centroid = (r: Pt[]): Pt => { let x = 0, z = 0; for (const p of r) { x += p[0]; z += p[1] } return [x / r.length, z / r.length] }

/** Normandy pré-vergers: small grass parcels next to a farmstead (a building within `reach` m of their centre) are
 *  cider-apple orchards. Codes changed in place. */
export function orchardsNearFarms(fields: { pts: Pt[]; code: number; ha: number }[], buildings: number[][], reach = 90, maxHa = 2.5) {
  const cell = 100, grid = new Map<string, Pt[]>()
  for (const b of buildings) {
    let x = 0, z = 0
    for (let i = 0; i < b.length; i += 2) { x += b[i]; z += b[i + 1] }
    const c: Pt = [x / (b.length / 2), z / (b.length / 2)], key = `${Math.floor(c[0] / cell)},${Math.floor(c[1] / cell)}`
    const l = grid.get(key); if (l) l.push(c); else grid.set(key, [c])
  }
  let n = 0
  for (const f of fields) {
    if (f.code !== CODE_PASTURE || f.ha > maxHa) continue
    const [cx, cz] = centroid(f.pts), gx = Math.floor(cx / cell), gz = Math.floor(cz / cell)
    let near = false
    for (let dx = -1; dx <= 1 && !near; dx++) for (let dz = -1; dz <= 1 && !near; dz++) for (const b of grid.get(`${gx + dx},${gz + dz}`) ?? []) if (Math.hypot(b[0] - cx, b[1] - cz) < reach) { near = true; break }
    if (near) { f.code = CODE_ORCHARD; n++ }
  }
  return n
}

/** segment spatial index for "is this point within d of a kept line" */
class SegIndex {
  private g = new Map<string, number[]>()
  private cell: number
  constructor(cell: number) { this.cell = cell }
  add(a: Pt, b: Pt) {
    const c = this.cell
    const x0 = Math.floor(Math.min(a[0], b[0]) / c), x1 = Math.floor(Math.max(a[0], b[0]) / c)
    const z0 = Math.floor(Math.min(a[1], b[1]) / c), z1 = Math.floor(Math.max(a[1], b[1]) / c)
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) { const k = `${x},${z}`; const l = this.g.get(k); if (l) l.push(a[0], a[1], b[0], b[1]); else this.g.set(k, [a[0], a[1], b[0], b[1]]) }
  }
  near(p: Pt, d: number) {
    const gx = Math.floor(p[0] / this.cell), gz = Math.floor(p[1] / this.cell)
    for (let x = gx - 1; x <= gx + 1; x++) for (let z = gz - 1; z <= gz + 1; z++) {
      const l = this.g.get(`${x},${z}`)
      if (!l) continue
      for (let i = 0; i < l.length; i += 4) if (segDist(p, l[i], l[i + 1], l[i + 2], l[i + 3]) < d) return true
    }
    return false
  }
}
function segDist(p: Pt, ax: number, az: number, bx: number, bz: number) {
  const vx = bx - ax, vz = bz - az, L = vx * vx + vz * vz
  const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * vx + (p[1] - az) * vz) / L)) : 0
  return Math.hypot(p[0] - ax - t * vx, p[1] - az - t * vz)
}
function densify(l: Pt[], step: number): Pt[] {
  const out: Pt[] = [l[0]]
  for (let i = 1; i < l.length; i++) {
    const a = l[i - 1], b = l[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  return out
}
const lineLen = (l: Pt[]) => { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s }

/** fuse hedge sets, highest priority first: each lower set only adds its runs farther than `snap` m from what is
 *  already kept (and at least `minLen` m long). Lines of the first set are kept whole (only exact twins dropped). */
export function fuseHedges(sets: Pt[][][], o: { snap?: number; minLen?: number; step?: number } = {}): { hedges: Pt[][]; perSource: number[] } {
  const snap = o.snap ?? 8, minLen = o.minLen ?? 20, step = o.step ?? 4
  const idx = new SegIndex(Math.max(snap * 2, 25)), hedges: Pt[][] = [], perSource: number[] = []
  const keep = (l: Pt[]) => { hedges.push(l); for (let i = 1; i < l.length; i++) idx.add(l[i - 1], l[i]) }
  sets.forEach((set) => {
    let n = 0
    const added: Pt[][] = []
    for (const line of set) {
      if (line.length < 2) continue
      const d = densify(line, step)
      let run: Pt[] = []
      const flush = () => { if (run.length >= 2 && lineLen(run) >= minLen) { added.push(simplify(run, 0.8)); n++ } run = [] }
      for (const p of d) { if (idx.near(p, snap)) flush(); else run.push(p) }
      flush()
    }
    // a set is added after it is read: its own lines never cut each other (two sides of a lane both stay)
    for (const l of added) keep(l)
    perSource.push(n)
  })
  return { hedges, perSource }
}

function simplify(pts: Pt[], tol: number): Pt[] {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
  const st: [number, number][] = [[0, pts.length - 1]]
  while (st.length) {
    const [a, b] = st.pop()!
    let m = -1, md = tol
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i], pts[a][0], pts[a][1], pts[b][0], pts[b][1]); if (d > md) { md = d; m = i } }
    if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]) }
  }
  return pts.filter((_, i) => keep[i])
}

/** bocage hedge generator for one hedge: hazel bushlines mostly, rowan (taller, tree-like) in some, the small hazel
 *  line on short pieces. Deterministic from the hedge's position. */
export function hedgeGeneratorPick<T>(h: Pt[], gens: { main: T; corylus: T; sorbus: T; small: T }): T {
  const len = lineLen(h)
  const r = Math.abs(Math.sin(h[0][0] * 12.9898 + h[0][1] * 78.233) * 43758.5453) % 1
  if (len < 40) return r < 0.6 ? gens.small : gens.main
  return r < 0.5 ? gens.main : r < 0.78 ? gens.corylus : gens.sorbus
}

/** bocage hedgerows along the mapped parcel edges (OSM farmland / meadow rings, flat X/Z): each shared edge once,
 *  sampled every `step` m, cut where `ok` fails (sea, marsh, road corridor: the gaps at lanes and gateways), plus a
 *  5 m gateway every ~150 m of run. Returns polylines of at least `minLen` m. */
export function parcelEdgeHedges(rings: number[][], ok: (x: number, z: number) => boolean, o: { step?: number; minLen?: number; gate?: number } = {}): Pt[][] {
  const step = o.step ?? 4, minLen = o.minLen ?? 30, gate = o.gate ?? 150
  const seen = new Set<string>(), out: Pt[][] = []
  const flush = (run: Pt[]) => {
    if (run.length < 2 || lineLen(run) < minLen) return
    // gateway: drop ~5 m once per `gate` m, a third of the way along (a field entrance)
    const L = lineLen(run)
    if (L < gate) { out.push(run); return }
    let acc = 0, a: Pt[] = [run[0]], cut = L / 3
    for (let i = 1; i < run.length; i++) {
      acc += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1])
      if (acc >= cut && acc < cut + 5) continue
      if (acc >= cut + 5 && a.length && cut >= 0) { if (lineLen(a) >= minLen / 2) out.push(a); a = []; cut = acc + gate }
      a.push(run[i])
    }
    if (a.length >= 2 && lineLen(a) >= minLen / 2) out.push(a)
  }
  for (const f of rings) {
    let run: Pt[] = []
    const n = f.length / 2
    for (let i = 0; i < n; i++) {
      const ax = f[2 * i], az = f[2 * i + 1], j = (i + 1) % n, bx = f[2 * j], bz = f[2 * j + 1]
      const key = [`${Math.round(ax)},${Math.round(az)}`, `${Math.round(bx)},${Math.round(bz)}`].sort().join('|')
      const len = Math.hypot(bx - ax, bz - az)
      if (seen.has(key) || len < 1) { flush(run); run = []; continue }
      seen.add(key)
      const k = Math.max(1, Math.ceil(len / step))
      for (let s = run.length ? 1 : 0; s <= k; s++) {
        const x = ax + (bx - ax) * s / k, z = az + (bz - az) * s / k
        if (ok(x, z)) run.push([x, z]); else { flush(run); run = [] }
      }
    }
    flush(run)
  }
  return out
}

/** a twin row `d` m beside a hedge: two staggered bush rows read as one continuous bocage bank */
export function offsetLine(h: Pt[], d: number): Pt[] {
  return h.map((p, i) => {
    const a = h[Math.max(0, i - 1)], b = h[Math.min(h.length - 1, i + 1)]
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1
    return [p[0] - dz / L * d, p[1] + dx / L * d] as Pt
  })
}
export const simplifyLine = (pts: Pt[], tol: number): Pt[] => simplify(pts, tol)

/** PrefabGenerator overrides that turn a vanilla Bushline into a continuous bocage bank. Left at their prefab values
 *  the hedges come out as scattered clumps: PG_Vegetation_CorylusBushline throws its bushes up to 8 m off the line
 *  every 4 m with 3 m gaps, and PG_Bushline_Corylus_01 (inherited by Sorbus / Small) culls bushes with a Perlin
 *  density mask. `row` 0 = the main row, 1 = the staggered twin row. */
export function hedgeParams(row: number): { paramKeys: string[]; paramValues: string[] } {
  return {
    paramKeys: ['m_fDistance', 'm_fOffsetVariance', 'm_fGap', 'm_bPerlinDens', 'm_fPerlinThrowAway'],
    paramValues: [row ? '2.2' : '1.6', row ? '0.7' : '0.5', '0', '0', '0'],
  }
}
