import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {overviewReader} from '../../src/base-overview.mjs';
const atlas=JSON.parse(await readFile(new URL('./overview.json',import.meta.url),'utf8'));
const read=overviewReader(atlas);
test('public overview contains each XYZ address once, with only physical features and city labels',async()=>{
 let count=0;
 const layers=new Set();
 for(let z=0;z<=atlas.maxzoom;z++)for(let x=0;x<2**z;x++)for(let y=0;y<2**z;y++){
   const url='choraoverview://world/'+[z,x,y].join('/');
   const {data}=await read({url},new AbortController());
   const tile=new VectorTile(new Pbf(new Uint8Array(data)));
   for(const [key,layer] of Object.entries(tile.layers)){
     layers.add(key);
     for(let i=0;i<layer.length;i++){
       const f=layer.feature(i);
       assert.deepEqual(Object.keys(f.properties).sort(),key==='populated_places_simple'?['name','rank']:[]);
       assert(f.loadGeometry().length);
     }
   }
   count++;
 }
 assert.deepEqual([...layers].sort(),['lakes','land','populated_places_simple']);
 assert.equal(Object.keys(atlas.tiles).length,count);
});
test('overview reader rejects other providers, invalid zoom, parameters and cancelled loads',async()=>{
 for(const url of ['https://example.org/0/0/0','choraoverview://world/0/1/1','choraoverview://world/4/0/0','choraoverview://world/0/0/0?q=1'])
   await assert.rejects(read({url},new AbortController()),/瓦片/);
 await assert.rejects(read({url:'choraoverview://world/0/0/0'},{signal:AbortSignal.abort()}),{name:'AbortError'});
});

import {readerAtlas} from './history-package.mjs';
test('轻量概览逐瓦片保留全部陆地湖泊的几何、顺序和坐标精度',async()=>{
 const compact=readerAtlas(atlas);
 assert.equal(compact.maxzoom,atlas.maxzoom);
 assert.deepEqual(Object.keys(compact.tiles),Object.keys(atlas.tiles));
 const reduced=overviewReader(compact);
 for(const key of Object.keys(atlas.tiles)){
   const tile=async get=>new VectorTile(new Pbf(new Uint8Array((await get({url:'choraoverview://world/'+key},new AbortController())).data)));
   const [a,b]=await Promise.all([tile(read),tile(reduced)]);
   assert.deepEqual(Object.keys(b.layers),Object.keys(a.layers).filter(k=>['land','lakes'].includes(k)));
   for(const [name,layer] of Object.entries(b.layers)){
     const src=a.layers[name];
     assert.equal(layer.extent,src.extent);
     assert.equal(layer.length,src.length);
     for(let i=0;i<layer.length;i++)assert.deepEqual(layer.feature(i).loadGeometry(),src.feature(i).loadGeometry());
   }
 }
});
