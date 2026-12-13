// Offline sampling of the renderer's actual water/bank geometry. No new
// terrain approximation or height datum is introduced by the clearance bake.
import fs from 'node:fs';
import {createThamesVolume} from '../../src/thames.js';
import {createDeepWaterSteps} from '../../src/deep-water.js';
import {getMapEdgeRing} from '../../src/m25-edge.js';
import {getAirportDockSurfaceY} from '../../src/airport-docks.js';
import {anchorReservoirBuildings,reservoirBuildingBase} from '../../src/reservoir-buildings.js';
import {inReservoirFootRegion,RESERVOIR_FEET} from '../../src/reservoir-feet.js';
import {readBuildingRecord} from '../../src/building-record.js';
import {createStationBuildingIndex} from '../../src/station-buildings.js';
import {isOffMapEdge} from '../../src/m25-edge.js';
export function groundContext(root,terrain,thames,input,meta) {
 const read=f=>JSON.parse(fs.readFileSync(root+'/'+f));
 const river=createThamesVolume(thames,terrain.getTerrainMeshSurfaceY)?.userData.navigation;
 const steps=createDeepWaterSteps(read('public/data/deep-water.json'),terrain.getTerrainMeshSurfaceY,getMapEdgeRing());let step;do{step=steps.next();}while(!step.done);const water=step.value;
 anchorReservoirBuildings(water,null);
 const ids=new Set(RESERVOIR_FEET.map(b=>b.id)),banks=water.bodies.filter(b=>ids.has(b.spec.id));
 const fitted=r=>inReservoirFootRegion(r.x,r.z)&&banks.some(b=>r.x>=b.bounds.minX-100&&r.x<=b.bounds.maxX+100&&r.z>=b.bounds.minZ-100&&r.z<=b.bounds.maxZ+100);
 const stations=createStationBuildingIndex(read('public/data/station-buildings.json'));
 const cells=new Map(),view=new DataView(input.buffer,input.byteOffset,input.byteLength),records=[],cell=64;
 for(let t=0;t<input.readUInt16LE(6);t++){
  const dir=12+t*16,tile={minX:input.readInt32LE(dir),minZ:input.readInt32LE(dir+4)},start=input.readUInt32LE(dir+8);
  for(let i=0;i<input.readUInt32LE(dir+12);i++){
   const offset=start+i*14,r=readBuildingRecord(view,offset,tile,2),id=meta.identityCentres?.[offset]??[r.x,r.z];
   if(stations.hidesBox({x:id[0],z:id[1]})||isOffMapEdge({x:id[0],z:id[1]}))continue;
   const c=Math.cos(r.theta),s=Math.sin(r.theta),hx=(Math.abs(r.width*c)+Math.abs(r.depth*s))/2,hz=(Math.abs(r.width*s)+Math.abs(r.depth*c))/2,index=records.length;records.push({...r,offset,c,s});
   for(let x=Math.floor((r.x-hx)/cell);x<=Math.floor((r.x+hx)/cell);x++)for(let z=Math.floor((r.z-hz)/cell);z<=Math.floor((r.z+hz)/cell);z++){const k=x+','+z;if(!cells.has(k))cells.set(k,[]);cells.get(k).push(index);}
  }
 }
 const insideAt=(x,z,base,offset)=>{
  for(const i of cells.get(Math.floor(x/cell)+','+Math.floor(z/cell))??[]){const r=records[i];if(r.offset===offset||r.baseM*5>base+.01||(r.baseM+r.h)*5<base-.01)continue;const dx=x-r.x,dz=z-r.z;if(Math.abs(dx*r.c+dz*r.s)<r.width/2-1e-5&&Math.abs(-dx*r.s+dz*r.c)<r.depth/2-1e-5)return true;}return false;
 };
 return {terrainAt:terrain.getTerrainMeshSurfaceY,insideAt,
  wetAt:(x,z)=>!!river?.containsXZ(x,z)||water.surfaceAt(x,z)!=null||getAirportDockSurfaceY({x,z})!=null,
  supportAt:(x,z)=>water.groundAt(x,z),
  baseAt:r=>reservoirBuildingBase(r.x,r.z,r.baseM*5+(meta.terrain?.reservoirFeetVersion?0:terrain.getReservoirFootDelta(r.x,r.z))),
  footAt:(r,x,z,base)=>fitted(r)?Math.max(terrain.getTerrainMeshSurfaceY({x,z}),...banks.map(b=>b.bankAt?.(x,z)??-Infinity)):base,
 };
}
