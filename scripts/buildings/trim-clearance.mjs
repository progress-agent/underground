#!/usr/bin/env node
// Refit intrusive rectangles from a PINNED preview, without touching any other
// surface payload. Run in an overlay, never --promote. All output is local.
// node scripts/buildings/trim-clearance.mjs --reference /preview/public/data/surface/baked --evidence /scratch/result.json
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {installNodeEnv,ROOT} from '../bake-node-env.mjs';
import {assertBakeOutput,writeLocal} from '../surface-overlay.mjs';
import {isSuppressed} from '../landmarks.mjs';
import {createAirportSuppression} from '../../src/airport-suppression.js';
import {createStationBuildingIndex} from '../../src/station-buildings.js';
import {createTidewayBuildingExclusion} from '../../src/tideway-platforms.js';
import {isOffMapEdge} from '../../src/m25-edge.js';
import {readRoadNetwork} from '../roads/network.mjs';
import {joinRoadEnds} from '../roads/joins.mjs';
import {readBuildingRecord} from '../../src/building-record.js';
import {buildingShape} from './shape.mjs';
import {bounds} from '../roads/polygons.mjs';
import * as G from './geom.mjs';
import {refitClearance,refitExact,convexOverlap} from './clearance.mjs';
import {preserveOutlinePreview} from './preserve-outline-preview.mjs';
import {stationClearanceIndex} from './station-clearance.mjs';
import {clearanceIndex} from './clearance-network.mjs';
import {groundContext} from './ground-context.mjs';
import {groundCondition} from './ground-clearance.mjs';
import proj4 from 'proj4';
import {BNG_REF_E,BNG_REF_N} from '../../src/coordinates.js';
installNodeEnv();
// These station-hidden refits exceed L3 when only drawn buildings cover corners.
// Retain their preview rectangles; record offsets are valid only for this payload.
const KEEP_PREVIEW_RECTANGLES={referenceSha256:'df2b31cca6786c4c217ddb81ff6e83193229b1c4aaffb67726ac3e965de18118',offsets:new Set([6277762,7888224,10099160])};
const args=Object.fromEntries(process.argv.slice(2).reduce((a,v,i,s)=>i%2?a:(a.push([v.replace(/^--/,''),s[i+1]]),a),[]));
if(!args.reference||!args.evidence)throw Error('Pinned --reference and scratch --evidence paths are required');
const out=path.join(ROOT,'public/data/surface/baked'),guard={root:ROOT,promote:false};
await assertBakeOutput(out,['buildings.bin','meta.json'],guard);
const read=f=>JSON.parse(fs.readFileSync(path.join(ROOT,f))),sha=b=>createHash('sha256').update(b).digest('hex');
const input=fs.readFileSync(path.join(args.reference,'buildings.bin')),bin=Buffer.from(input),square=fs.readFileSync(path.join(args.reference,'buildings-square.bin'));
if(KEEP_PREVIEW_RECTANGLES.offsets.size&&sha(input)!==KEEP_PREVIEW_RECTANGLES.referenceSha256)throw Error('Retained preview rectangle offsets require reference SHA-256 '+KEEP_PREVIEW_RECTANGLES.referenceSha256);
if(bin.readUInt32LE(0)!==0x32424755)throw Error('Reference must be preview UGB2');
const meta=JSON.parse(fs.readFileSync(path.join(args.reference,'meta.json')));
if(meta.payloadSha256!==sha(input)||meta.rectangleClearance)throw Error('Reference must be an unmodified, hash-matching preview');
const v=new DataView(bin.buffer,bin.byteOffset,bin.byteLength);
const terrain=await import('../../src/terrain.js'),{initThamesMask,isInThames}=await import('../../src/thames-mask.js'),{loadM25Data,initM25Boundary,isInsideM25}=await import('../../src/m25.js');
const thames=read('public/data/thames.json');initThamesMask(thames.points);const m25=await loadM25Data();initM25Boundary(m25.supportPoints||m25.points);await terrain.tryCreateTerrainMesh({thamesData:thames});
const ground=groundContext(ROOT,terrain,thames,input,meta);
const roads=readRoadNetwork(path.join(ROOT,'public/data/roads/network.bin.gz'));joinRoadEnds(roads);
const query=clearanceIndex(roads,['overground','tube-surface'].map(n=>read('public/data/'+n+'.json')));
const airport=createAirportSuppression(read('src/airport-data.json')),stations=createStationBuildingIndex(read('public/data/station-buildings.json'));
const tideway=createTidewayBuildingExclusion((lat,lon)=>{const[e,n]=proj4('EPSG:4326','EPSG:27700',[lon,lat]);return{x:e-BNG_REF_E,z:BNG_REF_N-n}});
const stationGuard=stationClearanceIndex(read('public/data/station-buildings.json'));
const predicates=[b=>stations.hidesBox(b),isOffMapEdge,tideway],placed=new Set(),changes=[];
const counts={buildings:0,intrusiveBefore:0,fixed:0,grid:0,exact:0,remaining:0};let tile=0;
for(const file of read('public/data/surface/tiles/manifest.json').tiles.sort((a,b)=>a.file.localeCompare(b.file))){
 let record=0;const d=12+tile*16,dt={minX:bin.readInt32LE(d),minZ:bin.readInt32LE(d+4)},off=bin.readUInt32LE(d+8),so=square.readUInt32LE(d+8);
 for(const b of read('public/data/surface/tiles/'+file.file).buildings||[]){
  if(!isInsideM25(b.cx,b.cz)||isInThames(b.cx,b.cz)||airport(b)||isSuppressed(b.cx,b.cz))continue;
  const key=`${Math.round(b.cx/5)*5},${Math.round(b.cz/5)*5},${Math.round(b.height)}`;if(placed.has(key))continue;placed.add(key);
  if(!Number.isFinite(b.height)||!Number.isFinite(b.area)||b.area<=0)continue;
  const o=off+record*14,drawn=readBuildingRecord(v,o,dt,2),r=buildingShape(b),poly=G.rectPoly(drawn.x,drawn.z,drawn.width,drawn.depth,drawn.theta);
  // A refit can touch a road outside the old rectangle/source AABB. Query
  // every corner of every allowed source frame, including centre rounding.
  const envelope=[...poly,...r.ring],angle0=Math.min(127,Math.round(r.theta/(Math.PI/2)*128));
  for(const a of [angle0-1,angle0,angle0+1])if(a>=0&&a<=127){const th=a/128*Math.PI/2;if(Math.abs(th-r.theta)>Math.PI/180)continue;const f=G.frameRect(r.ring,th);envelope.push(...G.rectPoly(f.cx,f.cz,f.w+.2,f.h+.2,th));}
  const candidates=query(bounds(envelope));counts.buildings++;
  if(candidates.some(f=>convexOverlap(poly,f))){
   counts.intrusiveBefore++;
   if(KEEP_PREVIEW_RECTANGLES.offsets.has(o))counts.remaining++;
   else{
   const recordBounds=[dt.minX,dt.minZ,dt.minX+6553.5,dt.minZ+6553.5],stationAccept=stationGuard(bounds(envelope),drawn,stations.hidesBox({x:b.cx,z:b.cz})),groundAccept=groundCondition(drawn,ground,o,o===10777712?2.51:Infinity),accept=fit=>stationAccept(fit)&&groundAccept(fit);let fit=refitClearance(r,drawn,candidates,recordBounds,accept),method='grid';
   if(!fit){fit=refitExact(r,drawn,candidates,recordBounds,accept);method='exact';}
   if(fit){
    const x=Math.round((fit.x-dt.minX)*10),z=Math.round((fit.z-dt.minZ)*10);if(x<0||z<0||x>65535||z>65535)throw Error('Refit outside record frame');
    bin.writeUInt16LE(x,o);bin.writeUInt16LE(z,o+2);bin.writeUInt16LE(fit.area16,o+6);bin.writeUInt16LE(fit.aspect16,o+10);bin.writeUInt16LE(fit.angle16,o+12);
    const source={x:square.readInt32LE(d)+square.readUInt16LE(so+record*10)*.1,z:square.readInt32LE(d+4)+square.readUInt16LE(so+record*10+2)*.1},next={x:fit.x,z:fit.z};
    if(predicates.some(test=>test(source)!==test(next))||terrain.getReservoirFootDelta(source.x,source.z)!==terrain.getReservoirFootDelta(next.x,next.z))meta.identityCentres[o]=[source.x,source.z];else delete meta.identityCentres[o];
    changes.push({tile:file.file,record,offset:o,source,old:drawn,fit,sourceArea:r.area});counts.fixed++;counts[method]++;
   }else counts.remaining++;
   }
  }
  record++;
 }
 if(record){if(record!==bin.readUInt32LE(d+12))throw Error('Reference source order differs at '+file.file);tile++;}
 if(counts.buildings%100000<4000)console.log(file.file,counts);
}
if(counts.buildings!==bin.readUInt32LE(8))throw Error('Reference population differs');
meta.shape='Minimum-area rectangles with bounded road-clearance refits; see rectangleClearance';
meta.rectangleClearance={version:2,referenceSha256:sha(input),method:'Bounded rectangle refit within true outline frame, centre inside outline, no loss of rectangle fraction inside footprint, area within 1%, angle within 1 degree; full road/service/rail network eroded 1m; dry displayed base-corner gap at Master 1.1 at most preview + 0.5m (Moorgate record 10777712 at most 2.51m)',counts};
meta.payloadSha256=sha(bin);
const metadataText=JSON.stringify(meta,null,2);
if(args['dry-run']!=='1'){
 await writeLocal(path.join(out,'buildings.bin'),bin,guard);await writeLocal(path.join(out,'meta.json'),metadataText,guard);
 await preserveOutlinePreview(args.reference,out,guard);
}
fs.writeFileSync(args.evidence,JSON.stringify({counts,changes,referenceSha256:sha(input),payloadSha256:sha(bin),metadataSha256:sha(Buffer.from(metadataText))},null,2));console.log('RESULT',counts);
