import {test,expect} from '@playwright/test';

test('an evicted phone instance buffer reuploads with identical pixels',async({page})=>{
 // Keep the renderer isolated so the allocation/readback belongs to this
 // fixture, while importing the production batching and installed Three.
 await page.route('**/batch-residency-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'}));
 await page.goto('/batch-residency-fixture');
 const result=await page.evaluate(async()=>{
  const T=await import('/node_modules/three/build/three.module.js');
  const {createPhoneCityBatches}=await import('/src/phone-city-batches.js');
  const renderer=new T.WebGLRenderer({antialias:false});renderer.setSize(96,96);
  const gl=renderer.getContext(),buffers=new Map(),bound=new Map();
  const bind=gl.bindBuffer.bind(gl),upload=gl.bufferData.bind(gl),remove=gl.deleteBuffer.bind(gl);
  let deletedVaos=0;const removeVao=gl.deleteVertexArray.bind(gl);
  gl.deleteVertexArray=vao=>{deletedVaos++;return removeVao(vao);};
  gl.bindBuffer=(target,buffer)=>{bound.set(target,buffer);return bind(target,buffer);};
  gl.bufferData=(target,array,...rest)=>{buffers.set(bound.get(target),typeof array==='number'?array:array.byteLength);return upload(target,array,...rest);};
  gl.deleteBuffer=buffer=>{buffers.delete(buffer);return remove(buffer);};
  const bytes=()=>[...buffers.values()].reduce((a,b)=>a+b,0);
  const scene=new T.Scene(),parent=new T.Group();scene.add(parent);
  const geometry=new T.BoxGeometry(.8,.8,.8),material=new T.MeshBasicMaterial({color:0x39ab78});
  const baseBytes=Object.values(geometry.attributes).reduce((n,a)=>n+a.array.byteLength,0)+geometry.index.array.byteLength;
  // A separate last draw leaves the batch VAO unbound, as the composer's
  // output pass does. deleteBuffer alone must not leave its old VAO alive.
  const marker=new T.Mesh(new T.PlaneGeometry(.1,.1),new T.MeshBasicMaterial({color:0xffffff}));
  marker.position.set(2,-1,0);marker.renderOrder=2;scene.add(marker);
  const sources=[1,3].map(x=>{
   const mesh=new T.InstancedMesh(geometry,material,1);mesh.setMatrixAt(0,new T.Matrix4().makeTranslation(x,0,0));
   mesh.computeBoundingBox();mesh.computeBoundingSphere();parent.add(mesh);return mesh;
  });
  let clock=0;const batches=createPhoneCityBatches({now:()=>clock});batches.prepare(sources,true);
  const batch=parent.children.find(m=>m.name.startsWith('phone-city-batch'));
  const camera=new T.PerspectiveCamera(45,1,.1,100);
  const face=visible=>{camera.position.set(2,1,8);camera.lookAt(2,0,visible?0:20);camera.updateMatrixWorld(true);};
  const draw=()=>{batches.begin(true,camera,false);renderer.render(scene,camera);batches.end();const pixels=new Uint8Array(96*96*4);gl.readPixels(0,0,96,96,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels;};
  face(true);const before=draw(),resident=bytes(),firstAttribute=batch.instanceMatrix,initialVaoDeletes=deletedVaos;
  face(false);draw();clock=4999;draw();const grace=bytes();clock=5000;draw();const evicted=bytes(),evictionVaoDeletes=deletedVaos-initialVaoDeletes;
  face(true);const after=draw(),restored=bytes();
  let changed=0,coloured=0;for(let i=0;i<before.length;i+=4){if(before[i]!==after[i]||before[i+1]!==after[i+1]||before[i+2]!==after[i+2])changed++;if(before[i]||before[i+1]||before[i+2])coloured++;}
  const ext=gl.getExtension('WEBGL_debug_renderer_info'),gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null;
  const error=gl.getError(),attributeRenewed=batch.instanceMatrix!==firstAttribute;
  renderer.dispose();geometry.dispose();material.dispose();marker.geometry.dispose();marker.material.dispose();
  return{resident,grace,evicted,restored,changed,coloured,gpu,error,attributeRenewed,baseBytes,evictionVaoDeletes};
 });
 expect(result.gpu).toContain('Metal');
 expect(result.coloured).toBeGreaterThan(50);
 expect(result.grace).toBe(result.resident);
 expect(result.resident-result.evicted).toBe(2*16*4+result.baseBytes);
 expect(result.evictionVaoDeletes).toBeGreaterThan(0);
 expect(result.restored).toBe(result.resident);
 expect(result.attributeRenewed).toBe(true);
 expect(result.changed).toBe(0);
 expect(result.error).toBe(0);
});
