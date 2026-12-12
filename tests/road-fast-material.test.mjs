import test from 'node:test';import assert from 'node:assert/strict';
import {Scene,ShaderLib} from 'three';
import {createRoadMaterial,createRoads} from '../src/roads.js';
import {installGroundCue} from '../src/ground-cue.js';
import {specializePlainRoad} from '../src/road-fast-material.js';
test('the fast road shader removes only the three disabled detail branches and retains night light',()=>{
 const m=createRoadMaterial();installGroundCue(m,{value:0},{value:{x:0,y:0}});specializePlainRoad(m);const s={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};m.onBeforeCompile(s);
 assert.ok(!s.fragmentShader.includes('if(uRoadFar>.5)'));assert.ok(!s.fragmentShader.includes('if(uRoadLook>2.5)'));assert.ok(!s.fragmentShader.includes('if (uGroundCue > 0.0)'));assert.ok(s.fragmentShader.includes('if (uNightAmt > .001)'));assert.ok(s.fragmentShader.includes('diffuseColor.rgb=lkCol;'));m.dispose();
 const ratio={value:.1},bridge=createRoadMaterial({ratio});bridge.defines={ROAD_BRIDGE:1};specializePlainRoad(bridge);
 const bs={uniforms:{},vertexShader:ShaderLib.lambert.vertexShader,fragmentShader:ShaderLib.lambert.fragmentShader};bridge.onBeforeCompile(bs);
 assert.equal(bridge.defines.ROAD_BRIDGE,1);assert.equal(bs.uniforms.uRoadRatio,ratio);
 assert.ok(bs.vertexShader.includes('transformed.y += roadRise * (uRoadRatio - 1.0);'),'the fast bridge retains raised-crossing height morphs');bridge.dispose();
});
function raw(){const b=new ArrayBuffer(66),v=new DataView(b);v.setUint32(0,0x34524755,true);v.setUint32(4,3,true);v.setUint32(8,3,true);new Uint16Array(b,32,9).set([0,10000,0,8,10000,0,0,10000,8]);new Uint8Array(b,50,9).set([20,20,20,20,148,20,20,20,20]);new Uint16Array(b,60,3).set([0,2,1]);return b;}
for(const phone of [false,true])test(`road specialization respects cue, look and complete detail masks (${phone?'phone unchanged':'desktop'})`,async()=>{
 const b=raw(),base={tileLOD:true,tier:phone?'major':'desktop',x:0,z:0,size:2000,bytes:34,vertices:3,bounds:[0,0,0,1,1,1]},records=[{...base,file:'far',lod:'far',size:8000},{...base,file:'near',lod:'near'}],previous=globalThis.fetch;
 globalThis.fetch=async url=>String(url).endsWith('manifest.json')?{ok:true,json:async()=>({format:'UGR4',records})}:{ok:true,body:{},headers:new Headers({'content-encoding':'gzip'}),arrayBuffer:async()=>b.slice(0)};
 const roads=createRoads({scene:new Scene(),phone,groundCue:'0'}),tick=async height=>{roads.update({x:0,z:0,height});await new Promise(resolve=>setImmediate(resolve));},fast=m=>m.material.name==='road-surface-plain-fast';
 try{
  for(let i=0;i<10;i++)await tick(600);let far=roads.group.children.find(m=>m.name==='roads:far');assert.ok(far);const geometry=far.geometry;assert.equal(fast(far),!phone);
  roads.group.updateMatrixWorld(true);
  assert.equal(roads.occludes(.25,2,.25,0,-1,0,3),true,'fast far roads remain occluders');
  roads.setLook(3);assert.equal(fast(far),false);roads.setLook(2);assert.equal(fast(far),!phone);assert.equal(far.geometry,geometry);
  assert.equal(roads.occludes(.25,2,.25,0,-1,0,3),true,'changing the road material keeps occlusion');
  for(let i=0;i<10;i++)await tick(2);far=roads.group.children.find(m=>m.name==='roads:far');const near=roads.group.children.find(m=>m.name==='roads:near');assert.ok(near.visible);
  roads.group.updateMatrixWorld(true);
  near.visible=false;
  assert.equal(roads.occludes(.25,2,.25,0,-1,0,3),false,'masked far packets stay masked after material splitting');
  near.visible=true;
  assert.equal(roads.occludes(.25,2,.25,0,-1,0,3),true,'the unmasked near mesh still occludes');assert.equal(fast(far),false,'the far packet must retain its tile discard');assert.equal(fast(near),!phone);assert.ok(near.material.id<far.material.id,'near-before-far draw order is retained');
  roads.groundCue.setStrength(.5);await tick(2);assert.ok(roads.groundCue.weight>0);assert.equal(fast(near),false);assert.equal(fast(far),false);
  await tick(600);assert.equal(fast(far),!phone);
 }finally{roads.dispose();globalThis.fetch=previous;}
});
