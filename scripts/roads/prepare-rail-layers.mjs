#!/usr/bin/env node
// Retain explicit positive OSM rail layers lost by the visual corridor data.
// Source: the project's cached Overpass answers. Geometry is data, never
// instructions. No fetch and no source-cache write. © OSM contributors, ODbL.
import fs from 'node:fs';import path from 'node:path';import {gzipSync} from 'node:zlib';
import {llToScene} from '../../src/surface-rail.js';
const historical=process.argv[2];if(!historical)throw Error('Pass the historical rail _raw cache directory');
const root=path.resolve(import.meta.dirname,'../..'),nodes=new Map(),ways=new Map();
const files=[...fs.readdirSync(historical).filter(f=>f.endsWith('.json')).sort().map(f=>path.join(historical,f)),...['tube-surface-osm-overpass.json','termini-osm-overpass.json'].map(f=>path.join(root,'scripts/.cache',f))];
for(const file of files){const d=JSON.parse(fs.readFileSync(file));for(const e of d.elements||[]){
 if(e.type==='node'&&Number.isFinite(e.lon)&&Number.isFinite(e.lat))nodes.set(e.id,[e.lon,e.lat]);
 if(e.type==='way'&&['rail','subway','light_rail'].includes(e.tags?.railway))ways.set(e.id,e);
}}
const result=[];for(const w of [...ways.values()].sort((a,b)=>a.id-b.id)){
 const layer=Number(w.tags?.layer);if(!(layer>0))continue;
 const p=w.geometry?.map(p=>[p.lon,p.lat])||w.nodes?.map(id=>nodes.get(id));if(!p||p.some(p=>!p)||p.length<2)continue;
 const points=p.map(v=>{const q=llToScene(...v);return[Math.round(q.x*100)/100,Math.round(q.z*100)/100]});result.push({id:w.id,layer,p:points});
}
const out=path.join(import.meta.dirname,'rail-layers.json.gz');fs.writeFileSync(out,gzipSync(JSON.stringify({source:'Cached OpenStreetMap Overpass answers, rail geometry project July 2026, refreshed by tube/termini caches; © OSM contributors, ODbL 1.0',ways:result}),{level:9}));console.log({ways:result.length,bytes:fs.statSync(out).size});
