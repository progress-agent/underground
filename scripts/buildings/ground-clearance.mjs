// Measure displayed dry base-corner gaps at Master 1.1 from the Float32
// matrices actually sent to Three.js. Terrain remains the canonical sampler.
export function baseCorners(r) {
 const x=Math.fround(r.x),z=Math.fround(r.z),c=Math.cos(r.theta),s=Math.sin(r.theta);
 const xx=Math.fround(r.width*c),xz=Math.fround(r.width*s),zx=Math.fround(-r.depth*s),zz=Math.fround(r.depth*c);
 return [-.5,.5].flatMap(u=>[-.5,.5].map(v=>[x+u*xx+v*zx,z+u*xz+v*zz]));
}
export function dryBaseGap(r,{terrainAt,wetAt=()=>false,supportAt=()=>null,insideAt=()=>false,baseAt=r=>r.baseM*5,footAt=null},offset) {
 const base=Math.fround(baseAt(r)),corners=baseCorners(r);let gap=0;
 for(const [x,z] of corners){
  if(wetAt(x,z)||insideAt(x,z,base,offset))continue;
  const foot=footAt?.(r,x,z,base)??base;
  const ground=terrainAt({x,z}),support=supportAt(x,z,base);
  if(Number.isFinite(support)&&support>=foot-.05)continue;
  if(Number.isFinite(ground))gap=Math.max(gap,(foot-ground)*1.1/5);
 }
 return gap;
}
export function groundCondition(drawn,sampler,offset,maxGap=Infinity) {
 const before=dryBaseGap(drawn,sampler,offset),limit=Math.min(maxGap,before+.5);
 // Conservative for the fit: an overlap with a second old rectangle cannot
 // make a new floating corner acceptable if that neighbour is later refitted.
 const conservative={...sampler,insideAt:()=>false};
 return fit=>dryBaseGap({...fit,baseM:drawn.baseM},conservative,offset)<=limit+1e-7;
}
