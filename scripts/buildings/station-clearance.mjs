// Preserve existing station pavilions and usable exits while refitting generic
// boxes. Station layouts are not re-selected by this correctness round.
import {rectPoly} from './geom.mjs';
import {bounds,overlaps} from '../roads/polygons.mjs';
import {convexOverlap} from './clearance.mjs';
export function stationClearanceIndex(data){
 const cells=new Map(),cell=64;
 const add=r=>{for(let x=Math.floor(r.box[0]/cell);x<=Math.floor(r.box[2]/cell);x++)for(let z=Math.floor(r.box[1]/cell);z<=Math.floor(r.box[3]/cell);z++){const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(r);}};
 for(const b of data.buildings){
  if(b.pavilion){const p=b.pavilion,ring=rectPoly(p.cx,p.cz,p.w+3.04,p.d+3.04,-p.yaw);add({kind:'pavilion',ring,box:bounds(ring),key:b.key});}
  if(b.exit&&!b.flags?.includes('exit-fallback')){const {x,z}=b.exit;add({kind:'exit',x,z,box:[x-1,z-1,x+1,z+1],key:b.key});}
 }
 return (envelope,drawn,sourceHidden)=>{
  const found=new Set();for(let x=Math.floor(envelope[0]/cell);x<=Math.floor(envelope[2]/cell);x++)for(let z=Math.floor(envelope[1]/cell);z<=Math.floor(envelope[3]/cell);z++)for(const r of cells.get(x+','+z)||[])if(overlaps(envelope,r.box))found.add(r);
  const old=rectPoly(drawn.x,drawn.z,drawn.width,drawn.depth,drawn.theta);
  const inside=(p,r)=>{const c=Math.cos(p.theta),s=Math.sin(p.theta),dx=r.x-p.x,dz=r.z-p.z;return Math.abs(dx*c+dz*s)<=p.width/2+.52&&Math.abs(-dx*s+dz*c)<=p.depth/2+.52;};
  const guards=[...found].filter(r=>r.kind==='pavilion'?!convexOverlap(old,r.ring):!sourceHidden&&!inside(drawn,r));
  return fit=>{let polygon=null;for(const r of guards){if(r.kind==='exit'){if(inside(fit,r))return false;}else{polygon??=rectPoly(fit.x,fit.z,fit.width,fit.depth,fit.theta);if(convexOverlap(polygon,r.ring))return false;}}return true;};
 };
}
