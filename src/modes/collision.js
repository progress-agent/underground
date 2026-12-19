// collision.js: world collision service for the solid conveyance modes
// (sprint 23Sep26w, D-037, lane A1). Pedestrian, Drone and Balloon collide
// with buildings; Deity never calls this and stays passable.
//
// ─── API ────────────────────────────────────────────────────────────────────
//
//   const collision = createCollisionService({
//     getBuildingMeshes,   // () => iterable of building InstancedMeshes (live or baked)
//     getHeightScale,      // () => building height uniform (1 / Master since D-039: true height)
//     getGroundY,          // (x, z) => canonical terrain Y, or null off the mesh
//     getWaterSurfaceY,    // (x, z) => canonical water-top Y where there is water, else null
//     isSubmerged,         // (x, y, z) => boolean, the shared inside-water predicate
//     cellSize = 32,       // metres per spatial-grid cell
//   });
//
//   collision.sync()                           pick up added / removed tile meshes (cheap; call per frame)
//   collision.buildingsNear(x, z, r, out?)     boxes whose footprint lies within r: [{minX,maxX,minZ,maxZ,baseY,roofY}]
//   collision.containsBuildingAt(x, y, z)     actual rectangle and height, excluding broad-bound air
//   collision.roofHeightAt(x, z)               highest roof Y of a building covering (x, z), or null
//   collision.groundHeightAt(x, z)             terrain Y, or null
//   collision.standHeightAt(x, z, feetY?)      what a body can stand on: the highest roof at or
//                                              below feetY (+ step) else ground. Walkable roofs.
//   collision.waterAt(x, z)                    { surfaceY, bedY } where the Thames / a dock is, else null
//   collision.isInWater(x, y, z)               the shared submerged predicate
//   collision.moveAndSlide(pos, delta, body)   2D footprint collision with facade sliding (below)
//   collision.stats()                          { meshes, indexedMeshes, indexedBuildings }
//
//   moveAndSlide(pos, delta, { radius = 0.4, height = 1.8*5, step = 0.4*5 })
//     pos    {x, y, z} feet position, canonical scene units. NOT mutated.
//     delta  {x, y, z} desired displacement this frame.
//     Returns { x, y, z, hit, normalX, normalZ }: the allowed end position and,
//     when a facade stopped part of the motion, the last facade's outward
//     normal. Only X/Z are resolved; y is simply pos.y + delta.y (vertical is
//     the mode's business, using standHeightAt / roofHeightAt).
//     A building blocks a body when its footprint (expanded by radius) contains
//     the body AND the body's vertical span [y, y + height] overlaps
//     [baseY, roofY - step]. So a body at roof level walks across the roof, a
//     body slightly below a kerb-high roof steps onto it, and a body already
//     inside a footprint (spawned there, or Deity left it there) is never
//     trapped: boxes it starts inside are ignored for that move.
//
// ─── UNITS ──────────────────────────────────────────────────────────────────
//
//   Everything is canonical scene space (vertical-scale.js contract): X/Z are
//   real metres, Y is VE5 scene units (5 per real metre). Master rescales only
//   the camera display, never this data, so collision is correct at every
//   Master value. Roof heights follow the building height uniform through
//   getHeightScale() (roofY = baseY + authoredHeight * scale, exactly what the
//   building shader draws); since D-039 that uniform is 1 / Master, so every
//   roof stands at its true height above the stretched ground.
//
// ─── DATA ───────────────────────────────────────────────────────────────────
//
//   Buildings are read straight from the instance matrices both render paths
//   write (baked-buildings.js and surface-geometry.js): an axis-aligned,
//   base-pivoted box, [0]=side [5]=height [10]=side [12..14]=x,y,z. That makes
//   the service path-agnostic and needs no second copy of the payload. Each
//   tile mesh is indexed lazily into its own CSR grid the first time a query
//   touches its bounds, so only the neighbourhood the player is in costs
//   anything, and Deity (which never queries) costs nothing at all.
//
//   D-023 CAVEAT: about 85% of building heights are the fabricated 10m OSM
//   fallback (12% are 6.4m). Walkable roofs are therefore mostly a uniform
//   roofscape, not the real skyline. Landmark models and airport buildings are
//   separate groups and are not solid yet. Since sprint 14Oct26w (lane S, D-053
//   item 8) the 41 Thames bridges, the M25's two Thames crossings and the
//   station buildings are solid too, through src/modes/solids.js (below).

// ── s14:S ──
import { createSolidWorld } from './solids.js';

// ─── SOLIDS (sprint 14Oct26w, lane S) ───────────────────────────────────────
//
//   collision.setSolidSources({ bridges, motorway, stationBuildings })
//       Three getters, each returning the current source or null: the bridges group
//       (userData.registry), the motorway group (userData.roadPaths) and
//       { index, meshes, VE } for the station buildings. Called once from main.js.
//   moveAndSlide / standHeightAt   now also resolve against bridge decks (walkable, with a
//       1-in-6 approach ramp at each end), parapets, piers, towers, the motorway crossings
//       and station-building footprints, with no change to any caller. Map boxes that stand
//       across a deck or ramp are not solid to a body in that corridor (feet at or above the
//       slab's underside less a step); below the deck they are as before.
//   collision.ceilingAt(x, z, feetY)     the lowest deck / tower underside above feetY, or null
//   collision.segmentHitsSolids(from, to)  { x, y, z } pair -> first hit fraction in [1e-6, 1]
//       over the DRAWN new solids (not ramps or parapets), or null. For the camera's line of sight.
//   collision.onStationRoof(x, z, feetY) true when the feet are at a station roof's level over (or 0.5 m of) its footprint
//   collision.solidStats()               { version, bridges, decks, ramps, parapets, piers, towers,
//       motorwaySegments, stations, ribbons, prisms, errors, buildMs }
//   roofHeightAt and buildingsNear are unchanged: they read only the map boxes.
// ── /s14:S ──

const DEFAULT_CELL = 32;
const EPS = 1e-3;
const MAX_SUBSTEPS = 64;
const NEG_SOLID = -1e8; // s14:S: solids.js returns NEG (-1e9) when it has nothing to stand on

export function createCollisionService({
  getBuildingMeshes = () => [],
  getHeightScale = () => 1,
  getGroundY = () => null,
  getWaterSurfaceY = () => null,
  isSubmerged = () => false,
  cellSize = DEFAULT_CELL,
  VE = 5, // s14:S
} = {}) {
  /** @type {WeakMap<object, object>} mesh -> entry */
  const entries = new WeakMap();
  let current = [];          // entries for the meshes present at the last sync
  let stampCounter = 1;
  let indexedBuildings = 0;
  // ── s14:S ──
  const solidWorld = createSolidWorld({ getGroundY: (x, z) => getGroundY(x, z), getWaterSurfaceY: (x, z) => getWaterSurfaceY(x, z),
    getHeightScale: () => getHeightScale(), VE });
  const corridor = [];
  const slideQ = { x: 0, z: 0 };
  // ── /s14:S ──

  function makeEntry(mesh) {
    const count = mesh.count | 0;
    const m = mesh.instanceMatrix?.array;
    if (!m || count <= 0) return null;
    // Bounds: trust the baked mesh's own AABB; compute for live tiles.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const bb = mesh.boundingBox;
    if (bb && Number.isFinite(bb.min?.x)) {
      minX = bb.min.x; maxX = bb.max.x; minZ = bb.min.z; maxZ = bb.max.z;
    } else {
      for (let i = 0; i < count; i++) {
        const o = i * 16, h = Math.hypot(m[o],m[o+2],m[o+8],m[o+10]) * 0.5;
        minX = Math.min(minX, m[o + 12] - h); maxX = Math.max(maxX, m[o + 12] + h);
        minZ = Math.min(minZ, m[o + 14] - h); maxZ = Math.max(maxZ, m[o + 14] + h);
      }
    }
    return { mesh, count, minX, maxX, minZ, maxZ, grid: null };
  }

  function indexEntry(e) {
    const m = e.mesh.instanceMatrix.array, n = e.count;
    const boxes = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const o = i * 16, b = i * 6, h = (Math.abs(m[o])+Math.abs(m[o+8]))*.5, hz=(Math.abs(m[o+2])+Math.abs(m[o+10]))*.5;
      boxes[b] = m[o + 12] - h; boxes[b + 1] = m[o + 12] + h;
      boxes[b + 2] = m[o + 14] - hz; boxes[b + 3] = m[o + 14] + hz;
      boxes[b + 4] = m[o + 13]; boxes[b + 5] = m[o + 5];
    }
    const cols = Math.max(1, Math.ceil((e.maxX - e.minX) / cellSize) + 1);
    const rows = Math.max(1, Math.ceil((e.maxZ - e.minZ) / cellSize) + 1);
    const counts = new Uint32Array(cols * rows + 1);
    const cellRange = (b, fn) => {
      const c0 = Math.max(0, Math.floor((boxes[b] - e.minX) / cellSize));
      const c1 = Math.min(cols - 1, Math.floor((boxes[b + 1] - e.minX) / cellSize));
      const r0 = Math.max(0, Math.floor((boxes[b + 2] - e.minZ) / cellSize));
      const r1 = Math.min(rows - 1, Math.floor((boxes[b + 3] - e.minZ) / cellSize));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) fn(r * cols + c);
    };
    for (let i = 0; i < n; i++) cellRange(i * 6, cell => { counts[cell + 1]++; });
    for (let k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
    const items = new Uint32Array(counts[counts.length - 1]);
    const fill = counts.slice(0, cols * rows);
    for (let i = 0; i < n; i++) cellRange(i * 6, cell => { items[fill[cell]++] = i; });
    e.grid = { boxes, cols, rows, start: counts, items, stamp: new Uint32Array(n) };
    indexedBuildings += n;
  }

  function sync() {
    const next = [];
    for (const mesh of getBuildingMeshes() || []) {
      if (!mesh || !mesh.isInstancedMesh && !mesh.instanceMatrix) continue;
      let e = entries.get(mesh);
      if (!e || e.count !== (mesh.count | 0)) {
        if (e?.grid) indexedBuildings -= e.count;
        e = makeEntry(mesh);
        if (!e) continue;
        entries.set(mesh, e);
      }
      next.push(e);
    }
    current = next;
    return current.length;
  }

  // A deferred bank can move an already indexed map box. Refresh only that
  // tile's snapshot; ordinary per-frame sync retains its cheap identity check.
  function invalidateBuilding(mesh) {
    const e=entries.get(mesh);if(!e)return false;
    if(e.grid)indexedBuildings-=e.count;
    entries.delete(mesh);sync();return true;
  }

  /**
   * Visit every building whose footprint overlaps the AABB [x0,x1]x[z0,z1].
   * fn(minX, maxX, minZ, maxZ, baseY, roofY) returning true stops the walk.
   */
  function forEachBuilding(x0, x1, z0, z1, fn) {
    if (!current.length) sync();
    const scale = getHeightScale();
    const stamp = stampCounter++;
    for (const e of current) {
      if (e.maxX < x0 || e.minX > x1 || e.maxZ < z0 || e.minZ > z1) continue;
      if (!e.grid) indexEntry(e);
      const g = e.grid;
      const c0 = Math.max(0, Math.floor((x0 - e.minX) / cellSize));
      const c1 = Math.min(g.cols - 1, Math.floor((x1 - e.minX) / cellSize));
      const r0 = Math.max(0, Math.floor((z0 - e.minZ) / cellSize));
      const r1 = Math.min(g.rows - 1, Math.floor((z1 - e.minZ) / cellSize));
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const cell = r * g.cols + c;
          for (let k = g.start[cell], end = g.start[cell + 1]; k < end; k++) {
            const i = g.items[k];
            if (g.stamp[i] === stamp) continue;
            g.stamp[i] = stamp;
            const b = i * 6;
            if (g.boxes[b + 1] < x0 || g.boxes[b] > x1 || g.boxes[b + 3] < z0 || g.boxes[b + 2] > z1) continue;
            if (fn(g.boxes[b], g.boxes[b + 1], g.boxes[b + 2], g.boxes[b + 3],
              g.boxes[b + 4], g.boxes[b + 4] + g.boxes[b + 5] * scale, e.mesh.instanceMatrix.array, i*16)) return;
          }
        }
      }
    }
  }

  function buildingsNear(x, z, r, out = []) {
    out.length = 0;
    forEachBuilding(x - r, x + r, z - r, z + r, (minX, maxX, minZ, maxZ, baseY, roofY) => {
      out.push({ minX, maxX, minZ, maxZ, baseY, roofY });
    });
    return out;
  }

  function covers(a,o,x,z) {
    const dx=x-a[o+12],dz=z-a[o+14],w=Math.hypot(a[o],a[o+2]),d=Math.hypot(a[o+8],a[o+10]);
    return Math.abs(dx*a[o]/w+dz*a[o+2]/w)<=w/2+1e-6 && Math.abs(dx*a[o+8]/d+dz*a[o+10]/d)<=d/2+1e-6;
  }

  function roofHeightAt(x, z) {
    let best = null;
    forEachBuilding(x, x, z, z, (minX, maxX, minZ, maxZ, baseY, roofY,a,o) => {
      if (!covers(a,o,x,z)) return;
      if (best === null || roofY > best) best = roofY;
    });
    return best;
  }

  /** Narrow-phase containment for readers whose broad bounds include air beside rotated walls. */
  function containsBuildingAt(x, y, z) {
    let inside = false;
    forEachBuilding(x, x, z, z, (minX, maxX, minZ, maxZ, baseY, roofY, a, o) => {
      if (y > baseY && y < roofY && covers(a, o, x, z)) { inside = true; return true; }
    });
    return inside;
  }

  function groundHeightAt(x, z) {
    const y = getGroundY(x, z);
    return Number.isFinite(y) ? y : null;
  }

  const solidWho = { layer: '' };
  function standHeightAt(x, z, feetY = Infinity, step = 2, who = null) {
    let best = groundHeightAt(x, z);
    if (who) who.kind = 'ground';
    // ── s14:S ── a map box that stands across the deck or ramp the body is on is not a roof to it
    solidWorld.update();
    const onSlab = solidWorld.corridorsAt(x, z, feetY, step, corridor).length > 0;
    forEachBuilding(x, x, z, z, (minX, maxX, minZ, maxZ, baseY, roofY,a,o) => {
      if (!covers(a,o,x,z)) return;
      if (onSlab && solidWorld.boxTouches(corridor, minX, maxX, minZ, maxZ, a, o)) return;
      if (roofY <= feetY + step && (best === null || roofY > best)) { best = roofY; if (who) who.kind = 'roof'; }
    });
    const solid = solidWorld.standOn(x, z, feetY, step, who ? solidWho : null);
    if (solid > NEG_SOLID && (best === null || solid > best)) { best = solid; if (who) who.kind = solidWho.layer; }
    // ── /s14:S ──
    return best;
  }

  function waterAt(x, z) {
    const surfaceY = getWaterSurfaceY(x, z);
    if (!Number.isFinite(surfaceY)) return null;
    return { surfaceY, bedY: groundHeightAt(x, z) };
  }

  function moveAndSlide(pos, delta, { radius = 0.4, height = 9, step = 2 } = {}) {
    let x = pos.x, z = pos.z;
    const y = pos.y + (delta.y || 0);
    const feet = Math.min(pos.y, y), head = Math.max(pos.y, y) + height;
    const dx = delta.x || 0, dz = delta.z || 0;
    const len = Math.hypot(dx, dz);
    const res = { x, y, z, hit: false, normalX: 0, normalZ: 0 };
    if (len === 0) return res;
    // Gather candidates once over the swept, radius-expanded AABB.
    const pad = radius + EPS;
    // Sliding on a rotated wall can leave the straight move's axis-aligned
    // swept rectangle. Every valid slide still travels at most the requested
    // distance, so query its full reach (plus substep epsilon), once.
    const reach=len+pad+.1;
    const sx0=x-reach,sx1=x+reach,sz0=z-reach,sz1=z+reach;
    // ── s14:S ── the corridor carve (map boxes across a deck or ramp are not solid to a body on it),
    // then the new solids: oriented blocked rectangles and station prisms.
    solidWorld.update();
    const onSlab = solidWorld.corridorsAt(x, z, feet, step, corridor).length > 0;
    // ── /s14:S ──
    const cand = [], oriented = [];
    forEachBuilding(sx0, sx1, sz0, sz1,
      (minX, maxX, minZ, maxZ, baseY, roofY,a,o) => {
        if (head <= baseY || feet >= roofY - step) return; // passes over / under
        if (onSlab && solidWorld.boxTouches(corridor, minX, maxX, minZ, maxZ, a, o)) return; // s14:S
        if(a[o+2] || a[o+8] || a[o]!==a[o+10]) {
          const w=Math.hypot(a[o],a[o+2]),d=Math.hypot(a[o+8],a[o+10]),ux=a[o]/w,uz=a[o+2]/w;
          const px=(x-a[o+12])*ux+(z-a[o+14])*uz,pz=-(x-a[o+12])*uz+(z-a[o+14])*ux;
          if(Math.abs(px)<w/2+radius && Math.abs(pz)<d/2+radius)return;
          oriented.push(a[o+12],a[o+14],ux,uz,-w/2-radius,w/2+radius,-d/2-radius,d/2+radius);
          return;
        }
        const ex0 = minX - radius, ex1 = maxX + radius, ez0 = minZ - radius, ez1 = maxZ + radius;
        // Already inside at the start: never trap the body.
        if (x > ex0 && x < ex1 && z > ez0 && z < ez1) return;
        cand.push(ex0, ex1, ez0, ez1);
      });
    // ── s14:S ──
    const sol = solidWorld.gatherFor(sx0, sx1, sz0, sz1, x, z, radius, feet, head, step);
    for(let i=0;i<oriented.length;i++) sol.rects.push(oriented[i]);
    const hasSolids = sol.rects.length > 0 || sol.prisms.length > 0;
    // ── /s14:S ──
    if (!cand.length && !hasSolids) { res.x = x + dx; res.z = z + dz; return res; }
    const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(len / Math.max(radius, 0.5))));
    const sx = dx / steps, sz = dz / steps;
    for (let s = 0; s < steps; s++) {
      const px = x, pz = z; // s14:S
      // Axis-separated resolution: every footprint is axis-aligned, so this
      // is exact and yields a natural slide along the facade.
      if (sx !== 0) {
        let nx = x + sx;
        for (let k = 0; k < cand.length; k += 4) {
          if (nx > cand[k] && nx < cand[k + 1] && z > cand[k + 2] && z < cand[k + 3]) {
            nx = sx > 0 ? cand[k] - EPS : cand[k + 1] + EPS;
            res.hit = true; res.normalX = sx > 0 ? -1 : 1; res.normalZ = 0;
          }
        }
        x = nx;
      }
      if (sz !== 0) {
        let nz = z + sz;
        for (let k = 0; k < cand.length; k += 4) {
          if (x > cand[k] && x < cand[k + 1] && nz > cand[k + 2] && nz < cand[k + 3]) {
            nz = sz > 0 ? cand[k + 2] - EPS : cand[k + 3] + EPS;
            res.hit = true; res.normalX = 0; res.normalZ = sz > 0 ? -1 : 1;
          }
        }
        z = nz;
      }
      // ── s14:S ── the new solids resolve after the boxes; a box the result now penetrates (and the
      // substep did not start inside) sends the body back to where the substep began.
      if (hasSolids) {
        slideQ.x = x; slideQ.z = z;
        solidWorld.resolveSubstep(px, pz, slideQ, radius, res);
        if (slideQ.x !== x || slideQ.z !== z) {
          x = slideQ.x; z = slideQ.z;
          for (let k = 0; k < cand.length; k += 4) {
            if (x > cand[k] && x < cand[k + 1] && z > cand[k + 2] && z < cand[k + 3]
              && !(px > cand[k] && px < cand[k + 1] && pz > cand[k + 2] && pz < cand[k + 3])) { x = px; z = pz; break; }
          }
        }
        // A later rotated wall can push the result back into an earlier one
        // where OSM building parts overlap. Keep the previous valid substep
        // rather than leaving the body inside that union of footprints.
        for(let k=0;k<oriented.length;k+=8){
          const ox=x-oriented[k],oz=z-oriented[k+1],ux=oriented[k+2],uz=oriented[k+3];
          const u=ox*ux+oz*uz,v=-ox*uz+oz*ux;
          if(u>oriented[k+4]+EPS*.1&&u<oriented[k+5]-EPS*.1&&v>oriented[k+6]+EPS*.1&&v<oriented[k+7]-EPS*.1){x=px;z=pz;res.hit=true;break;}
        }
      }
      // ── /s14:S ──
    }
    res.x = x; res.z = z;
    return res;
  }

  // ── s14:P ── line of sight (D-053 item 3: "line of sight in collision.js"): can a camera at `to` see a point at
  // `from`? The over-the-shoulder camera pulls in rather than sit behind a facade. Canonical points {x, y, z}.
  // Tests the instanced boxes (expanded by `pad` metres on X/Z and `padY` canonical units on Y) and the ground
  // (`padY` above the terrain), then `extraSegmentHit(from, to)`: a function variable that defaults to "no hit";
  // lane S supplies its solids' segment test (bridges, station buildings) through setExtraSegmentHit, and the
  // integrator wires the two. A box that contains `from` is ignored, as moveAndSlide never traps a body.
  let extraSegmentHit = () => false;
  function setExtraSegmentHit(fn) { extraSegmentHit = typeof fn === 'function' ? fn : () => false; }
  const losTo = { x: 0, y: 0, z: 0 };

  /** Entry fraction of the segment f + t d into the box, or Infinity. A box containing f is Infinity. */
  function segmentBoxEntry(fx, fy, fz, dx, dy, dz, x0, x1, y0, y1, z0, z1) {
    if (fx >= x0 && fx <= x1 && fy >= y0 && fy <= y1 && fz >= z0 && fz <= z1) return Infinity;
    let tmin = 0, tmax = 1;
    for (let axis = 0; axis < 3; axis++) {
      const f = axis === 0 ? fx : axis === 1 ? fy : fz, d = axis === 0 ? dx : axis === 1 ? dy : dz;
      const lo = axis === 0 ? x0 : axis === 1 ? y0 : z0, hi = axis === 0 ? x1 : axis === 1 ? y1 : z1;
      if (Math.abs(d) < 1e-12) { if (f < lo || f > hi) return Infinity; continue; }
      let a = (lo - f) / d, b = (hi - f) / d;
      if (a > b) { const t = a; a = b; b = t; }
      if (a > tmin) tmin = a;
      if (b < tmax) tmax = b;
      if (tmin > tmax) return Infinity;
    }
    return tmin;
  }

  function lineOfSight(from, to, { pad = 0.25, padY = pad * 5 } = {}) {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    let t = 1, what = null;
    // the boxes
    forEachBuilding(Math.min(from.x, to.x) - pad, Math.max(from.x, to.x) + pad,
      Math.min(from.z, to.z) - pad, Math.max(from.z, to.z) + pad,
      (minX, maxX, minZ, maxZ, baseY, roofY,a,o) => {
        if(a[o+2] || a[o+8]) {
          const w=Math.hypot(a[o],a[o+2]),d=Math.hypot(a[o+8],a[o+10]),ux=a[o]/w,uz=a[o+2]/w;
          const fx=from.x-a[o+12],fz=from.z-a[o+14];
          const e=segmentBoxEntry(fx*ux+fz*uz,from.y,-fx*uz+fz*ux,dx*ux+dz*uz,dy,-dx*uz+dz*ux,
            -w/2-pad,w/2+pad,baseY-padY,roofY+padY,-d/2-pad,d/2+pad);
          if(e<t){t=e;what='box';} return;
        }
        const e = segmentBoxEntry(from.x, from.y, from.z, dx, dy, dz,
          minX - pad, maxX + pad, baseY - padY, roofY + padY, minZ - pad, maxZ + pad);
        if (e < t) { t = e; what = 'box'; }
      });
    // the ground: the first crossing of the segment down through (terrain + padY)
    const hl = Math.hypot(dx, dz);
    const n = Math.min(48, Math.max(4, Math.ceil(hl / 2)));
    let hasPrev = false, pu = 0, pv = 0; // s16:R: scalars, no { u, v } allocated per sample
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      if (u >= t) break;
      const g = getGroundY(from.x + dx * u, from.z + dz * u);
      if (!Number.isFinite(g)) { hasPrev = false; continue; } // s16:R
      const v = from.y + dy * u - g - padY;
      if (hasPrev && pv > 0 && v <= 0) { // s16:R
        const u0 = pu + (u - pu) * (pv / (pv - v)); // s16:R
        if (u0 < t) { t = u0; what = 'ground'; }
        break;
      }
      hasPrev = true; pu = u; pv = v; // s16:R
    }
    // anything else (lane S's bridges and station buildings), a hit fraction or a plain yes
    const hit = extraSegmentHit(from, to);
    if (typeof hit === 'number' && Number.isFinite(hit) && hit >= 0 && hit <= 1) {
      if (hit < t) { t = hit; what = 'extra'; }
    } else if (hit === true) {
      let lo = 0, hi = Math.min(1, t);
      for (let k = 0; k < 10; k++) {
        const mid = (lo + hi) / 2;
        losTo.x = from.x + dx * mid; losTo.y = from.y + dy * mid; losTo.z = from.z + dz * mid;
        if (extraSegmentHit(from, losTo) === true) hi = mid; else lo = mid;
      }
      if (hi < t) { t = hi; what = 'extra'; }
    }
    const clear = what === null;
    if (clear) t = 1;
    return { clear, t, x: from.x + dx * t, y: from.y + dy * t, z: from.z + dz * t, what };
  }
  // ── /s14:P ──

  return {
    // ── s14:S ──
    setSolidSources: (sources) => solidWorld.setSources(sources || {}),
    ceilingAt: (x, z, feetY) => { solidWorld.update(); return solidWorld.ceilingAt(x, z, feetY); },
    segmentHitsSolids: (a, b) => { solidWorld.update(); return solidWorld.segmentHits(a.x, a.y, a.z, b.x, b.y, b.z); },
    onStationRoof: (x, z, feetY) => { solidWorld.update(); return solidWorld.onStationRoof(x, z, feetY); },
    solidStats: () => solidWorld.stats(),
    // ── /s14:S ──
    sync,
    invalidateBuilding,
    buildingsNear,
    roofHeightAt,
    containsBuildingAt,
    groundHeightAt,
    standHeightAt,
    // ── audio:F ── what a body at (x, z) stands on: standHeightAt's own answer plus which support won (out.kind: 'ground' | 'roof'
    // | 'bridge' | 'motorway' | 'station' | 'tideway' | 'outline'); out.y is the height. Heights are unchanged.
    supportAt(x, z, feetY, step, out) { out.y = standHeightAt(x, z, feetY, step, out); return out; },
    // ── /audio:F ──
    waterAt,
    isInWater: (x, y, z) => !!isSubmerged(x, y, z),
    moveAndSlide,
    // ── s14:P ──
    lineOfSight, setExtraSegmentHit,
    // ── /s14:P ──
    stats: () => ({
      meshes: current.length,
      indexedMeshes: current.filter(e => e.grid).length,
      indexedBuildings,
    }),
  };
}
