// Surface mask painting, shared by the bridge (bridge/terrain-masks.mjs -> PNG files for the Workbench) and
// the app (the 3D/2D preview drape renders the same final pixels the engine gets). Pure: no node, no DOM.
// Pipeline (paintMasks): sample the app's surface grids per pixel -> stamp the vector surfaces (roads, water,
// buildings... as `roads` entries) -> per-block limit (limitPixelBlocks then the guaranteed enforcePixelBlocks).
// Pixel row 0 = NORTH (z max), column 0 = west, value 0..255 = surface weight.

//! Road surfaces at pixel precision (row 0 = NORTH): core surface within `half` metres of the centre
//! line, fading out over `edge` metres; the optional `side` surface fills the fade band (dirt shoulders).
//! Returns Map(surface name -> Float32Array side*side, 0..1), first road layer wins where they overlap.
export function roadLayers(side, mPerPx, roads) {
  const layers = new Map();
  const layer = (name) => {
    if (!/^[\w-]+$/.test(name ?? "")) throw new Error("road surface invalid: " + name);
    if (!layers.has(name)) layers.set(name, new Float32Array(side * side));
    return layers.get(name);
  };
  // shoulders are kept apart and only fill what the cores leave: a polyline's next segment (or a crossing
  // road) puts its shoulder band over this segment's core, and the max() let 10-30 % dirt into the carriageway
  // (picture 120: 90 % of the asphalt core pixels at 0.7-0.9 -> round dirt / grass spots on the road)
  const shoulders = new Map();
  const shoulderOf = (name) => {
    layer(name);
    if (!shoulders.has(name)) shoulders.set(name, new Float32Array(side * side));
    return shoulders.get(name);
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  for (const r of roads) {
    if (r.fill) continue; // parcels: fillIndex
    // `under`: the band only fills what the other bands leave (grass strips round the parcels)
    const core = r.under ? shoulderOf(r.core) : layer(r.core);
    const shoulder = r.side ? shoulderOf(r.side) : null;
    const reach = r.half + r.edge;
    const p = r.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / mPerPx));
      const c1 = Math.min(side - 1, Math.ceil((Math.max(ax, bx) + reach) / mPerPx));
      const z0 = Math.max(0, Math.floor((Math.min(az, bz) - reach) / mPerPx));
      const z1 = Math.min(side - 1, Math.ceil((Math.max(az, bz) + reach) / mPerPx));
      for (let zi = z0; zi <= z1; zi++) {
        const row = side - 1 - zi;
        const z = zi * mPerPx;
        for (let col = c0; col <= c1; col++) {
          const x = col * mPerPx;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2));
          const d = Math.hypot(x - ax - t * dx, z - az - t * dz);
          if (d >= reach) continue;
          const i2 = row * side + col;
          const w = (d <= r.half ? 1 : 1 - smooth((d - r.half) / r.edge)) * (r.peak ?? 1);
          if (shoulder) {
            // core: hard-ish edge (1 m fade), shoulder fills the band outside
            const cw = d <= r.half ? 1 : Math.max(0, 1 - (d - r.half) / 1);
            core[i2] = Math.max(core[i2], cw);
            // sidePeak < 1: a light shoulder over the ground below (vanilla dirt excess ~29 % at the road edge)
            shoulder[i2] = Math.max(shoulder[i2], (w - cw) * (r.sidePeak ?? 1));
          } else core[i2] = Math.max(core[i2], w);
        }
      }
    }
  }
  // a pixel can't be more than 100 % road: the first layers keep their weight
  const list = [...layers.values()];
  const sh = [...shoulders.entries()].map(([n, a]) => [layers.get(n), a]);
  for (let i = 0; i < side * side; i++) {
    let left = 1;
    for (const a of list) { if (!a[i]) continue; a[i] = Math.min(a[i], left); left -= a[i]; }
    for (const [a, s] of sh) { if (!s[i] || left <= 0) continue; const v = Math.min(s[i], left); a[i] += v; left -= v; }
  }
  return layers;
}

//! surfaces a parcel never covers: a wood, a marsh or the shore drawn over it wins
const FILL_KEEP = /^(Forest|Rock|Debris|SeaBed|Beach|Pebbles|Concrete|Grass_03_coastal)/;
export const blocksFill = (name) => FILL_KEEP.test(name);
//! ground parcels ({fill: true, points: closed ring, core: surface}): one number per pixel (0 = none, k = names[k - 1]).
//! Filled at the mask resolution, so a parcel edge is a clean line and not the steps of the coarse surface grid.
export function fillIndex(side, mPerPx, roads) {
  const rings = roads.filter((r) => r.fill && r.points.length >= 6);
  if (!rings.length) return null;
  const names = [...new Set(rings.map((r) => r.core))];
  const idx = new Uint8Array(side * side);
  for (const { points: p, core } of rings) {
    const v = names.indexOf(core) + 1;
    let z0 = Infinity, z1 = -Infinity;
    for (let k = 1; k < p.length; k += 2) { if (p[k] < z0) z0 = p[k]; if (p[k] > z1) z1 = p[k]; }
    const r0 = Math.max(0, Math.ceil(z0 / mPerPx)), r1 = Math.min(side - 1, Math.floor(z1 / mPerPx));
    for (let zi = r0; zi <= r1; zi++) {
      const z = zi * mPerPx, xs = [];
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const za = p[i + 1], zb = p[j + 1];
        if (za > z !== zb > z) xs.push(p[i] + ((z - za) * (p[j] - p[i])) / (zb - za));
      }
      xs.sort((a, b) => a - b);
      const row = (side - 1 - zi) * side;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil(xs[k] / mPerPx)), c1 = Math.min(side - 1, Math.floor(xs[k + 1] / mPerPx));
        if (c1 >= c0) idx.fill(v, row + c0, row + c1 + 1);
      }
    }
  }
  return { names, idx };
}

//! paints the parcels into the surface bytes, before the roads
function stampFills(bytes, names, side, mPerPx, roads) {
  const f = fillIndex(side, mPerPx, roads);
  if (!f) return;
  const keep = bytes.filter((_, j) => blocksFill(names[j]));
  const own = f.names.map((name) => {
    let k = names.indexOf(name);
    if (k < 0) { names.push(name); bytes.push(new Uint8Array(side * side)); k = names.length - 1; }
    return bytes[k];
  });
  for (let i = 0; i < f.idx.length; i++) {
    if (!f.idx[i]) continue;
    let kept = 0;
    for (const a of keep) kept += a[i];
    if (kept > 127) continue;
    for (const a of bytes) a[i] = 0;
    own[f.idx[i] - 1][i] = 255;
  }
}

//! paints the road layers into the surface bytes (adds the road surfaces to `names` when missing)
function stampRoads(bytes, names, side, mPerPx, roads) {
  if (!roads.length) return;
  for (const [name, a] of roadLayers(side, mPerPx, roads)) {
    let k = names.indexOf(name);
    if (k < 0) { names.push(name); bytes.push(new Uint8Array(side * side)); k = names.length - 1; }
    const own = bytes[k];
    for (let i = 0; i < a.length; i++) {
      const w = a[i];
      if (!w) continue;
      for (let j = 0; j < bytes.length; j++) if (j !== k) bytes[j][i] = Math.round(bytes[j][i] * (1 - w));
      own[i] = Math.min(255, Math.round(own[i] * (1 - w) + 255 * w));
    }
  }
}

export function sampler(s) {
  if (!/^[\w-]+$/.test(s.name ?? "")) throw new Error("surface name invalid: " + s.name);
  if (!(s.cols >= 2 && s.rows >= 2 && s.step > 0 && s.weights?.length === s.cols * s.rows))
    throw new Error("grid invalid for " + s.name);
  return (x, z) => {
    const gx = Math.min(Math.max((x - (s.minX ?? 0)) / s.step, 0), s.cols - 1);
    const gz = Math.min(Math.max((z - (s.minZ ?? 0)) / s.step, 0), s.rows - 1);
    const x0 = Math.min(Math.floor(gx), s.cols - 2);
    const z0 = Math.min(Math.floor(gz), s.rows - 2);
    const fx = gx - x0;
    const fz = gz - z0;
    const w = s.weights;
    const i = z0 * s.cols + x0;
    const a = w[i] + (w[i + 1] - w[i]) * fx;
    const b = w[i + s.cols] + (w[i + s.cols + 1] - w[i + s.cols]) * fx;
    return a + (b - a) * fz;
  };
}

// --- one dominant surface per pixel ---
// The engine renders a partial-weight mix (~50/50) as blotches, not as a blend (pictures 119 lake bed SeaBed_01 +
// Dirt_01 on 46 % of it, 120 village Grass_02 + Grass_03 ~145/110 on 81 % of the land). Vanilla: 45-66 % of the
// pixels are pure (FIELDS_SURFACES_VANILLA §4), blends 2-5 m. So each pixel's mix is turned into ONE surface picked
// by a low-frequency, uniformly distributed noise (coherent blobs whose area share = the old weight), with a narrow
// soft band where the noise crosses a boundary.
const hash2 = (x, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x, z) {
  const x0 = Math.floor(x), z0 = Math.floor(z), fx = x - x0, fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0), b = hash2(x0 + 1, z0), c = hash2(x0, z0 + 1), d = hash2(x0 + 1, z0 + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
const BLOB_M = 40;
const rawPick = (x, z) => 0.7 * vnoise(x / BLOB_M + 17.3, z / BLOB_M + 5.1) + 0.3 * vnoise(x / (BLOB_M / 3) + 91.7, z / (BLOB_M / 3) + 33.9);
let CDF = null;
//! noise 0..1, uniformly distributed (rank of the raw value noise): a surface at weight w gets w of the area
export function pickNoise(x, z) {
  if (!CDF) { const n = 8192, v = new Float64Array(n); for (let i = 0; i < n; i++) v[i] = rawPick(hash2(i, 7) * 5000, hash2(i, 11) * 5000); v.sort(); CDF = v; }
  const r = rawPick(x, z);
  let lo = 0, hi = CDF.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (CDF[m] < r) lo = m + 1; else hi = m; }
  return lo / CDF.length;
}
const SHARP_EPS = 0.08;
//! in place: every pixel keeps its total weight, given to one surface (soft only within SHARP_EPS of noise)
export function sharpenMasks(bytes, side, mPerPx) {
  const n = bytes.length;
  if (n < 2) return;
  const w = new Float64Array(n);
  const S = (t) => { const v = Math.min(1, Math.max(0, t / SHARP_EPS + 0.5)); return v * v * (3 - 2 * v); };
  for (let row = 0; row < side; row++) for (let col = 0; col < side; col++) {
    const i = row * side + col;
    let tot = 0, cnt = 0, mx = 0;
    for (let j = 0; j < n; j++) { const v = bytes[j][i]; w[j] = v; tot += v; if (v) { cnt++; if (v > mx) mx = v; } }
    if (cnt < 2 || mx >= 0.97 * tot) continue;
    const u = pickNoise(col * mPerPx, (side - 1 - row) * mPerPx);
    let c = 0, prev = 1, left = Math.min(255, tot), acc = 0;
    for (let j = 0; j < n; j++) {
      if (!w[j]) { bytes[j][i] = 0; continue; }
      c += w[j] / tot;
      const nxt = c >= 1 - 1e-9 ? 0 : S(u - c);
      const v = Math.round((prev - nxt) * left);
      bytes[j][i] = Math.min(255, v); acc += v; prev = nxt;
    }
  }
}

//! Final mask bytes, exactly what writeMasks writes: one Uint8Array(side*side) per name.
//! surfaces: [{name, minX, minZ, step, cols, rows, weights}] (row 0 = south), roads: see roadLayers,
//! colours: {name: [r, g, b]} or null. blockPx / margin: engine block (63 px) and read margin (3 px),
//! scaled down by the preview when it paints at a lower resolution.
export function paintMasks(side, terrainSize, surfaces, roads = [], colours = null, blockPx = 63, margin = 3) {
  const mPerPx = terrainSize / (side - 1);
  const bytes = surfaces.map((s) => {
    const sample = sampler(s);
    const a = new Uint8Array(side * side);
    for (let row = 0; row < side; row++)
      for (let col = 0; col < side; col++)
        a[row * side + col] = Math.round(Math.min(Math.max(sample(col * mPerPx, (side - 1 - row) * mPerPx), 0), 1) * 255);
    return a;
  });
  const names = surfaces.map((s) => s.name);
  sharpenMasks(bytes, side, mPerPx);
  stampFills(bytes, names, side, mPerPx, roads);
  stampRoads(bytes, names, side, mPerPx, roads);
  const rgb = colours ? names.map((n) => colours[n] ?? null) : null;
  // road / track cores are kept by the block limiter whatever their share of the block: a crossing road is a
  // small share of its block and was dropped first (seed 21 IND_1: concrete road turned into Pebbles_01,
  // asphalt cut, grass clutter across the carriageway)
  // (a band may set its own `prio`: pole-foot dirt patches, else lost as a tiny share of their block)
  const pr = new Map();
  for (const r of roads) {
    if (r.fill) continue;
    const v = r.prio ?? (/^(Dirt_0[12]|Grass|Forest)/.test(r.core ?? "") ? 1 : ROAD_PRIO);
    pr.set(r.core, Math.max(pr.get(r.core) ?? 1, v));
  }
  const prio = names.map((n) => pr.get(n) ?? 1);
  limitPixelBlocks(bytes, side, blockPx, 4, margin, rgb, prio);
  // the iterative pass above can oscillate between neighbouring blocks and stop at its pass cap
  // (seen: block [12x22] left with 6 surfaces) -> hard, guaranteed pass on the same footprint
  enforcePixelBlocks(bytes, side, blockPx, 4, margin, rgb, 2, 0.01, prio);
  return { names, bytes };
}

//! The engine allows 5 surfaces per block INCLUDING the default one (docs/ARCHITECTURE.md), so 4 painted
//! surfaces (`max`) per block (tile 252 px / 4 = 63 px) and reads a few pixels past
//! the block edge. Enforced on the final pixels: for each block region (+ margin) with too many
//! surfaces, one is removed and its weight goes to a surface left on that pixel (or nearby).
//! With `cols` (rgb per surface) the removed surface is the one that changes the look least
//! (weight x colour gap to its closest kept surface) and it is replaced by that closest-coloured
//! surface, so blocks along roads don't show up as squares of another colour.
//! Repeated until every region is fine, since a move can touch a neighbour region.
export const ROAD_PRIO = 40;
export function limitPixelBlocks(bytes, side, blockPx = 63, max = 5, margin = 3, cols = null, prio = null) {
  const gap = (a, b) => (cols && cols[a] && cols[b] ? Math.hypot(cols[a][0] - cols[b][0], cols[a][1] - cols[b][1], cols[a][2] - cols[b][2]) : null);
  const nb = Math.ceil((side - 1) / blockPx);
  for (let pass = 0; pass < 32; pass++) {
    let changed = false;
    for (let by = 0; by < nb; by++) {
      for (let bx = 0; bx < nb; bx++) {
        const r0 = Math.max(0, by * blockPx - margin), r1 = Math.min(side - 1, by * blockPx + blockPx + margin);
        const c0 = Math.max(0, bx * blockPx - margin), c1 = Math.min(side - 1, bx * blockPx + blockPx + margin);
        for (;;) {
          const totals = bytes.map((a) => {
            let t = 0;
            for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) t += a[r * side + c];
            return prio ? t * prio[bytes.indexOf(a)] : t;
          });
          const used = totals.map((t, k) => [t, k]).filter(([t]) => t > 0).sort((a, b) => b[0] - a[0]);
          if (used.length <= max) break;
          changed = true;
          let drop = used[used.length - 1][1];
          if (cols) {
            let bestCost = Infinity;
            for (const [t, k] of used) {
              const g = Math.min(...used.filter(([, o]) => o !== k).map(([, o]) => gap(k, o) ?? 1e3));
              if (t * (g + 5) < bestCost) { bestCost = t * (g + 5); drop = k; }
            }
          }
          // kept surfaces, closest colour to the dropped one first
          const kept = used.map(([, k]) => k).filter((k) => k !== drop);
          if (cols) kept.sort((a, b) => (gap(drop, a) ?? 1e3) - (gap(drop, b) ?? 1e3));
          for (let r = r0; r <= r1; r++) {
            for (let c = c0; c <= c1; c++) {
              const i = r * side + c;
              const v = bytes[drop][i];
              if (!v) continue;
              bytes[drop][i] = 0;
              // strongest kept surface on this pixel, else nearby (so no surface appears out of
              // nowhere in a neighbouring block)
              // with colours: the closest-coloured kept surface present here or nearby;
              // without: the strongest one
              let best = -1, bv = 0;
              const pick = (j) => {
                if (cols) { for (const k of kept) if (bytes[k][j] > 0) { if (best < 0 || kept.indexOf(k) < kept.indexOf(best)) best = k; break; } }
                else for (const k of kept) if (bytes[k][j] > bv) { bv = bytes[k][j]; best = k; }
              };
              pick(i);
              for (let rad = 1; best < 0 && rad <= 8; rad++)
                for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
                  const rr = r + dr, cc = c + dc;
                  if (rr < 0 || cc < 0 || rr >= side || cc >= side) continue;
                  pick(rr * side + cc);
                }
              if (best < 0) best = kept[0];
              bytes[best][i] = Math.min(255, bytes[best][i] + v);
            }
          }
        }
      }
    }
    if (!changed) return;
  }
}

//! Guaranteed version of limitPixelBlocks (single pass, no cap): each block region (+ margin) keeps
//! its `max` strongest surfaces; a pixel keeps only the surfaces kept by EVERY region covering it,
//! the removed weight goes to its strongest allowed surface (else the closest-coloured / strongest
//! of the block). Pixels whose regions share no surface get a common "glue" surface forced into
//! those regions (as limitPerBlock in island.ts). Weights <= `tiny` are dropped first (insignificant).
//! A surface under `minShare` of a block's total weight is dropped from that block too: a 0.x %
//! residue still counts as a block material and shows as an odd-coloured block in the engine
//! (community mapping docs, "Info & Diags" merge advice).
export function enforcePixelBlocks(bytes, side, blockPx = 63, max = 4, margin = 3, cols = null, tiny = 2, minShare = 0.01, prio = null) {
  const n = bytes.length;
  if (!n || max < 1) return;
  const nb = Math.ceil((side - 1) / blockPx);
  const lo = (i) => Math.max(0, Math.ceil((i - blockPx - margin) / blockPx));
  const hi = (i) => Math.min(nb - 1, Math.floor((i + margin) / blockPx));
  const strongestAt = (i, ok) => { let b = -1; for (const k of ok) if (bytes[k][i] > 0 && (b < 0 || bytes[k][i] > bytes[b][i])) b = k; return b; };
  // insignificant weights -> strongest surface of the pixel
  for (let i = 0; i < side * side; i++) {
    let moved = 0, b = -1;
    for (let k = 0; k < n; k++) { const v = bytes[k][i]; if (!v) continue; if (v <= tiny) { moved += v; bytes[k][i] = 0; } else if (b < 0 || v > bytes[b][i]) b = k; }
    if (moved && b >= 0) bytes[b][i] = Math.min(255, bytes[b][i] + moved);
  }
  const totals = [];
  for (let by = 0; by < nb; by++) for (let bx = 0; bx < nb; bx++) {
    const r0 = Math.max(0, by * blockPx - margin), r1 = Math.min(side - 1, by * blockPx + blockPx + margin);
    const c0 = Math.max(0, bx * blockPx - margin), c1 = Math.min(side - 1, bx * blockPx + blockPx + margin);
    totals.push(bytes.map((a, k) => { let s = 0; for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) s += a[r * side + c]; return prio ? s * prio[k] : s; }));
  }
  // rank with the neighbour blocks' totals too (half weight): neighbours then prefer the same surfaces, so the
  // pixels on a block edge (which keep only the surfaces kept by every block covering them) rarely lose one.
  // Ranked per block alone, a surface kept inside one block but 5th in the next was cut along the shared
  // edge: a 7 px band of another mix on every block edge = a grid of lines every 63 px in game.
  const ranked = [];
  for (let by = 0; by < nb; by++) for (let bx = 0; bx < nb; bx++) {
    const t = totals[by * nb + bx];
    const score = t.slice();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const y = by + dy, x = bx + dx;
      if ((!dx && !dy) || y < 0 || x < 0 || y >= nb || x >= nb) continue;
      const o = totals[y * nb + x];
      for (let k = 0; k < n; k++) if (t[k] > 0) score[k] += o[k] * 0.5;
    }
    const floor = t.reduce((a, b) => a + b, 0) * minShare;
    const r = score.map((v, k) => [v, k]).filter(([, k]) => t[k] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    ranked.push(r.filter(([, k], j) => j === 0 || t[k] >= floor).map(([, k]) => k));
  }
  const keep = ranked.map((l) => new Set(l.slice(0, max)));
  const single = new Map();
  const allowed = (r, c) => {
    const ra = lo(r), rb = hi(r), ca = lo(c), cb = hi(c);
    if (ra === rb && ca === cb) {
      const b = ra * nb + ca;
      let a = single.get(b);
      if (!a) single.set(b, (a = [...keep[b]]));
      return a;
    }
    const ok = [];
    for (let k = 0; k < n; k++) {
      let all = true;
      for (let by = ra; by <= rb && all; by++) for (let bx = ca; bx <= cb; bx++) if (!keep[by * nb + bx].has(k)) { all = false; break; }
      if (all) ok.push(k);
    }
    return ok;
  };
  const hasWeight = (i) => { for (let k = 0; k < n; k++) if (bytes[k][i]) return true; return false; };
  const glued = new Uint8Array(nb * nb);
  let glue = -1;
  for (let round = 0; round <= nb * nb; round++) {
    const conflicts = [];
    for (let r = 0; r < side; r++) {
      const multiR = lo(r) !== hi(r);
      for (let c = 0; c < side; c++) {
        if (!multiR && lo(c) === hi(c)) continue;
        const i = r * side + c;
        if (hasWeight(i) && !allowed(r, c).length) conflicts.push(i);
      }
    }
    if (!conflicts.length) break;
    if (glue < 0) {
      const w = new Array(n).fill(0);
      for (const i of conflicts) for (let k = 0; k < n; k++) w[k] += bytes[k][i];
      glue = w.indexOf(Math.max(...w));
    }
    for (const i of conflicts) {
      const c = i % side, r = (i - c) / side;
      for (let by = lo(r); by <= hi(r); by++) for (let bx = lo(c); bx <= hi(c); bx++) {
        const b = by * nb + bx;
        if (glued[b]) continue;
        glued[b] = 1;
        keep[b] = new Set([glue, ...ranked[b].filter((k) => k !== glue).slice(0, max - 1)]);
        single.delete(b);
      }
    }
  }
  const gap = (a, b) => (cols && cols[a] && cols[b] ? Math.hypot(cols[a][0] - cols[b][0], cols[a][1] - cols[b][1], cols[a][2] - cols[b][2]) : 1e3);
  for (let r = 0; r < side; r++) for (let c = 0; c < side; c++) {
    const i = r * side + c;
    let bad = false;
    for (let k = 0; k < n && !bad; k++) if (bytes[k][i]) bad = true;
    if (!bad) continue;
    const ok = allowed(r, c);
    const okSet = new Set(ok);
    let best = strongestAt(i, ok);
    for (let k = 0; k < n; k++) {
      const v = bytes[k][i];
      if (!v || okSet.has(k)) continue;
      bytes[k][i] = 0;
      let to = best;
      if (to < 0) { to = ok.slice().sort((a, b) => gap(k, a) - gap(k, b))[0]; best = to; }
      if (to === undefined) continue; // unreachable once the glue pass is done
      bytes[to][i] = Math.min(255, bytes[to][i] + v);
    }
  }
}
