import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {baseCorners,dryBaseGap,groundCondition} from '../scripts/buildings/ground-clearance.mjs';
import {buildingShape} from '../scripts/buildings/shape.mjs';
import {refitClearance,refitExact} from '../scripts/buildings/clearance.mjs';
const rect={x:0,z:0,width:10,depth:10,theta:0,baseM:2};
test('dry foundation gaps use displayed Master 1.1 metres and Float32 plan matrices',()=>{
 const r={...rect,x:10000.123456,theta:.12345},corners=baseCorners(r);
 assert.equal(corners.length,4);assert.equal((corners[0][0]+corners[3][0])/2,Math.fround(r.x));
 assert.ok(Math.abs(dryBaseGap(rect,{terrainAt:()=>5})-1.1)<1e-12);
});
test('wet, supported and enclosed corners do not inflate the dry gap',()=>{
 const terrainAt=({x,z})=>x<0&&z<0?-100:10;
 assert.equal(dryBaseGap(rect,{terrainAt,wetAt:(x,z)=>x<0&&z<0}),0);
 assert.equal(dryBaseGap(rect,{terrainAt,insideAt:(x,z)=>x<0&&z<0}),0);
 assert.equal(dryBaseGap(rect,{terrainAt,supportAt:()=>10}),0);
 assert.ok(dryBaseGap(rect,{terrainAt})>20);
});
test('ground acceptance retains the preview allowance and an optional stricter site ceiling',()=>{
 const sampler={terrainAt:({x})=>x<10?5:x<30?4:2},ordinary=groundCondition(rect,sampler,42),strict=groundCondition(rect,sampler,42,1.2);
 assert.equal(ordinary(rect),true);assert.equal(ordinary({...rect,x:20}),true);
 assert.equal(ordinary({...rect,x:40}),false);
 assert.equal(strict(rect),true);assert.equal(strict({...rect,x:20}),false);
 // A new fit cannot borrow an exclusion from a neighbour which may itself move.
 assert.equal(groundCondition(rect,{...sampler,insideAt:()=>true},42)({...rect,x:20}),false);
});
test('the fitter takes the next safe rectangle when the best road fit floats, and retains the reference if none can pass',()=>{
 const f=JSON.parse(fs.readFileSync(new URL('./fixtures/building-clearance.json',import.meta.url))),r=buildingShape(f.source),drawn={...f.drawn,baseM:0};
 const best=refitClearance(r,drawn,f.obstacles)||refitExact(r,drawn,f.obstacles);assert.ok(best);
 const bad=baseCorners(best)[0],sampler={terrainAt:({x,z})=>Math.hypot(x-bad[0],z-bad[1])<.01?-10:0},accept=groundCondition(drawn,sampler,42);
 assert.equal(accept(best),false);
 const next=refitClearance(r,drawn,f.obstacles,null,accept)||refitExact(r,drawn,f.obstacles,null,accept);
 assert.ok(next);assert.ok(accept(next));assert.notDeepEqual(next,best);
 assert.equal(refitClearance(r,drawn,f.obstacles,null,()=>false),null);
 assert.equal(refitExact(r,drawn,f.obstacles,null,()=>false),null);
});
