// surface.js: what is under the Pedestrian's feet, for footsteps and the board (sprint 19Dec26s, Lane F; design s7).
//
// One query at a time, cached, with boundary hysteresis. No raycasts, no screen colour, no raw tile loads: only data the game
// already holds on the CPU.
//
//   support   collision.supportAt: which support won (ground, building roof, bridge deck, motorway, station roof ...). A deck
//             or roof the body stands on beats any water footprint beneath it (old plan s2: "must not override its deck").
//   water     the body's own wading / swimming state plus collision.waterAt over the ground it stands on.
//   road      the resident road ribbons (src/roads.js): the same across-road bands the shader paints, read from the vertex data
//             (carriageway vs the left and right pavement widths), looked up through a lazy per-mesh grid.
//   green     the greenery mask of the baked ground (surface-texture.js's CPU pixels; 15.5 m texels, so coarse: it also holds
//             woodland and farmland). Roads win over it.
//   phase     the tunnel / station phase (the Pedestrian's audioPhase) supplies a station floor.
//
// Sources are given once by main.js (initSurfaceSources, through the audio facade) and by modes/index.js (the collision service).
// Until a source is given its evidence is simply absent: the class falls through to the next one.

import { ClassLatch, rawClass } from './steps.js';

const GRID_CELL = 32;           // metres: the road lookup grid
const NEAR_REQUERY_M = 0.6;     // re-evaluate when the feet have moved this far ...
const REQUERY_S = 0.5;          // ... or this long has passed
const TELEPORT_M = 12;          // a jump this long between two queries commits the new class at once
const ROAD_TOL_M = 4;           // a road ribbon more than this far from the feet vertically is another road (flyover, viaduct)

export function createSurfaceProbe() {
  const P = {
    // sources
    roads: null,          // () => the roads handle from createRoads (has .group)
    ground: null,         // () => { pixels, size, bbox, channels, parkChannel } | null
    collision: null,      // () => collision service | null
    VE: 5,
    // result of the last evaluation
    cls: 'unknown', raw: 'unknown', support: 'ground', road: 0, water: 0, green: false, phase: 0,
    evals: 0, lastMs: 0, maxMs: 0,
    x: NaN, z: NaN, t: -1e9,
  };
  const latch = new ClassLatch();
  const who = { kind: 'ground', y: 0 };
  const grids = new WeakMap();   // road geometry -> its grid
  const hit = { road: 0, y: 0, ok: false };
  let first = true;

  // ── greenery ─────────────────────────────────────────────────────────────
  /** Greenery (0 or 1) at scene (x, z) from the baked mask; -1 when there is no mask (not loaded, or Deity-only boot). */
  function greenAt(x, z) {
    const g = P.ground?.();
    if (!g || !g.pixels) return -1;
    const b = g.bbox, size = g.size;
    const nx = (x - b.minX) / (b.maxX - b.minX), ny = (b.maxZ - z) / (b.maxZ - b.minZ);
    if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return 0;
    const px = Math.min(size - 1, Math.floor(nx * (size - 1) + 0.5)), py = Math.min(size - 1, Math.floor(ny * (size - 1) + 0.5));
    return g.pixels[(py * size + px) * g.channels + g.parkChannel] > 127 ? 1 : 0;
  }
  /** Is there greenery within about one texel (15 m) of (x, z)? Decides whether the grass steps stay decoded. */
  function greenNear(x, z) {
    const g = P.ground?.();
    if (!g || !g.pixels) return false;
    const step = 15;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (greenAt(x + dx * step, z + dz * step) > 0) return true;
    return false;
  }
  // greenery for the bed rules: the mask value with a time hysteresis, so a boundary does not flap the park rule
  let gOn = false, gSince = -1e9;
  function greenery(x, z, t) {
    const g = greenAt(x, z);
    if (g < 0) return -1;
    const want = g > 0;
    if (want !== gOn && t - gSince > 1.0) { gOn = want; gSince = t; }
    return gOn ? 1 : 0;
  }

  // ── roads ────────────────────────────────────────────────────────────────
  const pendingGrids = [];       // grids still being built, in slices (a hitch-free first query on a phone)
  const SLICE_TRIS = 3000;
  function buildSlice(G) {
    const geom = G.geom, mesh = G.mesh, pos = geom.attributes.position.array, ia = geom.index.array;
    const sx = mesh.scale.x, sz = mesh.scale.z, ox = mesh.position.x, oz = mesh.position.z, cell = GRID_CELL;
    const end = Math.min(ia.length, G.next + SLICE_TRIS * 3);
    for (let i = G.next; i + 2 < end + 0; i += 3) {
      const v0 = ia[i] * 3, v1 = ia[i + 1] * 3, v2 = ia[i + 2] * 3;
      const x0 = ox + pos[v0] * sx, x1 = ox + pos[v1] * sx, x2 = ox + pos[v2] * sx;
      const z0 = oz + pos[v0 + 2] * sz, z1 = oz + pos[v1 + 2] * sz, z2 = oz + pos[v2 + 2] * sz;
      const c0 = Math.floor(Math.min(x0, x1, x2) / cell), c1 = Math.floor(Math.max(x0, x1, x2) / cell);
      const r0 = Math.floor(Math.min(z0, z1, z2) / cell), r1 = Math.floor(Math.max(z0, z1, z2) / cell);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const k = c * 65536 + r;
        let l = G.cells.get(k);
        if (!l) { l = []; G.cells.set(k, l); }
        l.push(i);
      }
    }
    G.next = end;
    if (G.next >= ia.length) G.ok = true;
  }
  /** The mesh's triangle grid; built in slices, so until it is complete the mesh reports no road (and the class falls through). */
  function gridFor(geom, mesh) {
    let G = grids.get(geom);
    if (G) return G;
    G = { cells: new Map(), next: 0, ok: false, geom, mesh };
    grids.set(geom, G);
    if (!geom.attributes.position || !geom.index) return G;
    pendingGrids.push(G);
    buildSlice(G);
    if (G.ok) pendingGrids.pop();
    return G;
  }
  /** Continue grid building: one slice per call. Called at the beds' 30 Hz tick while the Pedestrian is active. */
  function pump() {
    if (!pendingGrids.length) return;
    const G = pendingGrids[0];
    if (G.ok) { pendingGrids.shift(); return; }
    buildSlice(G);
    if (G.ok) pendingGrids.shift();
  }

  /** Decode one vertex's road attributes the way the road shader does. */
  function vert(geom, vi, out, o) {
    const rd = geom.attributes.roadData, ra = geom.attributes.roadAcross;
    const rx = rd.array[vi * 3], ry = rd.array[vi * 3 + 1], rz = rd.array[vi * 3 + 2];
    let across;
    if (ra) {
      let v = ra.array[vi];
      if (ra.normalized) v = Math.max(-1, v / 32767);
      across = v > 2 ? (((v - 4) % 1024) * 2) / 1019 - 1 : (v <= 1 ? v : (ry >= 128 ? 1 : -1));
    } else across = ry >= 128 ? 1 : -1;
    const half = (rx * 4 + (Math.floor(ry / 64) % 2) + 2 * (Math.floor(rz / 64) % 2)) / 16;
    out[o] = across * half; out[o + 1] = half; out[o + 2] = (ry % 64) / 10; out[o + 3] = (rz % 64) / 10;
  }
  const va = new Float64Array(4), vb = new Float64Array(4), vc = new Float64Array(4);

  /** Fill `hit` with the road band under (x, z) near height feetY: road 0 none, 1 carriageway, 2 pavement. */
  function roadAt(x, z, feetY) {
    hit.road = 0; hit.ok = false;
    const R = P.roads?.();
    const group = R?.group;
    if (!group || !group.visible || !group.children.length) return hit;
    let bestDy = Infinity, bestRoad = 0;
    for (let m = 0; m < group.children.length; m++) {
      const mesh = group.children[m];
      if (!mesh.visible || !mesh.geometry?.index || !mesh.geometry.attributes.roadData) continue;
      const geom = mesh.geometry, bb = geom.boundingBox;
      if (bb) {
        const lx = (x - mesh.position.x) / mesh.scale.x, lz = (z - mesh.position.z) / mesh.scale.z;
        if (lx < bb.min.x || lx > bb.max.x || lz < bb.min.z || lz > bb.max.z) continue;
      }
      const G = gridFor(geom, mesh);
      if (!G.ok) continue;
      const list = G.cells.get(Math.floor(x / GRID_CELL) * 65536 + Math.floor(z / GRID_CELL));
      if (!list) continue;
      const pos = geom.attributes.position.array, ia = geom.index.array;
      const sx = mesh.scale.x, sy = mesh.scale.y, sz = mesh.scale.z, ox = mesh.position.x, oy = mesh.position.y, oz = mesh.position.z;
      for (let q = 0; q < list.length; q++) {
        const i = list[q], i0 = ia[i], i1 = ia[i + 1], i2 = ia[i + 2];
        const ax = ox + pos[i0 * 3] * sx, az = oz + pos[i0 * 3 + 2] * sz;
        const bx = ox + pos[i1 * 3] * sx, bz = oz + pos[i1 * 3 + 2] * sz;
        const cx = ox + pos[i2 * 3] * sx, cz = oz + pos[i2 * 3 + 2] * sz;
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
        if (d > -1e-9 && d < 1e-9) continue;
        const l0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
        const l1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        const l2 = 1 - l0 - l1;
        if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
        const ty = oy + (pos[i0 * 3 + 1] * l0 + pos[i1 * 3 + 1] * l1 + pos[i2 * 3 + 1] * l2) * sy;
        const dy = Math.abs(ty - feetY);
        if (dy > ROAD_TOL_M * P.VE || dy >= bestDy) continue;
        vert(geom, i0, va, 0); vert(geom, i1, vb, 0); vert(geom, i2, vc, 0);
        const u = va[0] * l0 + vb[0] * l1 + vc[0] * l2, half = va[1] * l0 + vb[1] * l1 + vc[1] * l2;
        const pl = va[2] * l0 + vb[2] * l1 + vc[2] * l2, pr = va[3] * l0 + vb[3] * l1 + vc[3] * l2;
        // the shader's own bands: pavement where across <= -half + left, or across >= half - right, each only if that side has one
        const paved = (pl > 0.01 && u <= -half + pl) || (pr > 0.01 && u >= half - pr);
        bestDy = dy; bestRoad = paved ? 2 : 1;
      }
    }
    if (bestRoad) { hit.road = bestRoad; hit.y = bestDy; hit.ok = true; }
    return hit;
  }

  // ── the query ────────────────────────────────────────────────────────────
  /**
   * Re-evaluate for a body at (x, feetY, z) (canonical scene units: x, z metres, y VE units) if it moved or time passed.
   * `bodyState`: 'ground' | 'air' | 'swim'. `phase`: the Pedestrian's audioPhase. Returns the committed class.
   */
  function update(t, x, feetY, z, bodyState, phase) {
    const mdx = x - P.x, mdz = z - P.z, moved = Math.sqrt(mdx * mdx + mdz * mdz);
    if (moved > TELEPORT_M) first = true; // a place() or a station card: no hysteresis across a jump
    if (!first && moved < NEAR_REQUERY_M && t - P.t < REQUERY_S) return P.cls;
    const t0 = globalThis.performance ? performance.now() : 0;
    P.x = x; P.z = z; P.t = t;
    P.phase = phase;
    let support = 'ground', water = 0, road = 0, green = false;
    if (phase === 0) {
      const col = P.collision?.();
      if (col?.supportAt) { col.supportAt(x, z, feetY, 0.4 * P.VE, who); support = who.kind; }
      if (bodyState === 'swim') water = 2;
      else if (col?.waterAt && (support === 'ground' || support === 'tideway')) {
        const w = col.waterAt(x, z);
        if (w && w.surfaceY > who.y + 0.05 * P.VE) water = 1;
      }
      if (!water && support !== 'bridge' && support !== 'motorway') {
        roadAt(x, z, feetY);
        road = hit.road;
        if (!road) green = greenAt(x, z) > 0;
      }
    }
    P.support = support; P.water = water; P.road = road; P.green = green;
    P.raw = rawClass(phase, support, water, road, green);
    P.cls = latch.step(P.raw, x, z, t, first);
    if (!(first && pendingGrids.length)) first = false; // while the road grids are still being built the reading is provisional: no hysteresis yet
    P.evals++;
    if (globalThis.performance) { P.lastMs = performance.now() - t0; if (P.lastMs > P.maxMs) P.maxMs = P.lastMs; }
    return P.cls;
  }

  P.update = update;
  P.pump = pump;
  P.pending = () => pendingGrids.length;
  P.greenery = greenery;
  P.greenNear = greenNear;
  P.greenAt = greenAt;
  P.roadAt = (x, z, feetY) => ({ ...roadAt(x, z, feetY) });
  /** Forget the committed class (a teleport, a mode switch): the next update commits at once. */
  P.reset = () => { first = true; P.x = NaN; };
  P.latch = latch;
  P.setSources = ({ roads, ground, collision, VE } = {}) => {
    if (roads !== undefined) P.roads = roads;
    if (ground !== undefined) P.ground = ground;
    if (collision !== undefined) P.collision = collision;
    if (VE) P.VE = VE;
  };
  return P;
}

/** The one probe: main.js and modes/index.js give it sources; mode-sfx.js and the facade read it. */
export const surface = createSurfaceProbe();
