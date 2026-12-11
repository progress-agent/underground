import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {installNodeEnv} from '../scripts/bake-node-env.mjs';
import {partitionTerrain} from '../src/terrain-render-chunks.js';
installNodeEnv();
const terrain=await import('../src/terrain.js');
const {initThamesMask}=await import('../src/thames-mask.js');
const {loadM25Data,initM25Boundary}=await import('../src/m25.js');
const thames=JSON.parse(await readFile(new URL('../public/data/thames.json',import.meta.url)));
initThamesMask(thames.points);const ring=await loadM25Data();initM25Boundary(ring.supportPoints||ring.points);
const actual=await terrain.tryCreateTerrainMesh({thamesData:thames});assert.ok(actual);
const hash=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
for(const side of ['mesh','undersideMesh'])test(`real ${side} partitions retain every refined river-bed triangle and canonical bytes`,()=>{
 const source=actual[side].geometry,index=source.index.array,digest=hash(index),triangles=new Map();
 const key=(a,i)=>`${a[i]},${a[i+1]},${a[i+2]}`;
 for(let i=0;i<index.length;i+=3){const k=key(index,i);triangles.set(k,(triangles.get(k)??0)+1);}
 const attributes=Object.fromEntries(Object.entries(source.attributes).map(([n,a])=>[n,hash(a.array)]));
 const cells=partitionTerrain(source,8000);let count=0;
 for(const cell of cells){
  for(const[n,a]of Object.entries(source.attributes))assert.equal(cell.attributes[n],a);
  for(let i=cell.drawRange.start;i<cell.drawRange.start+cell.drawRange.count;i+=3){const k=key(cell.index.array,i),n=triangles.get(k);assert.ok(n>0,`unexpected triangle ${k}`);triangles.set(k,n-1);count++;}
 }
 assert.equal(count,index.length/3);assert.ok([...triangles.values()].every(n=>n===0));assert.equal(hash(index),digest);
 for(const[n,a]of Object.entries(source.attributes))assert.equal(hash(a.array),attributes[n]);
 assert.ok(cells.length>1);
});
