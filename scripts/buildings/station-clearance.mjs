// Preserve existing station pavilions, exit points and clear forward fans while refitting generic
// boxes. Station layouts are not re-selected by this correctness round.
import {rectPoly} from './geom.mjs';
import {bounds,overlaps} from '../roads/polygons.mjs';
import {convexOverlap} from './clearance.mjs';
export function stationClearanceIndex(data){
 const cells=new Map(),cell=64;
 const add=r=>{for(let x=Math.floor(r.box[0]/cell);x<=Math.floor(r.box[2]/cell);x++)for(let z=Math.floor(r.box[1]/cell);z<=Math.floor(r.box[3]/cell);z++){const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(r);}};
 for(const b of data.buildings){
  if(b.pavilion){const p=b.pavilion,ring=rectPoly(p.cx,p.cz,p.w+3.04,p.d+3.04,-p.yaw);add({kind:'pavilion',ring,box:bounds(ring),key:b.key});}
  if(b.exit){const {x,z,yaw}=b.exit;add({kind:'exit',x,z,yaw,box:[x-10.6,z-10.6,x+10.6,z+10.6],key:b.key});}
 }
 return (envelope,drawn,sourceHidden)=>{
  const found=new Set();for(let x=Math.floor(envelope[0]/cell);x<=Math.floor(envelope[2]/cell);x++)for(let z=Math.floor(envelope[1]/cell);z<=Math.floor(envelope[3]/cell);z++)for(const r of cells.get(x+','+z)||[])if(overlaps(envelope,r.box))found.add(r);
  const old=rectPoly(drawn.x,drawn.z,drawn.width,drawn.depth,drawn.theta);
  const inside=(p,r)=>{const c=Math.cos(p.theta),s=Math.sin(p.theta),dx=r.x-p.x,dz=r.z-p.z;return Math.abs(dx*c+dz*s)<=p.width/2+.52&&Math.abs(-dx*s+dz*c)<=p.depth/2+.52;};
  // Match the exit audit's eleven eye-level plan rays. Protect a clear fan
  // even when the rectangle envelope stops short of the exit point itself.
  const fanBlocked=(p,r)=>{
   if(!Number.isFinite(r.yaw))return false;
   const c=Math.cos(p.theta),s=Math.sin(p.theta),ox=r.x-p.x,oz=r.z-p.z,origin=[ox*c+oz*s,-ox*s+oz*c];
   for(let degrees=-25;degrees<=25;degrees+=5){
    const yaw=r.yaw+degrees*Math.PI/180,dx=-Math.sin(yaw),dz=-Math.cos(yaw),direction=[dx*c+dz*s,-dx*s+dz*c],half=[p.width/2,p.depth/2];
    let near=0,far=10;
    for(let axis=0;axis<2;axis++){
     if(Math.abs(direction[axis])<1e-12){if(Math.abs(origin[axis])>half[axis]){far=-1;break;}}
     else{let a=(-half[axis]-origin[axis])/direction[axis],b=(half[axis]-origin[axis])/direction[axis];if(a>b)[a,b]=[b,a];near=Math.max(near,a);far=Math.min(far,b);}
    }
    if(near<=far)return true;
   }
   return false;
  };
  const guards=[...found].filter(r=>r.kind==='pavilion'?!convexOverlap(old,r.ring):!sourceHidden).map(r=>r.kind==='exit'?{...r,pointProtected:!inside(drawn,r),fanProtected:!fanBlocked(drawn,r)}:r);
  return fit=>{let polygon=null;for(const r of guards){if(r.kind==='exit'){if((r.pointProtected&&inside(fit,r))||(r.fanProtected&&fanBlocked(fit,r)))return false;}else{polygon??=rectPoly(fit.x,fit.z,fit.width,fit.depth,fit.theta);if(convexOverlap(polygon,r.ring))return false;}}return true;};
 };
}
