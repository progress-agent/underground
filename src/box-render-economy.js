import * as THREE from 'three';

// Box faces have axis normals and the building matrices have orthogonal
// columns. Multiplying by the instance matrix gives the same normal direction
// as its inverse transpose, up to a positive constant on each flat face.
// The standard fragment shader normalises that direction before lighting.
export function patchBoxNormals(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <defaultnormal_vertex>', `
#if defined(USE_INSTANCING) && !defined(USE_TANGENT) && !defined(USE_BATCHING)
  vec3 transformedNormal = normalMatrix * (mat3(instanceMatrix) * objectNormal);
  #ifdef FLIP_SIDED
    transformedNormal = -transformedNormal;
  #endif
#else
  #include <defaultnormal_vertex>
#endif`);
}

const prepared = new WeakSet();
export function prepareBoxFaces(geometry) {
  if (prepared.has(geometry)) return true;
  const index = geometry.index, normal = geometry.attributes.normal;
  if (!index || index.count !== 36 || !normal || normal.count !== 24) return false;
  const sides = [], bottom = [];
  for (let at = 0; at < index.count; at += 3) {
    const ids = [index.getX(at), index.getX(at + 1), index.getX(at + 2)];
    (ids.every(i => normal.getY(i) === -1) ? bottom : sides).push(...ids);
  }
  if (bottom.length !== 6) return false;
  // Retain all six faces, including their winding, for picking and shadows.
  index.array.set(sides); index.array.set(bottom, 30); index.needsUpdate = true;
  prepared.add(geometry);
  return true;
}

export function installBoxFaceCull(mesh) {
  const geometry = mesh.geometry;
  if (!prepareBoxFaces(geometry)) return;
  const before = mesh.onBeforeRender, after = mesh.onAfterRender;
  let shortened = false, start = 0, count = Infinity;
  mesh.onBeforeRender = function (renderer, scene, camera, geo, material, group) {
    before.call(this, renderer, scene, camera, geo, material, group);
    shortened = false;
    // Fitted foundations can slope. Leave them, nonstandard materials and any
    // replacement geometry complete. Master only shrinks box height, so the
    // existing full-height tile bound is conservative at every setting.
    if (geo !== geometry || geo.attributes.reservoirBase || material.side !== THREE.FrontSide || material.wireframe
      || !mesh.boundingBox || camera.position.y < mesh.boundingBox.max.y) return;
    start = geo.drawRange.start; count = geo.drawRange.count;
    if (start !== 0 || count < 36) return;
    geo.setDrawRange(0, 30); shortened = true;
  };
  mesh.onAfterRender = function (renderer, scene, camera, geo, material, group) {
    if (shortened) { geo.setDrawRange(start, count); shortened = false; }
    after.call(this, renderer, scene, camera, geo, material, group);
  };
  // Three's shadow renderer uses onBeforeShadow/onAfterShadow, so it always
  // sees the complete index. The main draw restores it before another owner.
}
