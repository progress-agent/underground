import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {roadMeshOccludes} from '../src/road-occlusion.js';

function road(y=0,rise=0){
  const g=new THREE.PlaneGeometry(10,10);g.rotateX(-Math.PI/2);g.translate(0,y,0);
  if(rise)g.setAttribute('roadRise',new THREE.BufferAttribute(new Int16Array(g.attributes.position.count).fill(rise),1));
  g.computeBoundingBox();const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({side:THREE.FrontSide}));m.updateMatrixWorld(true);return m;
}
const down=(x,y,z)=>new THREE.Ray(new THREE.Vector3(x,y,z),new THREE.Vector3(0,-1,0));

test('a drawn road hides only a surface behind its actual front face, without changing buffers',()=>{
  const m=road(2),p=m.geometry.attributes.position.array.slice(),box=m.geometry.boundingBox;
  assert.equal(roadMeshOccludes(m,down(0,5,0),4),true);
  assert.equal(roadMeshOccludes(m,down(0,5,0),2),false);
  assert.equal(roadMeshOccludes(m,new THREE.Ray(new THREE.Vector3(0,0,0),new THREE.Vector3(0,1,0)),4),false);
  m.visible=false;assert.equal(roadMeshOccludes(m,down(0,5,0),4),false);m.visible=true;
  assert.deepEqual(m.geometry.attributes.position.array,p);assert.equal(m.geometry.boundingBox,box);
});

test('the bridge shader height and conservative bounds follow every Master ratio',()=>{
  const m=road(10,8);
  for(const ratio of [1,1/1.1,.1]){
    const y=10+8*(ratio-1),ray=down(0,y+2,0);
    assert.equal(roadMeshOccludes(m,ray,3,{ratio}),true,`drawn bridge at ${ratio}`);
    assert.equal(roadMeshOccludes(m,ray,1,{ratio}),false);
  }
  assert.equal(m.geometry.boundingBox.min.y,10);
});

test('far packets do not occlude through the fragment mask of a complete near tile',()=>{
  const m=road(),ray=down(0,2,0),nearCells=new Float32Array([0]);
  assert.equal(roadMeshOccludes(m,ray,3,{far:true,nearCells,nearCount:1}),false);
  assert.equal(roadMeshOccludes(m,ray,3,{far:false,nearCells,nearCount:1}),true);
  assert.equal(roadMeshOccludes(m,ray,3,{far:true,nearCells,nearCount:0}),true);
  const across=new THREE.Ray(new THREE.Vector3(-1,1,1),new THREE.Vector3(1,-1,0).normalize());
  assert.equal(roadMeshOccludes(m,across,3,{far:true,nearCells,nearCount:1}),false);
  m.position.set(-2001,0,-1);m.updateMatrixWorld(true);
  assert.equal(roadMeshOccludes(m,down(-2001,2,-1),3,{far:true,nearCells:new Float32Array([-257]),nearCount:1}),false);
  // Equal encoded keys are not proof that a long segment stays in one tile.
  m.position.set(1000,0,128000);m.updateMatrixWorld(true);
  const delta=new THREE.Vector3(2000,-2,-256000),long=new THREE.Ray(new THREE.Vector3(0,1,256000),delta.clone().normalize());
  assert.equal(roadMeshOccludes(m,long,delta.length(),{far:true,nearCells:new Float32Array([128]),nearCount:1}),true);
});

test('only the current LOD index and draw range can occlude, in encoded world coordinates',()=>{
  const m=road(1000,800);m.scale.set(.125,.05,.125);m.position.set(2000,-40,-2000);m.updateMatrixWorld(true);
  const ratio=.5,y=-40+(1000+800*(ratio-1))*.05,ray=down(2000,y+2,-2000);
  assert.equal(roadMeshOccludes(m,ray,3,{ratio}),true);
  m.geometry.setDrawRange(0,0);assert.equal(roadMeshOccludes(m,ray,3,{ratio}),false);
  m.geometry.setDrawRange(0,Infinity);const original=m.geometry;m.geometry=new THREE.BufferGeometry();
  assert.equal(roadMeshOccludes(m,ray,3,{ratio}),false);m.geometry=original;
});
