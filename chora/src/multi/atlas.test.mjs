import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planAtlas,atlasSource,downloadAtlas} from '../region-atlas.mjs';
import {ahead} from './globe/lookahead.mjs';

test('regional plans bound all three sources, reject invalid and excessive regions',()=>{
 const bounds=[139.11,35.21,139.12,35.22];
 const plan=planAtlas(bounds,10,14);
 assert.equal(new Set(plan.keys).size,plan.vector+plan.image+plan.dem);
 assert.ok(plan.keys.includes('i/0/0/0'));
 for(const [kind,z] of [['i',8],['v',14],['d',12]]){
   const src=atlasSource({bounds,min:10,max:14},kind);
   assert.equal(src.maxzoom,z);
   assert.ok(plan.keys.some(k=>k.startsWith(kind+'/'+z+'/')));
 }
 assert.throws(()=>planAtlas([170,40,-170,42],4,5),/日界线/);
 assert.throws(()=>planAtlas([-170,-80,170,80],2,7),/超过/);
});
test('aborted requests never publish a region',async()=>{
 await assert.rejects(downloadAtlas('sample',{bounds:[2,3,2.1,3.1],min:2,max:5},AbortSignal.abort(),()=>{}),{name:'AbortError'});
});
test('camera direction, speed, zoom and antimeridian affect prediction',()=>{
 const from={lng:0,lat:0,time:0,bearing:0,zoom:10};
 const next=(lng,zoom=10)=>ahead(from,{...from,time:400,lng,zoom});
 assert.equal(next(0),undefined);
 assert.ok(next(-0.02)[1]<next(0.02)[1]);
 assert.ok(next(0.06)[1]>next(0.02)[1]);
 assert.ok(next(0.02,11)[0]>next(0.02)[0]);
 assert.ok(ahead({...from,lng:179.98},{...from,lng:-179.99,time:400})[1]<5);
});
