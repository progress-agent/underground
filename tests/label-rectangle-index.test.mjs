import test from 'node:test';
import assert from 'node:assert/strict';
import {createLabelRectangleIndex} from '../src/label-rectangle-index.js';
const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
test('rectangle bins retain strict overlap, insertion order, wide labels and immediate eviction',()=>{
 const index=createLabelRectangleIndex({cellWidth:56,cellHeight:28});
 const a={id:1,bounds:{left:-150,right:150,top:-30,bottom:30}},b={id:2,bounds:{left:150,right:200,top:-30,bottom:30}};
 index.add(a);index.add(b);
 assert.deepEqual(index.overlaps(a.bounds),[a]);
 assert.deepEqual(index.overlaps({left:149,right:151,top:-1,bottom:1}),[a,b]);
 index.remove(a);assert.deepEqual(index.overlaps(a.bounds),[]);index.remove(a);
 index.clear();assert.deepEqual(index.overlaps(b.bounds),[]);
});
test('binned arbitration matches brute-force winners through priority rejection and multi-label evictions',()=>{
 const index=createLabelRectangleIndex(),accepted=[],actual=[];let seed=71287;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 const wins=(item,collisions)=>!collisions.some(q=>item.rank.priority<q.rank.priority||(item.rank.priority===q.rank.priority&&item.rank.distance>=q.rank.distance*.9));
 for(let i=0;i<4000;i++){
  if(i%107===0){index.clear();accepted.length=0;actual.length=0;}
  const x=random()*1800-300,y=random()*1200-200,w=random()*250+5,h=random()*35+4;
  const item={id:i,bounds:{left:x,right:x+w,top:y,bottom:y+h},rank:{priority:Math.floor(random()*4),distance:random()*10000}};
  const brute=accepted.filter(q=>overlap(item.bounds,q.bounds)),fast=index.overlaps(item.bounds);
  assert.deepEqual(fast.map(q=>q.id),brute.map(q=>q.id));assert.equal(wins(item,brute),wins(item,fast));
  if(wins(item,brute)){
   for(const q of brute)accepted.splice(accepted.indexOf(q),1);accepted.push(item);
   for(const q of fast){index.remove(q);actual.splice(actual.indexOf(q),1);}index.add(item);actual.push(item);
  }
  assert.deepEqual(actual.map(q=>q.id),accepted.map(q=>q.id));
 }
});
