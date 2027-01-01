import test from 'node:test';
import assert from 'node:assert/strict';
import {launchReads,previewReady,singleFlight,warmSlot,transient,readPreview} from './preview-runtime.mjs';
import {sessionDirectory} from './sessions.mjs';

test('one receipt shares metadata but checks identity again and reads rows every time',async()=>{
 let count=0;
 const api=singleFlight(async()=>++count);
 const a=api('/user/getCur');
 assert.equal(a,api('/user/getCur'));
 assert.notEqual(await a,await api('/user/getCur'));
 assert.equal(await api('/query/schema',{body:{id:1}}),await api('/query/schema',{body:{id:1}}));
 assert.notEqual(await api('/query/schema',{body:{id:1}}),await api('/query/schema',{body:{id:2}}));
 assert.notEqual(await api('/rows'),await api('/rows'));
});
test('evict oldest parked board and keep the active one',()=>{
 const slot=warmSlot(),evicted=[];
 const list=[1,2,3,4].map(i=>()=>evicted.push(i));
 list.slice(0,3).forEach(slot.claim);
 slot.drop(list[1]);slot.claim(list[3]);
 assert.deepEqual(evicted,[1]);
});
test('transient failures exclude authorization, missing artifacts and validation errors',()=>{
 for(const status of [401,403,404,409,422])assert.equal(transient({status}),false);
 for(const status of [408,429,502,503,504])assert.equal(transient({status}),true);
});
test('favorite, pending check, mismatched and stale confirmation never reach history operation',async t=>{
 const ref=value=>({value});
 let calls=0,resolve;
 const pending=new Promise(done=>{resolve=done});
 for(const [name,fn] of Object.entries({ref,shallowRef:ref,computed:ref,watch:()=>{},onMounted:()=>{},onBeforeUnmount:()=>{},nextTick:async()=>{},usePanelOperation:()=>()=>{calls++}})){
   globalThis[name]=fn;t.after(()=>{delete globalThis[name]});
 }
 const dir=sessionDirectory({session:ref(''),data:ref({agentId:'test'}),deletionInfo:()=>pending,
   canDelete:()=>true,change:async()=>{calls++;return false}});
 dir.editBox.value={showModal(){},querySelector:()=>({select(){}})};
 const row={primaryKey:'unit-123456',fields:{favorite:true}};
 dir.current.value=row;
 await dir.beginAction('remove');
 assert.equal(dir.deletion.value,null);
 row.fields.favorite=false;
 await dir.beginAction('remove');
 dir.draftTitle.value='123456';
 await dir.applyAction('remove');
 resolve('linked');await pending;
 assert.equal(dir.deletion.value.pending,false);
 dir.draftTitle.value='xxxxxx';await dir.applyAction('remove');
 dir.draftTitle.value='123456';dir.current.value={...row,primaryKey:'other-123456'};
 await dir.applyAction('remove');
 assert.equal(calls,0);
});
test('aggregated source errors retain HTTP status, including forbidden',async()=>{
 const {readPreview}=await import('./preview-runtime.mjs');
 for(const status of [503,403]){
   const transport=async()=>{throw Object.assign(Error('unavailable'),{status})};
   await assert.rejects(readPreview(transport,async api=>{
     try{await api('/rows')}catch{throw Error('partial rows')}
   }),{status});
 }
});

import {previewKey,savedPreview} from './preview-runtime.mjs';
test('saved preview belongs to an owner, receipt and saved revision, never to live samples',async()=>{
 const item={owner:{id:'1',domainId:'a'},ref:'session.run.file.hash',facts:{live:{stamp:'a'}}};
 const key=await previewKey(item);
 assert.deepEqual(await previewKey({...item,facts:{live:{stamp:'b'}},plan:{title:'unsaved'}}),key);
 for(const change of [{owner:{id:'1',domainId:'b'}},{ref:'session.run.other.hash'},{prior:{revision:'1'}},{session:{draft:{revision:1}}}])
   assert.notDeepEqual(await previewKey({...item,...change}),key);
 const saved=revision=>previewKey({...item,restored:{},session:{draft:{revision}}});
 assert.notDeepEqual(await saved(1),await saved(2));
 assert.deepEqual(await savedPreview(item,{getRound:async(s,r,d,opts)=>{
   assert.deepEqual([s,r,d,opts.immutable],['session','run',key.digest,true]);return {layoutVersion:1,image:'saved'};
 }}),{key,image:'saved'});
});
test('both local and remote readers omit the default layout version',async()=>{
 const item={ref:'s.r.f.h',owner:{id:'1',domainId:'2'}};
 const hit=await savedPreview(item,{getRound:async()=>({image:'stored'})});
 assert.equal(hit.image,'stored');
 assert.equal((await savedPreview(item,{getRound:async()=>null})).image,null);
});

test('展开前的字段核验与制图共享同一请求，显示前及下次点击均独立读取',async()=>{
 const calls=[];
 const api=async(path,options)=>{calls.push([path,options]);return calls.length};
 const fields=read=>read('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames:['vehicles']}});
 for(let i=0;i<2;i++){
   const scoped=singleFlight(api);
   const verified=await fields(scoped);
   const built=await readPreview(scoped,fields);
   assert.equal(built,verified);
   assert.notEqual(await fields(api),built);
 }
 assert.equal(calls.length,4);
});

test('三维首图等待地球加载遮罩消失，图层失败或缺帧时拒绝截图',()=>{
 const board={clientWidth:800,querySelector:key=>key==='.ge-loading'?{}:null};
 assert.equal(previewReady(board,[{}],{}),false);
 board.querySelector=()=>null;
 assert.equal(previewReady(board,[{}],{}),true);
 assert.equal(previewReady(board,[null],{}),false);
 assert.equal(previewReady(board,[{}],{source:'failed'}),false);
});

test('元数据突发读取让出一次主线程，后续调用不合并且独立传递参数',async()=>{
 const {promise,resolve}=Promise.withResolvers(),calls=[];
 let turns=0;
 const send=launchReads(async(path,options)=>{calls.push(path);return options},new AbortController().signal,
   {yield:()=>{turns++;return promise}});
 const work=[1,2,3,4,5].map(i=>send('read',i));
 assert.equal(calls.length,3);
 assert.equal(turns,1);
 resolve();
 assert.deepEqual(await Promise.all(work),[1,2,3,4,5]);
 assert.equal(await send('read',6),6);
 assert.equal(turns,1);
 assert.equal(calls.length,6);
});
test('取消后不发出排队请求，旧浏览器走原读取',async()=>{
 const controller=new AbortController(),calls=[];
 const read=async path=>calls.push(path);
 assert.equal(launchReads(read,controller.signal,null),read);
 const send=launchReads(read,controller.signal,{yield:async()=>{}});
 const pending=[1,2,3,4].map(i=>send(i));
 controller.abort();
 await assert.rejects(Promise.all(pending),{name:'AbortError'});
 assert.deepEqual(calls,[1,2,3]);
});
