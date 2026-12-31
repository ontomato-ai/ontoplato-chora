import {test} from 'node:test';
import assert from 'node:assert/strict';
import {receiptPages} from './preview-batch.mjs';
import {openingCameras} from './preview-camera.mjs';
import {captureCameras,draftCamera} from '../../portable/draft-camera.mjs';

const page='/api/data-query/data/getWholeClassDataByPage',cur='/api/data-query/user/getCur';
const options={method:'POST',body:{classname:'station',pagenum:1,filters:['north']}};
test('transfer one matching parent page only within a verified receipt',async()=>{
 let count=0,id=1;
 const controller=new AbortController();
 const api=async path=>path===cur?{data:{id,domainId:2}}:{data:[++count]};
 for(const n of [1,4]){
   const batch=receiptPages(api,controller.signal);
   const original=await batch.request(page,options);
   original.data.length=0;
   await batch.request(cur);
   batch.next();
   await batch.request(cur);
   await batch.request(page,{...options,body:{...options.body,pagenum:2}});
   assert.deepEqual((await batch.request(page,options)).data,[n]);
   assert.equal((await batch.request(page,options)).data[0],n+2);
   batch.clear();
   id++;
   await assert.rejects(batch.request(cur),/账号/);
 }
 controller.abort();
 await assert.rejects(receiptPages(api,controller.signal).request(page,options),{name:'AbortError'});
});
test('failed pages and different filters cannot be replayed',async()=>{
 let n=0;
 const batch=receiptPages(async path=>{
   if(path===cur)return {data:{id:1,domainId:2}};
   if(!n++)throw Error('denied');
   return n;
 },new AbortController().signal);
 await batch.request(cur);
 await assert.rejects(batch.request(page,options),/denied/);
 await batch.request(page,{...options,body:{...options.body,filters:[]}});
 batch.next();
 assert.equal(await batch.request(page,options),3);
});
const view={center:[15,30],zoom:5,bearing:-10,pitch:24};
test('capture independent views without replacing pinned maps or accepting bad coordinates',()=>{
 const maps=[{id:'a'},{id:'b',keepCamera:true},{id:'c'}];
 captureCameras(maps,new Map(maps.map(m=>[m.id,{camera:()=>m.id==='c'?{}:view}])));
 assert.deepEqual(maps,[{id:'a',...view},{id:'b',keepCamera:true},{id:'c'}]);
 assert.equal(draftCamera({...view,center:[1,91]}),undefined);
 assert.equal(draftCamera({...view,zoom:NaN}),undefined);
});
test('legacy view is scoped by saved digest, immutable, and denied on permission error',async()=>{
 const store=new Map(),signal=new AbortController().signal;
 const key={session:'s',stepId:'r',digest:'a'.repeat(64)};
 const files={async readFile(p){
   if(!store.has(p))throw Object.assign(Error(),{status:404});
   return {data:new Blob([store.get(p)]),metadata:{mime:'application/json'}};
 },async writeFile(p,text,opt){assert.deepEqual(opt,{ifNoneMatch:'*'});store.set(p,text)}};
 const open=()=>openingCameras(files,key,[{id:'map'}],signal,assert.fail);
 const first=await open();
 first.fitted('map',{...view,rows:[1]});
 first.fitted('map',{...view,zoom:12});
 assert.deepEqual((await open()).get('map'),view);
 key.digest='b'.repeat(64);
 assert.equal((await open()).get('map'),undefined);
 files.readFile=async()=>{throw Object.assign(Error('denied'),{status:403})};
 await assert.rejects(open(),/denied/);
 assert.equal(await openingCameras(files,key,[{id:'map',...view}],signal,assert.fail),undefined);
});
import {preloadCameras} from './preview-camera.mjs';
test('idle metadata read does not write, and respects cancellation at expansion',async()=>{
 let reads=0;
 const files={async readFile(){reads++;return {metadata:{mime:'application/json'},data:new Blob([JSON.stringify({map:view})])}},writeFile:assert.fail};
 const open=preloadCameras(files,{session:'s',stepId:'r',digest:'c'.repeat(64)},[{id:'map'}]);
 const controller=new AbortController();
 controller.abort();
 await assert.rejects(open(controller.signal,assert.fail),{name:'AbortError'});
 assert.deepEqual((await open(new AbortController().signal,assert.fail)).get('map'),view);
 assert.equal(reads,1);
});
