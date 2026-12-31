import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {MVTLoader} from '@loaders.gl/mvt';
import {pyramid,pack,unpack} from './business-pyramid.mjs';

for(const [type,coordinates] of [
 ['LineString',[[116,39],[116.001,39.001]]],
 ['Polygon',[[[116,39],[116.001,39],[116.001,39.001],[116,39.001],[116,39]]]]
]){
 test(type+' 生成可解析的矢量与非空栅格，保留度量',async()=>{
   const pairs=unpack(await pack(await pyramid([[{type,coordinates},17]],false,AbortSignal.timeout(5000),()=>{})));
   assert.equal(new Set([...pairs.keys()].map(k=>k.split('/')[0])).size,19);
   const last=[...pairs].filter(([k])=>k.startsWith('18/')).map(([,pair])=>pair);
   const rows=last.flatMap(({mvt})=>MVTLoader.parseSync(mvt,{mvt:{coordinates:'local',shape:'geojson'}}));
   assert(rows.some(f=>f.properties.total===17&&f.geometry.type.endsWith(type)));
   assert(last.some(({png})=>inflateSync(png.slice(41,41+new DataView(png.buffer).getUint32(33))).some(n=>n===204)));
 });
}
