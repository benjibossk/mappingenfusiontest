// Fewer points for a road spline, without uneven legs. Douglas-Peucker leaves a 4 m leg next to a 20 m one; the
// spline overshoots there and the road generator reports "invalid segments" (red cross in the editor). Measured
// 2026-12-24 on the flat test world: the same curves with even legs of 3.6, 8 or 15 m have none.
export const ROAD_LEG_RATIO = 2.1;

/** P: [[x, z], ...] -> flags (1 = keep). Merges two legs at a time, pass after pass, while every dropped point stays
 *  within eps of the new leg, the leg is <= maxLeg and at most ROAD_LEG_RATIO times each neighbour. */
export function thinRoad(P, eps, maxLeg = 20) {
  const d = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]);
  const off = (i, a, b) => {
    const dx = P[b][0] - P[a][0], dz = P[b][1] - P[a][1], L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((P[i][0] - P[a][0]) * dx + (P[i][1] - P[a][1]) * dz) / L2)) : 0;
    return Math.hypot(P[a][0] + dx * t - P[i][0], P[a][1] + dz * t - P[i][1]);
  };
  let K = P.map((_, i) => i);
  for (let changed = true; changed;) {
    changed = false;
    const out = [K[0]];
    for (let i = 1; i < K.length; i++) {
      const a = out[out.length - 1], b = K[i + 1];
      if (b !== undefined) {
        const L = d(a, b);
        const before = out.length > 1 ? d(out[out.length - 2], a) : Infinity, after = i + 2 < K.length ? d(b, K[i + 2]) : Infinity;
        let ok = L <= maxLeg && L <= ROAD_LEG_RATIO * Math.min(before, after);
        for (let k = a + 1; ok && k < b; k++) ok = off(k, a, b) <= eps;
        if (ok) { out.push(b); i++; changed = true; continue; }
      }
      out.push(K[i]);
    }
    K = out;
  }
  const keep = P.map(() => 0);
  for (const i of K) keep[i] = 1;
  return keep;
}
