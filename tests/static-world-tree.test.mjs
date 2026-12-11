import test from 'node:test';import assert from 'node:assert/strict';import * as THREE from 'three';
import {cacheStaticWorldTree} from '../src/static-world-tree.js';import {installMatrixCache} from '../src/matrix-cache.js';
test('static authored trees skip descendant traversal and retain height, parent, attachment and picking updates',()=>{
 const scene=new THREE.Scene(),root=new THREE.Group(),anchor=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());
 anchor.position.set(3,4,5);mesh.position.y=2;anchor.add(mesh);root.add(anchor);scene.add(root);installMatrixCache(scene);
 const cache=cacheStaticWorldTree(root),native=mesh.updateMatrixWorld;let visits=0;mesh.updateMatrixWorld=function(force){visits++;return native.call(this,force);};
 scene.updateMatrixWorld();assert.equal(visits,1);const before=mesh.matrixWorld.clone();
 for(let i=0;i<100;i++)scene.updateMatrixWorld();assert.equal(visits,1);assert.deepEqual(mesh.matrixWorld,before);
 anchor.scale.y=3;cache.invalidate();scene.updateMatrixWorld();assert.equal(mesh.matrixWorld.elements[13],10);
 scene.position.x=7;scene.updateMatrixWorld();assert.equal(mesh.matrixWorld.elements[12],10);
 const late=new THREE.Object3D();late.position.y=9;root.add(late);scene.updateMatrixWorld();assert.equal(late.matrixWorld.elements[13],9);
 root.remove(late);const parent=new THREE.Group();parent.position.z=12;scene.add(parent);parent.add(root);scene.updateMatrixWorld();assert.equal(mesh.matrixWorld.elements[14],17);
 anchor.scale.y=5;cache.invalidate();mesh.updateWorldMatrix(true,false);assert.equal(mesh.matrixWorld.elements[13],14);
 cache.dispose();anchor.scale.y=6;scene.updateMatrixWorld(true);assert.equal(mesh.matrixWorld.elements[13],16);
});
