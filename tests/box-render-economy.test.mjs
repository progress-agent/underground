import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {patchBoxNormals,prepareBoxFaces,installBoxFaceCull} from '../src/box-render-economy.js';

function fixture(){const g=new THREE.BoxGeometry(1,1,1).translate(0,.5,0),m=new THREE.Mesh(g,new THREE.MeshStandardMaterial());m.boundingBox=new THREE.Box3(new THREE.Vector3(-10,100,-10),new THREE.Vector3(10,200,10));return m;}
const faces=g=>{const a=[];for(let i=0;i<g.index.count;i+=3)a.push([g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2)].join(','));return a.sort();};
test('box index retains every oriented face and the base pivot, with the bottom last',()=>{
 const m=fixture(),g=m.geometry,before=faces(g),position=g.attributes.position.array.slice();assert.ok(prepareBoxFaces(g));assert.deepEqual(faces(g),before);assert.deepEqual(g.attributes.position.array,position);g.computeBoundingBox();assert.equal(g.boundingBox.min.y,0);assert.equal(g.boundingBox.max.y,1);
 for(let i=30;i<36;i++)assert.equal(g.attributes.normal.getY(g.index.getX(i)),-1);
 const index=g.index.array.slice();assert.ok(prepareBoxFaces(g));assert.deepEqual(g.index.array,index);
});
test('only a main view above the complete tile omits bottom faces, then restores the shared range',()=>{
 const m=fixture(),g=m.geometry,camera=new THREE.PerspectiveCamera();installBoxFaceCull(m);
 for(const y of [199,200,201,-100]){camera.position.y=y;m.onBeforeRender(null,null,camera,g,m.material,null);assert.equal(g.drawRange.count,y>=200?30:Infinity);m.onAfterRender(null,null,camera,g,m.material,null);assert.equal(g.drawRange.count,Infinity);}
 // Shadows have separate hooks and always see all 36 indices.
 m.onBeforeShadow();assert.equal(g.index.count,36);assert.equal(g.drawRange.count,Infinity);
});
test('fitted foundations, wireframe, double-sided and replacement geometry retain all faces',()=>{
 for(const kind of ['foundation','wireframe','double','replacement','custom-range']){
  const m=fixture(),g=m.geometry,camera=new THREE.PerspectiveCamera();camera.position.y=10000;installBoxFaceCull(m);
  if(kind==='foundation')g.setAttribute('reservoirBase',new THREE.Float32BufferAttribute(new Float32Array(96),4));
  if(kind==='wireframe')m.material.wireframe=true;if(kind==='double')m.material.side=THREE.DoubleSide;
  if(kind==='replacement')m.geometry=g.clone();if(kind==='custom-range')g.setDrawRange(3,12);
  const actual=m.geometry,before={...actual.drawRange};m.onBeforeRender(null,null,camera,actual,m.material,null);assert.deepEqual(actual.drawRange,before,kind);m.onAfterRender(null,null,camera,actual,m.material,null);assert.deepEqual(actual.drawRange,before,kind);
 }
});
test('existing draw hooks run and observe the restored complete range',()=>{
 const m=fixture(),camera=new THREE.PerspectiveCamera();camera.position.y=10000;const calls=[];m.onBeforeRender=()=>calls.push(['before',m.geometry.drawRange.count]);m.onAfterRender=()=>calls.push(['after',m.geometry.drawRange.count]);installBoxFaceCull(m);m.onBeforeRender(null,null,camera,m.geometry,m.material,null);m.onAfterRender(null,null,camera,m.geometry,m.material,null);assert.deepEqual(calls,[['before',Infinity],['after',Infinity]]);
});
test('orthogonal box normals preserve lighting direction through yaw, aspect and Master',()=>{
 const axes=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
 for(const yaw of [0,.17,.7,1.3])for(const scale of [[3,50,12],[40,2,.5]])for(const master of [1,1.1,10]){
  const matrix=new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(...scale)),instance=new THREE.Matrix3().setFromMatrix4(matrix),inverse=new THREE.Matrix3().getNormalMatrix(matrix),view=new THREE.Matrix4().makeRotationX(.4).scale(new THREE.Vector3(1,master/5,1)),normal=new THREE.Matrix3().getNormalMatrix(view);
  for(const axis of axes){const expected=axis.clone().applyMatrix3(inverse).applyMatrix3(normal).normalize(),actual=axis.clone().applyMatrix3(instance).applyMatrix3(normal).normalize();assert.ok(expected.distanceTo(actual)<1e-12);}
 }
 const shader={vertexShader:'#include <defaultnormal_vertex>'};patchBoxNormals(shader);assert.match(shader.vertexShader,/defined\(USE_INSTANCING\)/);assert.match(shader.vertexShader,/#else\s+#include <defaultnormal_vertex>/);
});
