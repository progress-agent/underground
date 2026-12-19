// river.js: where the Thames is, for the river bed (design s6). One closest-point search per frame, no allocation.
// Reuses the old engine's closest-point-on-polyline logic; the points are the BNG waypoints of public/data/thames.json.
import { BNG_REF_E, BNG_REF_N } from '../coordinates.js';

export function createRiverProbe() {
  let xs = null, zs = null, hw = null, n = 0;
  return {
    get ready() { return n > 1; },
    /** points: [{e, n, w}] BNG waypoints (w = width in metres). Scene x = e - E0, z = -(n - N0). */
    setPoints(points) {
      n = points.length; xs = new Float64Array(n); zs = new Float64Array(n); hw = new Float64Array(n);
      for (let i = 0; i < n; i++) { xs[i] = points[i].e - BNG_REF_E; zs[i] = -(points[i].n - BNG_REF_N); hw[i] = (points[i].w || 0) / 2; }
    },
    /** Fills out.w (distance to the water's edge, 0 over it), out.dx, out.dz (unit vector from the listener to the nearest centreline point). */
    query(px, pz, out) {
      if (n < 2) { out.w = 1e6; out.dx = 0; out.dz = 0; return out; }
      let best = Infinity, bx = 0, bz = 0, bhw = 0;
      for (let i = 0; i < n - 1; i++) {
        const ax = xs[i], az = zs[i], dx = xs[i + 1] - ax, dz = zs[i + 1] - az;
        const l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        let t = ((px - ax) * dx + (pz - az) * dz) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = ax + t * dx, cz = az + t * dz;
        const d2 = (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
        if (d2 < best) { best = d2; bx = cx; bz = cz; bhw = hw[i] + (hw[i + 1] - hw[i]) * t; }
      }
      const d = Math.sqrt(best);
      out.w = Math.max(0, d - bhw);
      if (d > 1e-6) { out.dx = (bx - px) / d; out.dz = (bz - pz) / d; } else { out.dx = 0; out.dz = 0; }
      return out;
    },
  };
}
