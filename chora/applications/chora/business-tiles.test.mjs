import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {MVTLoader} from '@loaders.gl/mvt';
import {pyramid,pack,unpack,reader} from './business-pyramid.mjs';
import {tileIntent} from './business-tiles.mjs';
import {binding,saveTiles,readTiles,filename,listTiles,removeTiles} from './business-store.mjs';
const points=[[0,0,2],[116,39,8],[-70,-10,3]];
const build=rows=>pyramid(rows,false,new AbortController().signal,()=>{});
const draft='chora-edit-'+'b'.repeat(32);
test('两种格式 19 级逐层解码和分区，二进制回放与空瓦片',async()=>{
 const pairs=unpack(await pack(await build(points)));
 for(let z=0;z<=18;z++){
   let count=0,total=0,visible=0;
   for(const [key,{png,mvt}] of pairs){
     if(!key.startsWith(z+'/'))continue;
     for(const f of MVTLoader.parseSync(mvt,{mvt:{shape:'geojson',coordinates:'local'}})){
       count+=f.properties.count;total+=f.properties.total;
     }
     const view=new DataView(png.buffer,png.byteOffset);
     const pixels=inflateSync(png.slice(41,41+view.getUint32(33)));
     for(let i=0;i<16;i++)for(let j=0;j<16;j++)if(pixels[i*65+j*4+4])visible++;
   }
   assert.deepEqual([count,total],[3,13]);assert(visible>0);
 }
 const r=reader(pairs,'v1');
 const mvt=await r.read('https://example.org/chora-tiles/private/18/0/0.mvt?formatTiles=mvt');
 assert.equal(MVTLoader.parseSync(await mvt.arrayBuffer(),{mvt:{shape:'geojson'}}).length,0);
 await assert.rejects(r.read('https://example.org/chora-tiles/sample/1/0/0.png'));
});
test('拒绝越界、空数据、非数值及中断任务',async()=>{
 for(const rows of [[],[[180,0,1]],[[0,86,1]],[[10,20,NaN]]])await assert.rejects(build(rows));
 await assert.rejects(pyramid(points,true,AbortSignal.abort(),()=>{}),{name:'AbortError'});
});
test('按应用账号来源绑定，冲突不覆盖，按修订定向清理',async()=>{
 const scope=['domain','owner','app'],key=await binding(scope,points),path=filename(draft,'layer1');
 const pairs=await build(points);
 let stored;
 const metadata={path,type:'file',revision:'r1'};
 const files={async writeFile(p,data,c){
   assert.equal(p,path);
   if(stored&&c.ifMatch!=='r1')throw Object.assign(Error(),{status:412});
   stored=data;return metadata;
 },async readFile(){return {data:stored,metadata}},async listFiles(){return {entries:[metadata,{...metadata,path:'other/user.bin'}]}},
 async remove(p,c){assert.equal(p,path);assert.equal(c.ifMatch,'r1');stored=null}};
 await saveTiles(files,path,key,pairs,'RasterTile',null,()=>{});
 const restored=await readTiles(files,metadata,key);
 assert.equal(restored.mode,'RasterTile');assert.equal(restored.pairs.size,pairs.size);
 for(const other of [['domain','other','app'],['domain','owner','other'],['other','owner','app']])
   assert.equal((await readTiles(files,metadata,await binding(other,points))).pairs,null);
 assert.equal((await readTiles(files,metadata,await binding(scope,points.slice(1)))).pairs,null);
 await assert.rejects(saveTiles(files,path,key,pairs,'VectorTile','stale',()=>{}),{status:412});
 assert.throws(()=>filename(draft,'../other'));
 assert.equal((await listTiles(files,draft)).size,1);await removeTiles(files,draft);assert.equal(stored,null);
});
test('快捷助手只接受明确图层动作，不执行文本删除、外部地址和复合指令',()=>{
 assert.equal(tileIntent('生成矢量瓦片'),'VectorTile');
 assert.equal(tileIntent('生成栅格瓦片并保存'),'RasterTile');
 assert.equal(tileIntent('更新瓦片'),'rebuild');
 for(const x of ['删除瓦片','把它改成红色','上传到 https://example.org','矢量瓦片并删除原图'])assert.equal(tileIntent(x),null);
});
test('地理助手可识别明确的双格式业务图层请求',()=>{
 assert.equal(tileIntent('请根据当前图层的业务数据自动生成并保存矢量瓦片和栅格瓦片'),'VectorTile');
 assert.equal(tileIntent('请帮我将当前点图层切换为栅格瓦片'),'RasterTile');
 assert.equal(tileIntent('不要生成矢量瓦片'),null);
});
test('两个已保存图层同时刷新时串行完成，复核失败停止展示',async()=>{
 const {businessTiles}=await import('./business-tiles.mjs');
 const {shallowReactive,ref}=await import('vue');
 const layers=['one','two'].map(id=>({id,source:id,type:'Point'}));
 const rows=shallowReactive({one:[1],two:[1]});
 const s={rows,p:{layers,sources:layers.map(l=>({id:l.id,kind:'ontology'}))},filters:new Map(),errors:{},loading:{},message:ref(''),
   rendered:ref({value:{}})};
 s.rendered.value=Object.fromEntries(layers.map(l=>[l.id,{source:{id:l.id},data:[{position:[116,40],value:1}]}]));
 const saved=new Map();
 let writes=0;
 const files={async listFiles(){return {entries:[]}},async writeFile(path,data){
   const metadata={path,revision:String(++writes)};saved.set(path,{data,metadata});return metadata},
   async readFile(path){return saved.get(path)}};
 const tiles=businessTiles({files,draft,scope:['domain','owner','app'],verify:async()=>{},signal:new AbortController().signal},s);
 const wait=async predicate=>{
   for(let i=0;i<200&&!predicate();i++)await new Promise(resolve=>setTimeout(resolve,10));
   assert(predicate());
 };
 for(const l of layers){assert(tiles.execute(l,'生成矢量瓦片'));await wait(()=>!!tiles.get(l))}
 for(const l of layers){
   s.rendered.value[l.id].data.push({position:[116,41],value:1});
   rows[l.id]=[1,2];
 }
 await wait(()=>writes===4&&layers.every(l=>tiles.get(l)));
 tiles.invalidate();
 assert(layers.every(l=>!tiles.get(l)));tiles.dispose();
});
