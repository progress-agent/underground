import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildingShape} from '../scripts/buildings/shape.mjs';
import {refitClearance,refitExact} from '../scripts/buildings/clearance.mjs';
import {rectPoly,clipArea,pointInPoly} from '../scripts/buildings/geom.mjs';
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/building-clearance.json',import.meta.url)));
test('a source building can clear the service-road-inclusive network while keeping area and its real footprint',()=>{
 const r=buildingShape(fixture.source),d=fixture.drawn,old=rectPoly(d.x,d.z,d.width,d.depth,d.theta);
 assert.ok(fixture.obstacles.some(p=>clipArea(old,p)>1e-5),'fixture actually intrudes');
 const fit=refitClearance(r,d,fixture.obstacles)||refitExact(r,d,fixture.obstacles);
 assert.ok(fit);const p=rectPoly(fit.x,fit.z,fit.width,fit.depth,fit.theta);
 for(const obstacle of fixture.obstacles)assert.ok(clipArea(p,obstacle)<1e-6,'independent clipping finds intrusion');
 assert.ok(Math.abs(fit.width*fit.depth/r.area-1)<=.01);assert.ok(Math.abs(fit.theta-r.theta)<=Math.PI/180);
 assert.ok(pointInPoly(r.ring,fit.x,fit.z));assert.ok(fit.width>=r.w*.5&&fit.depth>=r.h*.5);
 assert.ok(clipArea(r.ring,p)/(fit.width*fit.depth)>=clipArea(r.ring,old)/(d.width*d.depth)-1e-7);
});
test('a true source conflict remains a conflict rather than deleting or collapsing a building',()=>{
 const b={cx:0,cz:0,footprint:[[-5,-5],[5,-5],[5,5],[-5,5]]},r=buildingShape(b),d={x:0,z:0,width:10,depth:10,theta:0},blocked=[[[-20,-20],[20,-20],[20,20],[-20,20]]];
 assert.equal(refitClearance(r,d,blocked),null);assert.equal(refitExact(r,d,blocked),null);
});

test('outline choices retain their original preview inputs, without changing the default or square comparison',async()=>{
 const {bakedAssetUrl,BAKED_URL}=await import('../src/baked-buildings.js');
 for(const q of ['', '?outlines=0','?outlines=invalid'])assert.equal(bakedAssetUrl(undefined,q),BAKED_URL);
 for(const set of ['a','b']){
  assert.equal(bakedAssetUrl(undefined,'?outlines='+set),'/data/surface/baked/outline-preview/buildings.bin');
  assert.equal(bakedAssetUrl(undefined,'?outlines='+set+'&bshape=square'),'/data/surface/baked/buildings-square.bin');
 }
 assert.equal(bakedAssetUrl('/custom.bin','?outlines=a'),'/custom.bin');
});

test('the preserved outline payload and metadata are byte-faithful to the preview reference',async()=>{
 const path=new URL('../public/data/surface/baked/',import.meta.url),meta=JSON.parse(fs.readFileSync(new URL('meta.json',path)));
 if(!meta.rectangleClearance)return;
 const {createHash}=await import('node:crypto'),{gunzipSync,gzipSync}=await import('node:zlib');
 const old=fs.readFileSync(new URL('outline-preview/buildings.bin',path)),z=fs.readFileSync(new URL('outline-preview/buildings.z.bin',path)),oldMeta=JSON.parse(fs.readFileSync(new URL('outline-preview/meta.json',path)));
 const sha=createHash('sha256').update(old).digest('hex');
 assert.equal(sha,meta.rectangleClearance.referenceSha256);assert.equal(sha,oldMeta.payloadSha256);
 assert.ok(gunzipSync(z).equals(old));assert.ok(gzipSync(old,{level:6}).equals(z));assert.equal(oldMeta.rectangleClearance,undefined);
});

test('clearance fits preserve existing station pavilions and the usable exit of an unhidden box',async()=>{
 const {stationClearanceIndex}=await import('../scripts/buildings/station-clearance.mjs');
 const query=stationClearanceIndex({buildings:[{key:'station',pavilion:{cx:0,cz:0,w:16,d:12,yaw:0},exit:{x:0,z:15},flags:[]}]});
 const old={x:40,z:0,width:10,depth:10,theta:0},accept=query([-50,-50,50,50],old,false);
 assert.equal(accept(old),true);assert.equal(accept({...old,x:14}),false,'cannot grow into a pavilion clearance');
 assert.equal(accept({...old,x:0,z:20}),false,'cannot block the retained exit');
 assert.equal(query([-50,-50,50,50],old,true)({...old,x:0,z:20}),true,'suppressed boxes do not block a real exit');
});

const exitRefits=JSON.parse(fs.readFileSync(new URL('./fixtures/station-refit-clearance.json',import.meta.url)));
for(const f of exitRefits.cases)test(`clearance refits retain the preview exit clearance at ${f.site}`,async()=>{
 const {stationClearanceIndex}=await import('../scripts/buildings/station-clearance.mjs');
 const envelope=[Math.min(f.old.x-f.old.width,f.refit.x-f.refit.width),Math.min(f.old.z-f.old.depth,f.refit.z-f.refit.depth),Math.max(f.old.x+f.old.width,f.refit.x+f.refit.width),Math.max(f.old.z+f.old.depth,f.refit.z+f.refit.depth)];
 const accept=stationClearanceIndex({buildings:[f.station]})(envelope,f.old,f.sourceHidden);
 assert.equal(accept(f.old),true,'the existing drawn rectangle remains allowed');
 assert.equal(accept(f.refit),false,'the independently failing browser refit must be rejected');
});
