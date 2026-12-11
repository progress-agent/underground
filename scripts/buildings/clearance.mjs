// Offline rectangle refit. Keep area (within the existing B1 1% tolerance),
// outline orientation and outline-frame bounds. A new fit must overlap the
// real footprint at least as well as the old fit; its centre stays inside it.
import {cut,bounds,overlaps} from '../roads/polygons.mjs';
import * as G from './geom.mjs';
import {encodeBuildingArea,decodeBuildingArea,encodeBuildingAspect,decodeBuildingAspect} from '../../src/building-record.js';
export function convexOverlap(a,b){
  for(const p of [a,b])for(let i=0;i<p.length;i++){
    const v=p[i],w=p[(i+1)%p.length],nx=w[1]-v[1],nz=v[0]-w[0];
    let amin=Infinity,amax=-Infinity,bmin=Infinity,bmax=-Infinity;
    for(const[x,z]of a){const s=x*nx+z*nz;amin=Math.min(amin,s);amax=Math.max(amax,s);}
    for(const[x,z]of b){const s=x*nx+z*nz;bmin=Math.min(bmin,s);bmax=Math.max(bmax,s);}
    if(amax<=bmin+1e-7||bmax<=amin+1e-7)return false;
  }
  return true;
}
export function refitClearance(r,drawn,obstacles,recordBounds=null,accept=()=>true){
  const old=G.rectPoly(drawn.x,drawn.z,drawn.width,drawn.depth,drawn.theta);
  if(!obstacles.some(f=>convexOverlap(old,f)))return null;
  const originalI=G.clipArea(r.ring,old),hull=G.hull(r.ring),mr=G.minRect(hull);
  const angle0=Math.min(127,Math.round(mr.theta/(Math.PI/2)*128));
  let best=null,quality=-Infinity;
  const offsets=[0];for(let k=4;k<=128;k+=4)offsets.push(-k,k);
  for(const angle of [angle0,angle0-1,angle0+1]){
    const th=angle/128*Math.PI/2;if(angle<0||angle>127||Math.abs(th-mr.theta)>Math.PI/180)continue;
    const c=Math.cos(th),sn=Math.sin(th),frame=G.frameRect(r.ring,th),u=frame.cx*c+frame.cz*sn,v=-frame.cx*sn+frame.cz*c;
    for(const scale of [1,.991]){
      const area16=encodeBuildingArea(r.area*scale),A=decodeBuildingArea(area16);
      if(Math.abs(A/r.area-1)>.01)continue;
      const baseAspect=Math.round(encodeBuildingAspect(r.w/r.h)/16)*16;
      for(const k of offsets){
        const aspect16=baseAspect+k*16;if(aspect16<0||aspect16>65535)continue;const ratio=decodeBuildingAspect(aspect16),w=Math.sqrt(A*ratio),h=Math.sqrt(A/ratio);
        const du=(frame.w-w)/2,dv=(frame.h-h)/2;
        // No slivers or extensions beyond the real outline's oriented bounds.
        if(du<0||dv<0||w<r.w*.5||h<r.h*.5)continue;
        for(const fu of [0,-.5,.5,-1,1])for(const fv of [0,-.5,.5,-1,1]){
          const x=Math.round(((u+fu*du)*c-(v+fv*dv)*sn)*10)/10,z=Math.round(((u+fu*du)*sn+(v+fv*dv)*c)*10)/10;
          if(recordBounds&&(x<recordBounds[0]||z<recordBounds[1]||x>recordBounds[2]||z>recordBounds[3]))continue;
          if(!G.pointInPoly(r.ring,x,z))continue;
          if(!accept({x,z,width:w,depth:h,theta:th}))continue;
          const p=G.rectPoly(x,z,w,h,th);if(obstacles.some(f=>convexOverlap(p,f)))continue;
          const intersection=G.clipArea(r.ring,p);if(intersection/A<originalI/(drawn.width*drawn.depth)-1e-7)continue;
          const score=intersection/r.area-.001*Math.hypot(x-r.cx,z-r.cz)-.0001*Math.abs(k)-.0001*Math.abs(angle-angle0);
          if(score>quality){quality=score;best={x,z,width:w,depth:h,theta:th,area16,aspect16,angle16:angle*512,area:A,intersection,originalI};}
        }
      }
    }
  }
  return best;
}

export function refitExact(r,drawn,obstacles,recordBounds=null,accept=()=>true){
 const original=G.rectPoly(drawn.x,drawn.z,drawn.width,drawn.depth,drawn.theta),originalI=G.clipArea(r.ring,original),mr=G.minRect(G.hull(r.ring)),angle0=Math.min(127,Math.round(mr.theta/(Math.PI/2)*128));
 let best=null,score=-Infinity;
 for(const angle of [angle0,angle0-1,angle0+1]){
  const th=angle/128*Math.PI/2;if(angle<0||angle>127||Math.abs(th-mr.theta)>Math.PI/180)continue;
  const c=Math.cos(th),s=Math.sin(th),frame=G.frameRect(r.ring,th),u=frame.cx*c+frame.cz*s,v=-frame.cx*s+frame.cz*c;
  const obs=obstacles.map(p=>p.map(([x,z])=>[x*c+z*s,-x*s+z*c]));
  for(const scale of [1,.991]){
   const area16=encodeBuildingArea(r.area*scale),A=decodeBuildingArea(area16);if(Math.abs(A/r.area-1)>.01)continue;
   const baseAspect=Math.round(encodeBuildingAspect(r.w/r.h)/16)*16;
   for(let k=-128;k<=128;k+=4){
    const aspect16=baseAspect+k*16;if(aspect16<0||aspect16>65535)continue;const ratio=decodeBuildingAspect(aspect16),w=Math.sqrt(A*ratio),h=Math.sqrt(A/ratio),du=(frame.w-w)/2,dv=(frame.h-h)/2;
    if(du<=.08||dv<=.08||w<r.w*.5||h<r.h*.5)continue;
    let pieces=[G.rectPoly(u,v,du*2,dv*2,0)];
    for(const obstacle of obs){const forbidden=G.hull(obstacle.flatMap(([a,b])=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>[a+x*(w/2+.08),b+z*(h/2+.08)]))),box=bounds(forbidden);
     pieces=pieces.flatMap(p=>overlaps(bounds(p),box)?cut(p,forbidden).outside:[p]);if(!pieces.length)break;
    }
    for(const piece of pieces){const closest=piece.map((a,i)=>{const b=piece[(i+1)%piece.length],dx=b[0]-a[0],dz=b[1]-a[1],l=dx*dx+dz*dz,ou=drawn.x*c+drawn.z*s,ov=-drawn.x*s+drawn.z*c,t=l?Math.max(0,Math.min(1,((ou-a[0])*dx+(ov-a[1])*dz)/l)):0;return[a[0]+t*dx,a[1]+t*dz];});
    const pts=[...piece,...closest,...piece.map((a,i)=>[(a[0]+piece[(i+1)%piece.length][0])/2,(a[1]+piece[(i+1)%piece.length][1])/2]),[piece.reduce((t,p)=>t+p[0]/piece.length,0),piece.reduce((t,p)=>t+p[1]/piece.length,0)]];
     for(const[a,b]of pts){const x=Math.round((a*c-b*s)*10)/10,z=Math.round((a*s+b*c)*10)/10;if(recordBounds&&(x<recordBounds[0]||z<recordBounds[1]||x>recordBounds[2]||z>recordBounds[3]))continue;
          if(!G.pointInPoly(r.ring,x,z))continue;
      if(!accept({x,z,width:w,depth:h,theta:th}))continue;
          const p=G.rectPoly(x,z,w,h,th);if(obstacles.some(f=>convexOverlap(p,f)))continue;const I=G.clipArea(r.ring,p);if(I/A<originalI/(drawn.width*drawn.depth)-1e-7)continue;
      const q=I/r.area-.001*Math.hypot(x-r.cx,z-r.cz)-.0001*Math.abs(k);if(q>score){score=q;best={x,z,width:w,depth:h,theta:th,area16,aspect16,angle16:angle*512,area:A,intersection:I,originalI};}
     }
    }
   }
  }
 }
 return best;
}
