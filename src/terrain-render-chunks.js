import * as THREE from 'three';

const indexLayouts = new WeakMap();

/** Partition complete original triangles, retaining every vertex attribute.
 * Cells share one reordered index buffer. Canonical query/bake indices stay
 * untouched; bounds include all vertices of boundary-straddling triangles. */
export function* partitionTerrainSteps(geometry, cellSize = 8000) {
  if (!(cellSize > 0) || !Number.isFinite(cellSize)) throw Error('Invalid terrain cell size');
  const p = geometry.attributes.position, index = geometry.index;
  if (!index || geometry.groups.length) throw Error('Expected indexed single-material terrain');
  const bins = new Map(), point = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const x = Math.floor((p.getX(a) + p.getX(b) + p.getX(c)) / (3 * cellSize));
    const z = Math.floor((p.getZ(a) + p.getZ(b) + p.getZ(c)) / (3 * cellSize));
    const key = `${x},${z}`;
    let bin = bins.get(key);
    if (!bin) bins.set(key, bin = { ranges: [], count: 0, box: new THREE.Box3() });
    const last=bin.ranges.at(-1);
    if(last && last[0]+last[1]===i)last[1]+=3;else bin.ranges.push([i,3]);
    bin.count+=3;
    for (const v of [a,b,c]) bin.box.expandByPoint(point.set(p.getX(v),p.getY(v),p.getZ(v)));
    if (i % 1536 === 1533) yield;
  }
  const result = [], combined = new index.array.constructor(index.count);
  const attribute = new THREE.BufferAttribute(combined, 1);
  let offset = 0;const recipes=[];
  for (const { ranges, count, box } of bins.values()) {
    const start=offset;
    for(const [from,length]of ranges){combined.set(index.array.subarray(from,from+length),offset);offset+=length;recipes.push(from,length);}
    const g = new THREE.BufferGeometry();
    for (const [name, value] of Object.entries(geometry.attributes)) g.setAttribute(name, value);
    g.setIndex(attribute); g.setDrawRange(start, count);
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    result.push(g); yield;
  }
  indexLayouts.set(attribute,{source:index,recipes:new Uint32Array(recipes)});
  return result;
}

// Three calls onUpload after bufferData. Keep only a compact recipe in CPU
// memory, rebuilding identical bytes if a restored context needs them again.
function releaseUploadedIndex(index) {
  const {source,recipes}=indexLayouts.get(index);
  let array=index.array;
  Object.defineProperty(index,'array',{configurable:true,get(){
    if(!array){array=new source.array.constructor(source.count);let at=0;
      for(let i=0;i<recipes.length;i+=2){const start=recipes[i],count=recipes[i+1];array.set(source.array.subarray(start,start+count),at);at+=count;}
    }
    return array;
  },set(value){array=value;}});
  index.onUpload(()=>{array=null;});
}

export function partitionTerrain(geometry, cellSize = 8000) {
  const steps = partitionTerrainSteps(geometry, cellSize);
  for (;;) { const step = steps.next(); if (step.done) return step.value; }
}

/** Only WebGL submission sees the replacement list. Material owners, picking,
 * height queries and shader preparation retain the canonical objects. Adjacent
 * visible cells coalesce into one draw, including a single draw when all cells
 * are visible. Chunks never enter the world's matrix-update traversal. */
export function installTerrainRenderChunks(scene, sources, { cellSize = 8000 } = {}) {
  let entries = [];
  function* build() {
    const built = [];
    for (const source of sources.filter(Boolean)) {
      const cells = yield* partitionTerrainSteps(source.geometry, cellSize);
      if(cells.length)releaseUploadedIndex(cells[0].index);
      const ranges = cells.map(() => {
        const g = new THREE.BufferGeometry();
        for (const [name, value] of Object.entries(source.geometry.attributes)) g.setAttribute(name, value);
        g.setIndex(cells[0].index);
        const m = new THREE.Mesh(g, source.material);
        m.name = `${source.name}-render-range`;
        m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false;
        m.frustumCulled = false; m.raycast = () => {};
        return m;
      });
      built.push({ source, cells, ranges });
      yield;
    }
    // Release GPU copies of the canonical indices, keeping all CPU arrays.
    // Shared vertex attributes upload again once into their render buffers.
    for (const { source } of built) source.geometry.dispose();
    entries = built;
  }
  const work = build(); let done = false;
  const originalBefore = scene.onBeforeRender, originalAfter = scene.onAfterRender;
  const drawChildren = [], frustum = new THREE.Frustum(), projection = new THREE.Matrix4(), sphere = new THREE.Sphere();
  let originalChildren = null;
  const restore = () => { if (originalChildren) { scene.children = originalChildren; originalChildren = null; } };
  function emit(entry, start, end, slot) {
    const { source, ranges } = entry, m = ranges[slot];
    m.geometry.setDrawRange(start, end - start);
    m.material = source.material; m.matrixWorld.copy(source.matrixWorld);
    m.renderOrder = source.renderOrder; m.receiveShadow = source.receiveShadow; m.castShadow = source.castShadow;
    m.layers.mask = source.layers.mask; m.parent = scene;
    drawChildren.push(m);
  }
  scene.onBeforeRender = function(renderer, renderedScene, camera, target) {
    originalBefore.call(this, renderer, renderedScene, camera, target);
    originalChildren = scene.children; drawChildren.length = 0;
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(projection);
    for (const child of originalChildren) {
      const entry = entries.find(e => e.source === child);
      // Opaque, depth-writing terrain is order-independent. Other materials
      // retain their canonical triangle order (notably the underside).
      if (!entry || child.material.transparent || child.material.wireframe || !child.material.depthWrite) { drawChildren.push(child); continue; }
      if (!child.visible) continue;
      let start = -1, end = 0, slot = 0;
      for (const cell of entry.cells) {
        sphere.copy(cell.boundingSphere).applyMatrix4(child.matrixWorld);
        if (frustum.intersectsSphere(sphere)) {
          if (start < 0) start = cell.drawRange.start;
          end = cell.drawRange.start + cell.drawRange.count;
        } else if (start >= 0) { emit(entry, start, end, slot++); start = -1; }
      }
      if (start >= 0) emit(entry, start, end, slot);
    }
    scene.children = drawChildren;
  };
  scene.onAfterRender = function(...args) { restore(); originalAfter.apply(this, args); };
  return { get entries() { return entries; }, restore, prepare() {
    if (done) return;
    const start = performance.now();
    do { if (work.next().done) { done = true; break; } } while (performance.now() - start < 3);
  }, dispose() {
    restore(); scene.onBeforeRender = originalBefore; scene.onAfterRender = originalAfter;
    for (const { cells, ranges } of entries) {
      for (const g of cells) g.dispose();
      for (const m of ranges) m.geometry.dispose();
    }
  }, stats() { return entries.map(({source,cells}) => ({name:source.name,chunks:cells.length,triangles:source.geometry.index.count/3})); } };
}
