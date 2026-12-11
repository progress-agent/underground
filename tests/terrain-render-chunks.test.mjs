import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { partitionTerrain, installTerrainRenderChunks } from '../src/terrain-render-chunks.js';

test('terrain chunks retain every ordered triangle and all attribute bytes, including boundary straddles', () => {
  const g = new THREE.PlaneGeometry(350, 220, 17, 13).rotateX(-Math.PI/2);
  g.setAttribute('mask', new THREE.Uint8BufferAttribute(Uint8Array.from({length:g.attributes.position.count},(_,i)=>i%256),1,true));
  const before = g.index.array.slice(), chunks = partitionTerrain(g,50), seen = new Map();
  const key=(a,i)=>[a[i],a[i+1],a[i+2]].join(',');
  for(let i=0;i<before.length;i+=3)seen.set(key(before,i),(seen.get(key(before,i))??0)+1);
  for(const c of chunks){
    for(const name of Object.keys(g.attributes))assert.equal(c.attributes[name],g.attributes[name]);
    for(let i=c.drawRange.start;i<c.drawRange.start+c.drawRange.count;i+=3){const k=key(c.index.array,i);assert.ok(seen.get(k)>0);seen.set(k,seen.get(k)-1);}
    for(const i of c.index.array.subarray(c.drawRange.start,c.drawRange.start+c.drawRange.count))assert.ok(c.boundingBox.containsPoint(new THREE.Vector3().fromBufferAttribute(g.attributes.position,i)));
  }
  assert.ok(chunks.length>1);assert.ok(chunks.every(c=>c.index===chunks[0].index));assert.ok([...seen.values()].every(n=>n===0));assert.deepEqual(g.index.array,before);
  assert.throws(()=>partitionTerrain(g,0));
});

test('render substitution restores canonical objects and tracks material, transforms, visibility and shadows', () => {
  const scene=new THREE.Scene(), mesh=new THREE.Mesh(new THREE.PlaneGeometry(500,500,10,10).rotateX(-Math.PI/2),new THREE.MeshBasicMaterial());
  const other=new THREE.Group();scene.add(mesh,other);const original=scene.children;
  const system=installTerrainRenderChunks(scene,[mesh],{cellSize:100});
  while(!system.entries.length)system.prepare();
  const renderIndex=system.entries[0].cells[0].index,bytes=renderIndex.array.slice();
  renderIndex.onUploadCallback();assert.deepEqual(renderIndex.array,bytes,'context restoration rebuilds exact index bytes');
  renderIndex.onUploadCallback();assert.deepEqual(renderIndex.array,bytes);
  mesh.position.set(12,7,4);mesh.scale.y=3;mesh.receiveShadow=true;mesh.material=new THREE.MeshBasicMaterial({color:'red'});scene.updateMatrixWorld(true);
  const camera=new THREE.PerspectiveCamera(60,1,1,2000);camera.position.set(0,400,600);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  scene.onBeforeRender(null,scene,camera,null);
  assert.ok(scene.children.length>=2);assert.ok(!scene.children.includes(mesh));assert.ok(scene.children.includes(other));
  for(const c of scene.children.filter(c=>c.isMesh)){assert.equal(c.material,mesh.material);assert.deepEqual(c.matrixWorld,mesh.matrixWorld);assert.equal(c.receiveShadow,true);}
  scene.onAfterRender();assert.equal(scene.children,original);assert.equal(mesh.parent,scene);
  mesh.visible=false;scene.onBeforeRender(null,scene,camera,null);assert.deepEqual(scene.children,[other]);scene.onAfterRender();
  mesh.visible=true;mesh.material.depthWrite=false;
  scene.onBeforeRender(null,scene,camera,null);assert.ok(scene.children.includes(mesh));scene.onAfterRender();
  mesh.material.depthWrite=true;camera.position.set(0,1000,0);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
  scene.onBeforeRender(null,scene,camera,null);
  assert.equal(scene.children.filter(c=>c.isMesh).length,1,'all visible cells coalesce to one draw');
  assert.equal(scene.children.find(c=>c.isMesh).geometry.drawRange.count,mesh.geometry.index.count);
  scene.onAfterRender();system.dispose();assert.equal(scene.children,original);
});
