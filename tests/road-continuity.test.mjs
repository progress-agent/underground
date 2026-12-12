import {test} from 'node:test';
import assert from 'node:assert/strict';
import {joinRoadEnds,roadNormal} from '../scripts/roads/joins.mjs';
import {carriagewayPolygons} from '../scripts/roads/polygons.mjs';
import {roadOverpassConstraints,overpassDatum,roadSegmentStops} from '../scripts/roads/overpasses.mjs';
const road=(id,p,extra={})=>({id,name:'Continuous',cls:5,width:6,left:2,right:2,layer:0,bridge:false,p,...extra});
test('separate OSM ways share a cross-section at a bent continuous street, in either source direction',()=>{
 for(const reverse of [false,true]){
  const a=road(1,[[-20,0],[0,0]]),b=road(2,reverse?[[20,5],[0,0]]:[[0,0],[20,5]]);
  assert.equal(joinRoadEnds([a,b]),1);
  const ap=carriagewayPolygons(a)[0],bp=carriagewayPolygons(b)[0];
  const endA=[ap[1],ap[2]].sort((a,b)=>a[1]-b[1]),endB=(reverse?[bp[1],bp[2]]:[bp[0],bp[3]]).sort((a,b)=>a[1]-b[1]);
  for(let k=0;k<2;k++)for(let j=0;j<2;j++)assert.ok(Math.abs(endA[k][j]-endB[k][j])<1e-10);
  const n=roadNormal(a,[0,0],[-20,0],[0,0]);assert.ok(Math.hypot(...n)<2);
 }
});

test('packed straight spans retain clearance when the crossing is three metres from a landing',()=>{
 const total=16.83,cs=[{t:.8192533561,y:159,span:[1/total,1-1/total],lowerRail:'fixture'}];
 const stops=[...roadSegmentStops(0,total,total,6,cs),1],heights=stops.map(t=>overpassDatum(t,100,100,cs));
 const at=t=>{const i=stops.findIndex(v=>v>=t);if(!i)return heights[0];const u=(t-stops[i-1])/(stops[i]-stops[i-1]);return heights[i-1]*(1-u)+heights[i]*u;};
 for(let t=cs[0].span[0];t<=cs[0].span[1];t+=.01)assert.ok(at(t)>=159-1e-8,'stored linear faces keep the estimated deck across its span');
 assert.equal(at(0),100);assert.equal(at(1),100);
});
test('a side road cannot take the main street join; different layers and widths stay separate',()=>{
 const a=road(1,[[-20,0],[0,0]]),b=road(2,[[0,0],[20,2]]),side=road(3,[[0,0],[0,20]],{name:'Side'});
 assert.equal(joinRoadEnds([a,b,side]),1);assert.equal(side.endNormals,undefined);
 for(const extra of [{layer:1},{width:8},{bridge:true}])assert.equal(joinRoadEnds([a,road(2,[[0,0],[20,0]],extra)]),0);
});
test('road-over-rail uses the rail deck and keeps clearance across the bed, with continuous landings',()=>{
 const upper=road(1,[[0,0],[100,0]],{bridge:true,layer:1});
 const rail={id:'fixture',a:[50,-20],b:[50,20],ya:125,yb:135,layer:0,halfWidth:9};
 const cs=roadOverpassConstraints([upper],()=>100,[rail]).get(upper);
 assert.ok(cs.every(c=>c.y===159));
 for(let t=.35;t<=.65;t+=.01)assert.ok(overpassDatum(t,100,100,cs)>=159-1e-9,'clearance holds between sampled constraints across the full bed');
 assert.equal(overpassDatum(0,100,100,cs),100);assert.equal(overpassDatum(1,100,100,cs),100);
 for(const r of [{...upper,tunnel:true},{...upper,layer:-1},{...upper,bridge:false,layer:0}])assert.equal(roadOverpassConstraints([r],()=>100,[rail]).size,0);
 assert.equal(roadOverpassConstraints([{...upper,bridge:false}],()=>100,[rail]).size,1,'an explicit higher layer orders the road above rail without a bridge tag');
 assert.equal(roadOverpassConstraints([{...upper,layer:0}],()=>100,[{...rail,layer:1}]).size,0,'road stays below a mapped rail viaduct');
 assert.equal(roadOverpassConstraints([upper],()=>100,[{...rail,layer:1}]).size,0,'equal positive layers are ambiguous, not permission to lift');
});

test('explicit higher railway layers override the visual earthworks class, so an underpassing road is not lifted',async()=>{
 const {railLayerIndex}=await import('../scripts/roads/rail-crossings.mjs');
 const layer=railLayerIndex([{id:10,layer:2,p:[[0,-50],[0,50]]},{id:11,layer:3,p:[[-50,0],[50,0]]}]);
 assert.equal(layer({x:2,z:-10},{x:2,z:10}),2,'parallel mapped rail, not the crossing perpendicular track');
 const upper=road(1,[[-50,0],[50,0]],{layer:1,bridge:true}),rail={id:'ground-looking-profile',layer:layer({x:2,z:-10},{x:2,z:10}),a:[2,-50],b:[2,50],ya:100,yb:100,halfWidth:9};
 assert.equal(roadOverpassConstraints([upper],()=>100,[rail]).size,0,'OSM puts road below rail');
});
