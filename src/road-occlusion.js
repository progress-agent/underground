import * as THREE from 'three';

// Private visibility query, separate from road picking. Read the current index,
// the bridge vertex deformation and the far-packet fragment mask exactly as drawn.
// Weak attribute keys cannot retain a road block after it unloads.
const riseBounds = new WeakMap();
const inverse = new THREE.Matrix4(), localRay = new THREE.Ray(), bounds = new THREE.Box3();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
const hit = new THREE.Vector3(), worldHit = new THREE.Vector3();
const roadCell=(x,z)=>Math.floor(Math.fround(x)/2000)*128+Math.floor(Math.fround(z)/2000);
function vertex(position,rise,ratio,i,out){out.fromBufferAttribute(position,i);if(rise)out.y+=rise.getX(i)*(ratio-1);}

export function roadMeshOccludes(mesh, ray, maxDistance, {ratio=1, far=false, nearCells=null, nearCount=0}={}) {
  const g=mesh.geometry, material=mesh.material, position=g?.attributes.position;
  if(!mesh.visible || !material?.visible || !position || !(maxDistance>0) || !Number.isFinite(ratio))return false;
  if(far && nearCells && Number.isFinite(maxDistance)) {
    // A straight segment wholly inside one complete near tile cannot meet a
    // visible far fragment. Avoid scanning its large packed geometry on hover.
    const x=Math.floor(Math.fround(ray.origin.x)/2000),z=Math.floor(Math.fround(ray.origin.z)/2000);
    if(x===Math.floor(Math.fround(ray.origin.x+ray.direction.x*maxDistance)/2000)
      && z===Math.floor(Math.fround(ray.origin.z+ray.direction.z*maxDistance)/2000))
      for(let i=0;i<nearCount;i++)if(Math.abs(x*128+z-nearCells[i])<.5)return false;
  }
  if(!g.boundingBox)g.computeBoundingBox();
  bounds.copy(g.boundingBox);
  const rise=g.attributes.roadRise;
  if(rise && ratio!==1) {
    let cached=riseBounds.get(rise);
    if(!cached || cached.version!==rise.version) {
      let max=0;for(let i=0;i<rise.count;i++)max=Math.max(max,Math.abs(rise.getX(i)));
      cached={version:rise.version,max};riseBounds.set(rise,cached);
    }
    const extent=cached.max*Math.abs(ratio-1);
    bounds.min.y-=extent;bounds.max.y+=extent;
  }
  inverse.copy(mesh.matrixWorld).invert();localRay.copy(ray).applyMatrix4(inverse);
  if(!localRay.intersectsBox(bounds))return false;
  const index=g.index, count=index?index.count:position.count;
  const start=Math.max(0,g.drawRange.start), end=Math.min(count,start+g.drawRange.count);
  for(let i=start;i+2<end;i+=3) {
    vertex(position,rise,ratio,index?index.getX(i):i,a);vertex(position,rise,ratio,index?index.getX(i+1):i+1,b);vertex(position,rise,ratio,index?index.getX(i+2):i+2,c);
    const point=material.side===THREE.BackSide
      ? localRay.intersectTriangle(c,b,a,true,hit)
      : localRay.intersectTriangle(a,b,c,material.side!==THREE.DoubleSide,hit);
    if(!point)continue;
    worldHit.copy(point).applyMatrix4(mesh.matrixWorld);
    if(ray.origin.distanceTo(worldHit)>=maxDistance-.001)continue;
    if(far && nearCells) {
      const cell=roadCell(worldHit.x,worldHit.z);
      let covered=false;for(let j=0;j<nearCount;j++)if(Math.abs(cell-nearCells[j])<.5){covered=true;break;}
      if(covered)continue;
    }
    return true;
  }
  return false;
}
