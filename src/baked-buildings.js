import { decodeBuildingArea,decodeBuildingAspect } from './building-record.js';
import { isBuildingMaterial, getBuildingMaterial } from './surface-geometry.js';
import { getReservoirFootDelta } from './terrain.js';
import { prepareBoxMeshBounds } from './station-buildings.js';
import { reservoirBuildingBase, fitReservoirBuildingFootprints } from './reservoir-buildings.js';
// baked-buildings.js — loads the offline-compiled building payload (UGB2, with UGB1 comparison compatibility)
//
// The counterpart to scripts/bake-surface.mjs. That compiler resolves, offline,
// every piece of work the live JSON path does on the main thread on each tile
// arrival — terrain lookup, M25 clip, river exclusion, dedup, degenerate-data
// guards, landmark suppression — and packs the result into 14-byte records.
// This module decodes them straight into InstancedMesh matrices.
//
// WHY IT EXISTS. The live path's per-tile building step is measured at 7-106ms
// (median ~46, p95 150, p99 220) and fires 362 times in a 15s flight, because
// tiles leaving UNLOAD_RADIUS are disposed and rebuilt from scratch when the
// camera returns. That recurring cost is the flying stutter. Here the whole
// city is built once and never disposed, so the mechanism that stutters is gone
// rather than made faster.
//
// Ground artwork is loaded separately by baked-ground.js. When both layers
// are baked, main.js stops the source tile loader entirely. A live selection
// or failed ground payload keeps it available as a fallback.
//
// THREE THINGS THE FORMAT GUARANTEES, each a decision rather than a detail:
//
//  1. REAL METRES, NEVER SCENE-Y. Every vertical value in the payload is real
//     metres x 10. This module multiplies by VE at build time. A payload is
//     therefore NOT invalidated by a VERTICAL_EXAGGERATION change (D-023 §5).
//     It IS invalidated by a terrain change, because base elevations were
//     sampled from the terrain mesh — see the bake script's RE-RUN WHEN.
//
//  2. TILE-RELATIVE COORDINATES. cx/cz are u16 decimetre offsets from the
//     tile's own integer minX/minZ in the directory. That is what buys 10 bytes
//     a building; it also means a record is meaningless without its directory
//     entry, so the two are decoded together and never separately.
//
//  3. ALREADY FILTERED. Nothing in the payload needs an M25 test, a river test,
//     a dedup hash or a finite-height guard. Re-applying any of them here would
//     be duplicated work on 1.2M records and would silently diverge from the
//     compiler the day one side changed.
//
// The build is INCREMENTAL and frame-budgeted. 1.2M instance matrices is a
// ~200ms hitch if written in one go, which would land in the middle of the
// cinematic intro. pump() spends a bounded slice per frame and finishes in
// well under a second of wall clock, after which nothing happens ever again.

import * as THREE from 'three';
import { bootFetch } from './boot-fetch.js'; // s21:L
import { isTouchDevice } from './touch-ui.js';
import { installBoxFaceCull } from './box-render-economy.js';

const MAGIC = 0x31424755;   // 'UGB1' little-endian
const REC_BYTES = 14;
const DIR_BYTES = 16;
const HEADER_BYTES = 12;
const ROT_COS=Float64Array.from({length:128},(_,i)=>Math.cos(i*Math.PI/256));
const ROT_SIN=Float64Array.from({length:128},(_,i)=>Math.sin(i*Math.PI/256));

export const BAKED_URL = '/data/surface/baked/buildings.bin';
// s21:L (profile A + I): the same bytes, gzip-framed at build time (vite.config.js) and served as an
// ordinary octet-stream like ground.bin, so Pages sends 8.8 MB instead of 12.8 MB. The uncompressed
// payload stays in dist as the fallback, and every check below runs on the decompressed buffer.
export const BAKED_Z_URL = '/data/surface/baked/buildings.z.bin';
const OUTLINE_PREVIEW_URL='/data/surface/baked/outline-preview/buildings.bin';
// Keep the unreviewed outline sets on their original rectangle inputs.
export function bakedAssetUrl(url=BAKED_URL,search=globalThis.location?.search||''){
  if(url!==BAKED_URL)return url;
  const q=new URLSearchParams(search);
  if(q.get('bshape')==='square')return '/data/surface/baked/buildings-square.bin';
  return ['a','b'].includes(q.get('outlines'))?OUTLINE_PREVIEW_URL:url;
}

// ─── Load ───────────────────────────────────────────────────────────────────

/**
 * Fetch and validate the baked payload.
 *
 * Validation is deliberately strict and fails loudly: a truncated or
 * wrong-version payload that decoded "mostly fine" would scatter 1.2M boxes
 * across London with no error, and the failure mode would look like a rendering
 * bug rather than a data one.
 *
 * @param {string} [url]
 * @returns {Promise<{buffer: ArrayBuffer, view: DataView, tiles: Array, buildings: number, version: number, bytes: number}>}
 */
export async function fetchBakedBuildings(url = BAKED_URL, { airportFingerprint = null } = {}) {
  const square = globalThis.location?.search && new URLSearchParams(globalThis.location.search).get('bshape') === 'square';
  url=bakedAssetUrl(url);
  const metadataUrl = new URL(square ? 'meta-square.json' : 'meta.json', new URL(url, globalThis.location?.href || 'http://localhost')).href;
  // s21:L: the payload, its metadata and (a value or a promise) the airport fingerprint arrive in
  // any order; every check runs after all of them are here, with the same rules and messages.
  const [buffer, metadataResponse, fingerprint] = await Promise.all([
    fetchPayloadBuffer(url), bootFetch(metadataUrl), airportFingerprint,
  ]);
  if (!metadataResponse.ok || (metadataResponse.headers.get('content-type') || '').includes('text/html')) {
    throw new Error('baked metadata unavailable');
  }
  const metadata = await metadataResponse.json();
  if (fingerprint && !metadata.airportSuppression) {
    throw new Error('baked airport footprint compatibility missing; rebuild required');
  }
  if (metadata.airportSuppression && metadata.airportSuppression.fingerprint !== fingerprint) {
    throw new Error('baked airport replacements unavailable or incompatible');
  }

  const payload = parseBakedBuildings(buffer);
  if (metadata.buildings !== payload.buildings || metadata.tiles !== payload.tiles.length) throw new Error('baked metadata and payload disagree');
  if (metadata.payloadSha256) {
    const digest=await globalThis.crypto.subtle.digest('SHA-256',buffer);
    const actual=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(actual!==metadata.payloadSha256) throw new Error('baked payload checksum differs from metadata');
  }
  payload.identityCentres = metadata.identityCentres || {};
  payload.airportSuppression = metadata.airportSuppression || null;
  payload.reservoirFeetVersion = metadata.terrain?.reservoirFeetVersion ?? 0;
  return payload;
}

/**
 * s21:L. The payload's bytes: the gzip-framed copy first (default URL only), then the plain file.
 * A missing, HTML (SPA fallback) or undecodable compressed answer falls through silently to the plain
 * payload, whose own failures are the ones reported.
 */
async function fetchPayloadBuffer(url) {
  if ((url === BAKED_URL || url === OUTLINE_PREVIEW_URL) && typeof DecompressionStream === 'function') {
    try {
      const zr = await bootFetch(url===BAKED_URL?BAKED_Z_URL:OUTLINE_PREVIEW_URL.replace('.bin','.z.bin'), { priority: 'low' });
      if (zr.ok && !(zr.headers.get('content-type') || '').includes('text/html')) {
        return await new Response(zr.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      }
    } catch (_) { /* fall back to the plain payload */ }
  }
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`baked payload: HTTP ${resp.status}`);
  // SPA-fallback trap, same one surface-loader.js guards: a dev server or a
  // Pages catch-all answers a missing file with index.html at HTTP 200.
  const ct = resp.headers.get('content-type') || '';
  if (ct.includes('text/html')) throw new Error('baked payload: got HTML (SPA fallback) — payload not deployed');
  return resp.arrayBuffer();
}

/**
 * Parse an already-fetched payload. Split out from the fetch so tests and the
 * verifier can drive it from a Buffer without a server.
 */
export function parseBakedBuildings(buffer) {
  if (buffer.byteLength < HEADER_BYTES) throw new Error('baked payload: shorter than its header');
  const view = new DataView(buffer);

  const magic = view.getUint32(0, true);
  if (magic !== MAGIC && magic !== 0x32424755) throw new Error(`baked payload: bad magic 0x${magic.toString(16)} (expected UGB1/UGB2)`);
  const version = view.getUint16(4, true);
  if ((version !== 1 && version !== 2) || magic !== (version===1?0x31424755:0x32424755)) throw new Error(`baked payload: format version ${version}, this build reads matching UGB1/1 or UGB2/2`);

  const tileCount = view.getUint16(6, true);
  const buildings = view.getUint32(8, true);

  const expected = HEADER_BYTES + tileCount * DIR_BYTES + buildings * (version === 1 ? 10 : REC_BYTES);
  if (buffer.byteLength !== expected) {
    throw new Error(`baked payload: ${buffer.byteLength} bytes, header implies ${expected} (${tileCount} tiles, ${buildings} buildings) — truncated or corrupt`);
  }

  const tiles = new Array(tileCount);
  for (let i = 0; i < tileCount; i++) {
    const d = HEADER_BYTES + i * DIR_BYTES;
    tiles[i] = {
      minX: view.getInt32(d, true),
      minZ: view.getInt32(d + 4, true),
      offset: view.getUint32(d + 8, true),
      count: view.getUint32(d + 12, true),
    };
  }

  let end=HEADER_BYTES+tileCount*DIR_BYTES;
  for(const t of tiles){if(t.offset!==end)throw new Error('baked payload: non-contiguous tile directory');end+=t.count*(version===1?10:REC_BYTES);}
  if(end!==buffer.byteLength)throw new Error('baked payload: directory count mismatch');
  return { buffer, view, tiles, buildings, version, bytes: buffer.byteLength, recordBytes: version === 1 ? 10 : REC_BYTES };
}

// ─── Build ──────────────────────────────────────────────────────────────────

// One box for the entire city. The live path allocates a BoxGeometry per tile
// because it disposes them per tile; nothing here is ever disposed, so 619
// identical geometries would be 619 pointless GPU buffers.
//
// Base-pivoted exactly as surface-geometry.js does it, because the D-023 height
// shader multiplies local y and expects 0..1 to run footprint-to-roof.
let sharedBoxGeo = null;
function getSharedBoxGeometry() {
  if (!sharedBoxGeo) {
    sharedBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    sharedBoxGeo.translate(0, 0.5, 0);
    sharedBoxGeo.name = 'baked-building-box';
  }
  return sharedBoxGeo;
}

/**
 * Build one tile's InstancedMesh directly from the payload.
 *
 * Matrices are written straight into instanceMatrix.array rather than through
 * Object3D + updateMatrix + setMatrixAt. For an axis-aligned box carrying only
 * scale and translation the matrix is seven non-zero terms in a zero-filled
 * buffer, so the whole Object3D round trip is avoidable — measured worth having
 * across 1.2M instances, and it is the difference between one budgeted frame
 * and several.
 *
 * Column-major layout, matching THREE.Matrix4.elements:
 *   [0]=sx  [5]=sy  [10]=sz  [12]=x [13]=y [14]=z  [15]=1
 */
export function buildBakedTile(payload, tileIndex, VE, material, suppressBuilding = null) {
  const t = payload.tiles[tileIndex];
  if (!t || t.count === 0) return null;

  const { view } = payload;
  const mesh = new THREE.InstancedMesh(getSharedBoxGeometry(), isBuildingMaterial(material) ? getBuildingMaterial() : material, t.count);
  const m = mesh.instanceMatrix.array;   // Float32Array, zero-filled

  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  let off = t.offset, placed = 0;
  const anchorCentres = [];
  for (let i = 0; i < t.count; i++, off += payload.recordBytes || 10) {
    // Decode scalars directly: allocating a record object for each of 1.27M
    // instances created garbage-collection pauses during the visible descent.
    const x=t.minX+view.getUint16(off,true)*.1,z=t.minZ+view.getUint16(off+2,true)*.1;
    const h=view.getUint16(off+4,true)*.1*VE,legacy=payload.version===1;
    const area=legacy?0:decodeBuildingArea(view.getUint16(off+6,true));
    const width=legacy?view.getUint16(off+6,true)*.1:Math.sqrt(area*decodeBuildingAspect(view.getUint16(off+10,true)));
    const depth=legacy?width:area/width,angle=legacy?0:view.getUint16(off+12,true);
    const c=(angle&511)?Math.cos(angle*Math.PI/131072):ROT_COS[angle>>>9];
    const s=(angle&511)?Math.sin(angle*Math.PI/131072):ROT_SIN[angle>>>9];
    const identity = payload.identityCentres?.[off];
    const sourceX = identity ? identity[0] : x, sourceZ = identity ? identity[1] : z;
    const y = reservoirBuildingBase(sourceX,sourceZ,view.getInt16(off+8,true)*.1*VE + (payload.reservoirFeetVersion ? 0 : getReservoirFootDelta(sourceX,sourceZ)));

    // Only needed for older, unsuppressed payloads. New compiled payloads
    // already contain the shared source-footprint exclusion.
    if (suppressBuilding?.({x:sourceX,z:sourceZ})) continue;
    // Sparse source identities also survive payload release for the late bank
    // anchor. Its centre datum must remain the one used by the live square.
    if (identity) anchorCentres.push(placed, Math.fround(sourceX), Math.fround(sourceZ));
    const o = placed++ * 16;
    m[o] = width*c; m[o+2] = width*s;
    m[o + 5] = h;
    m[o+8] = -depth*s; m[o + 10] = depth*c;
    m[o + 12] = x;
    m[o + 13] = y;
    m[o + 14] = z;
    m[o + 15] = 1;

    // Track extents as we go. The alternative is InstancedMesh's own lazy
    // computeBoundingSphere(), which walks all 1.2M matrices again on the first
    // frame they are frustum-tested — a hitch outside any budget we set here.
    const hx = Math.sqrt(width*width+depth*depth)*.5;
    if (x - hx < minX) minX = x - hx;
    if (x + hx > maxX) maxX = x + hx;
    if (z - hx < minZ) minZ = z - hx;
    if (z + hx > maxZ) maxZ = z + hx;
    if (y < minY) minY = y;
    if (y + h > maxY) maxY = y + h;
  }

  mesh.count = placed;
  if (anchorCentres.length) mesh.userData.reservoirAnchorCentres = new Float32Array(anchorCentres);
  if (!placed) { mesh.dispose(); return null; }
  mesh.instanceMatrix.needsUpdate = true;

  // Bounds from the AABB we just accumulated. Conservative (a sphere around the
  // box, not the minimal sphere) which is the safe direction: it can cost a
  // frustum test, never a missing building.
  //
  // NOTE the same caveat D-023 records for the live path: these bounds encode
  // UNSCALED height, so the height shader may only scale DOWN. Raising the
  // slider cap above 1.0 means inflating maxY here too.
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
  const dx = maxX - cx, dy = maxY - cy, dz = maxZ - cz;
  mesh.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(cx, cy, cz),
    Math.sqrt(dx * dx + dy * dy + dz * dz),
  );
  mesh.boundingBox = new THREE.Box3(
    new THREE.Vector3(minX, minY, minZ),
    new THREE.Vector3(maxX, maxY, maxZ),
  );

  mesh.name = `baked-buildings-${tileIndex}`;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  fitReservoirBuildingFootprints(mesh);
  if (!isTouchDevice()) installBoxFaceCull(mesh);
  return mesh;
}

/**
 * s21:L (hook 1 for lane V). The extent of every tile's records, [minX, minZ, maxX, maxZ] in scene metres: one pass
 * over the payload (about 10 ms), made only when an `origin` order or a completeRadius is asked for.
 */
export function tileExtents(payload) {
  const { view, tiles } = payload;
  return tiles.map((t) => {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity, off = t.offset;
    for (let i = 0; i < t.count; i++, off += payload.recordBytes || 10) {
      const x = t.minX + view.getUint16(off, true) * 0.1;
      const z = t.minZ + view.getUint16(off + 2, true) * 0.1;
      const legacy=payload.version===1,area=legacy?0:decodeBuildingArea(view.getUint16(off+6,true));
      const ratio=legacy?1:decodeBuildingAspect(view.getUint16(off+10,true));
      const side=legacy?view.getUint16(off+6,true)*.1:0;
      const hx=legacy?side*Math.SQRT1_2:Math.sqrt(area*(ratio+1/ratio))*.5;
      if (x - hx < minX) minX = x - hx;
      if (x + hx > maxX) maxX = x + hx;
      if (z - hx < minZ) minZ = z - hx;
      if (z + hx > maxZ) maxZ = z + hx;
    }
    return t.count ? [minX, minZ, maxX, maxZ] : [t.minX, t.minZ, t.minX, t.minZ];
  });
}

/** Distance from (x, z) to an extent rectangle (0 inside it). */
export function distanceToExtent(extent, x, z) {
  const dx = Math.max(extent[0] - x, 0, x - extent[2]);
  const dz = Math.max(extent[1] - z, 0, z - extent[3]);
  return Math.hypot(dx, dz);
}

/** A tile order from options: `order` (a permutation of tile indices) or `origin` ({x, z}, nearest first); else index order. */
export function resolveTileOrder(payload, { order = null, origin = null } = {}, extents = null) {
  const n = payload.tiles.length;
  if (Array.isArray(order) || ArrayBuffer.isView(order)) {
    const seen = new Uint8Array(n);
    let ok = order.length === n;
    for (let i = 0; ok && i < order.length; i++) { const k = order[i]; if (!Number.isInteger(k) || k < 0 || k >= n || seen[k]) ok = false; else seen[k] = 1; }
    if (ok) return Array.from(order);
    console.warn('[baked-buildings] tile order is not a permutation of the tiles; using index order');
    return null;
  }
  if (origin && Number.isFinite(origin.x) && Number.isFinite(origin.z)) {
    const ex = extents || tileExtents(payload);
    const d = ex.map((e) => distanceToExtent(e, origin.x, origin.z));
    return Array.from({ length: n }, (_, i) => i).sort((a, b) => d[a] - d[b] || a - b);
  }
  return null;
}

/**
 * Frame-budgeted builder over the whole payload.
 *
 * @param {object}   payload   from fetchBakedBuildings / parseBakedBuildings
 * @param {object}   opts
 * @param {number}   opts.VE         vertical exaggeration to apply at build time
 * @param {THREE.Material} opts.material  shared building material (carries the D-023 uniform)
 * @param {Function} opts.onMesh     (mesh) => void, called per completed tile
 * @param {number[]} [opts.order]    s21:L: tile indices in the order to build them (a permutation); default index order
 * @param {{x:number,z:number}} [opts.origin]  s21:L: build nearest-first from this point (used when no `order`)
 * @returns {{pump: Function, isDone: Function, stats: Function, completeRadius: Function}}
 */
export function createBakedBuildingBuilder(payload, { VE, material, onMesh, suppressBuilding = null, order = null, origin = null, releasePayload = false, preparePickingBounds = false }) {
  let next = 0;
  let placed = 0;
  let meshes = 0;
  let elapsedMs = 0;
  let extents = null;
  const getExtents = () => (extents ||= tileExtents(payload));
  // The default (no order, no origin) is the original loop over tiles 0..n-1, with no extents computed.
  const sequence = resolveTileOrder(payload, { order, origin }, !order && origin ? getExtents() : null);
  const built = new Uint8Array(payload.tiles.length);
  const tileAt = (n) => (sequence ? sequence[n] : n);

  return {
    /**
     * Build tiles until the budget is spent. Returns true when everything is
     * resident. Budget is checked per tile, so one very large tile can overrun
     * it; tiles average ~2000 instances and the largest is nowhere near a frame.
     */
    pump(budgetMs = 6) {
      if (next >= payload.tiles.length) return true;
      const t0 = performance.now();
      while (next < payload.tiles.length && performance.now() - t0 < budgetMs) {
        const index = tileAt(next);
        const mesh = buildBakedTile(payload, index, VE, material, suppressBuilding);
        if (mesh) {
          // Picking/label bounds are another full matrix walk. Charge it to
          // this tile's build slice, rather than a second upload slice or
          // the first surface-label frame during the watched descent.
          if (preparePickingBounds) prepareBoxMeshBounds(mesh);
          placed += mesh.count;
          meshes++;
          onMesh(mesh);
        }
        built[index] = 1;
        next++;
      }
      if (next >= payload.tiles.length && releasePayload) { payload.buffer = null; payload.view = null; payload.identityCentres = null; }
      elapsedMs += performance.now() - t0;
      return next >= payload.tiles.length;
    },
    isDone: () => next >= payload.tiles.length,
    /**
     * s21:L (hook 1): the radius about `origin` within which every tile is built: the distance to the nearest tile
     * still to build (Infinity once all are built).
     */
    completeRadius(at) {
      if (next >= payload.tiles.length) return Infinity;
      const ex = getExtents();
      let best = Infinity;
      for (let i = 0; i < ex.length; i++) {
        if (built[i]) continue;
        const d = distanceToExtent(ex[i], at.x, at.z);
        if (d < best) best = d;
      }
      return best;
    },
    stats: () => ({
      tilesBuilt: next,
      tilesTotal: payload.tiles.length,
      meshes,
      buildings: placed,
      buildingsTotal: payload.buildings,
      buildMs: Math.round(elapsedMs),
    }),
  };
}
