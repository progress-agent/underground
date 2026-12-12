// The complete gate network: roads, service/other roads and drawn rail beds.
// 1m erosion implements the acceptance's intrusion depth, never an exclusion
// of narrow/service ways. Bridges/tunnels cannot collide with ground boxes.
import {carriagewayPolygons,split,bounds,overlaps} from '../roads/polygons.mjs';
import {rectPoly} from './geom.mjs';
import {llToScene} from '../../src/surface-rail.js';
export function clearanceIndex(roads,railData){
 const polygons=[];
 for(const r of roads)if(!r.tunnel&&!r.bridge&&r.layer===0)for(const poly of carriagewayPolygons(r)){
  let inner=poly;
  for(let i=0;i<poly.length&&inner.length;i++){
   const a=poly[i],b=poly[(i+1)%poly.length],L=Math.hypot(b[0]-a[0],b[1]-a[1]);
   inner=split(inner,p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])-L)[0];
  }
  if(inner.length)polygons.push(inner);
 }
 for(const d of railData)for(const l of d.lines||[])for(const b of l.branches||[]){
  const p=b.points.map(v=>llToScene(...v));
  for(const s of b.segments||[{i0:0,i1:p.length-1,class:'surface'}])if(!/tunnel/.test(s.class))
   for(let i=s.i0+1;i<=Math.min(s.i1,p.length-1);i++){
    const a=p[i-1],b=p[i],L=Math.hypot(b.x-a.x,b.z-a.z);
    if(L>2)polygons.push(rectPoly((a.x+b.x)/2,(a.z+b.z)/2,L-2,16,Math.atan2(b.z-a.z,b.x-a.x)));
   }
 }
 const cell=64,cells=new Map(),boxes=polygons.map(bounds);
 for(let i=0;i<polygons.length;i++){const b=boxes[i];
  for(let x=Math.floor(b[0]/cell);x<=Math.floor(b[2]/cell);x++)for(let z=Math.floor(b[1]/cell);z<=Math.floor(b[3]/cell);z++){
   const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);
  }
 }
 const stamps=new Uint32Array(polygons.length);let serial=0;
 return box=>{serial++;const found=[];
  for(let x=Math.floor(box[0]/cell);x<=Math.floor(box[2]/cell);x++)for(let z=Math.floor(box[1]/cell);z<=Math.floor(box[3]/cell);z++)for(const i of cells.get(x+','+z)||[])
   if(stamps[i]!==serial){stamps[i]=serial;if(overlaps(box,boxes[i]))found.push(polygons[i]);}
  return found;
 };
}
