// Use the renderer's rail profile, not terrain or an OSM layer as an elevation.
// The source corridors retain earthworks classes but no surveyed deck datum.
import {buildPath,llToScene,STRIPE_LIFT,BALLAST_HALF_W} from '../../src/surface-rail.js';
import {buildDlrPath} from '../../src/tube-surface-rail.js';
import {createDlrProfile} from '../../src/dlr-profile.js';
export function railCrossingSegments(datasets,ground,layerWays=[]) {
  const segments=[];let dlr=null;const sourceLayer=railLayerIndex(layerWays);
  for(const data of datasets)for(const line of data.lines||[])for(const branch of line.branches||[]){
    if(line.id==='dlr'&&!dlr)dlr=createDlrProfile({project:(lat,lon)=>llToScene(lon,lat),sampleSurfaceY:ground});
    const p=line.id==='dlr'?buildDlrPath(branch,ground,dlr,1):buildPath(branch,ground);
    for(let i=1;i<p.length;i++){
      const a=p[i-1],b=p[i];if(a.cls==='tunnel'||b.cls==='tunnel')continue;
      // A mapped viaduct is above the ground-layer roads. Other open-rail
      // classes are ground-layer crossings; the bridge tag breaks equal-zero
      // ordering only for a road explicitly mapped as a bridge.
      segments.push({a:[a.x,a.z],b:[b.x,b.z],ya:a.y+STRIPE_LIFT,yb:b.y+STRIPE_LIFT,
        layer:Math.max(a.cls==='viaduct'||b.cls==='viaduct'?1:0,sourceLayer(a,b)),halfWidth:BALLAST_HALF_W,
        id:`${line.id}:${i}`});
    }
  }
  return segments;
}

// Match positive source layers on parallel nearby mapped track, allowing for
// the corridor's collapsed twin-track centreline inside its 18m bed. 14m is
// an informed matching tolerance, not a surveyed separation. Taking the
// highest matching layer is conservative: an upper railway stays above a road.
export function railLayerIndex(ways){
 const cell=100,cells=new Map();
 for(const w of ways)for(let i=1;i<w.p.length;i++){
  const a=w.p[i-1],b=w.p[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);if(!L)continue;const e={a,b,L,layer:w.layer};
  for(let x=Math.floor((Math.min(a[0],b[0])-14)/cell);x<=Math.floor((Math.max(a[0],b[0])+14)/cell);x++)for(let z=Math.floor((Math.min(a[1],b[1])-14)/cell);z<=Math.floor((Math.max(a[1],b[1])+14)/cell);z++){
   const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(e);
  }
 }
 return(a,b)=>{const x=(a.x+b.x)/2,z=(a.z+b.z)/2,dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1;let layer=0;
  for(const e of cells.get(Math.floor(x/cell)+','+Math.floor(z/cell))||[]){const ex=e.b[0]-e.a[0],ez=e.b[1]-e.a[1];if(Math.abs(dx*ex+dz*ez)/(L*e.L)<.9)continue;
   const t=Math.max(0,Math.min(1,((x-e.a[0])*ex+(z-e.a[1])*ez)/(e.L*e.L)));
   if(Math.hypot(x-e.a[0]-ex*t,z-e.a[1]-ez*t)<=14)layer=Math.max(layer,e.layer);
  }return layer;
 };
}
