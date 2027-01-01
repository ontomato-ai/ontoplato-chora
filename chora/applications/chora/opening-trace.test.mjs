import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openingTrace,latestOpenings,reviewWindow} from './opening-trace.mjs';
import {openingReads} from './opening-reads.mjs';

test('同时等待的阶段记录只含类别与时长，超时不被迟到请求覆盖',async()=>{
 const trace=openingTrace();
 trace.mark('并行核验');
 let done;
 const job=trace.wrap(()=>new Promise(resolve=>{done=resolve}))('/secret/getWholeClassDataByPage',{body:'secret'});
 trace.finish('等待超时');
 done('secret');
 await job;
 trace.finish('已挂载');
 const item=latestOpenings()[0];
 assert.equal(item.result,'等待超时');
 assert.deepEqual(item.waiting,['数据']);
 assert.ok(!JSON.stringify(item).includes('secret'));
});
test('拒绝读取时保留错误码但不留原始消息',async()=>{
 const trace=openingTrace();
 const error=Object.assign(Error('private'),{status:403});
 await assert.rejects(trace.wrap(async()=>{throw error})('/private/getCur'),e=>e===error);
 trace.finish('失败',error);
 const item=latestOpenings()[0];
 assert.equal(item.steps[0].cause,'HTTP 403');
 assert.ok(!JSON.stringify(item).includes('private'));
});
test('末页时并发启动的身份复核若失败，下一次核验仍拒绝',async()=>{
 const owner={id:'a',domainId:'d'};
 let count=0;
 const session=openingReads(async path=>{
   if(path.endsWith('getCur'))return {data:++count===1?owner:{...owner,id:'b'}};
   return {data:[],cur_page:1,total_page:1};
 },{owner,types:['demo'],draftKey:'a'.repeat(32)},new AbortController().signal,'app-test');
 await session.request('/api/data-query/data/getWholeClassDataByPage');
 assert.equal(count,2);
 await assert.rejects(session.start(),/账号/);
 assert.equal(count,2);
});
import {openingTransport} from './opening-reads.mjs';
test('卡住时限次复核，拒绝、数据与其他请求不参与超时重发',async()=>{
 const path='/api/data-query/user/getCur';
 const trace=openingTrace();
 let count=0;
 const controller=new AbortController();
 const elapsed=()=>AbortSignal.abort(new DOMException('timeout','TimeoutError'));
 const api=openingTransport(signal=>async()=>{
   count++;
   signal.throwIfAborted();
 },controller.signal,trace,elapsed);
 await assert.rejects(api(path),{name:'TimeoutError'});
 assert.equal(count,2);
 await assert.rejects(api('/api/data-query/data/getWholeClassDataByPage',{method:'POST'}));
 assert.equal(count,3);
 const denied=openingTransport(()=>async()=>{count++;throw Object.assign(Error('denied'),{status:403})},controller.signal,trace,elapsed);
 await assert.rejects(denied(path),/denied/);
 assert.equal(count,4);
 controller.abort();
 await assert.rejects(api(path));
 assert.equal(count,5);
});
test('历史顺序及文本附件只读慢请求可以单项恢复，不重发修改请求',async()=>{
 const trace=openingTrace(),session='/api/assistant/sessions/abc';
 let calls=0;
 const api=openingTransport(signal=>async(p,opts)=>{
   calls++;signal.throwIfAborted();return [p,opts];
 },new AbortController().signal,trace,ms=>ms<1000?AbortSignal.abort(new DOMException('timeout','TimeoutError')):new AbortController().signal);
 const update={method:'POST'};
 assert.deepEqual(await api(session,update),[session,update]);
 assert.equal(calls,1);
 await api(session);
 const path=session+'/artifacts/def/content';
 assert.deepEqual(await api(path,{text:true}),[path,{text:true}]);
 assert.equal(calls,5);
});
test('两项慢历史读取后仍有独立身份复核机会，额度耗尽不打断其余读取',async()=>{
 let count=0;
 const scope=openingTransport(signal=>async()=>{
   count++;signal.throwIfAborted();return true;
 },new AbortController().signal,openingTrace(),ms=>ms<1000?AbortSignal.abort(new DOMException('timeout','TimeoutError')):new AbortController().signal);
 const history='/api/assistant/sessions/sample';
 await Promise.all([scope(history),scope(history+'/runs/one'),scope(history+'/runs/two')]);
 assert.equal(count,5);
 await scope('/api/data-query/user/getCur');
 assert.equal(count,7);
});

test('只允许精确字段只读请求和工作区入口超时复核，拒绝与额外参数不重试',async()=>{
 const schema='/api/data-query/ontology/query/schema';
 const entry='/api/data-query/platform/applications/catalogue/app-test';
 const post={method:'POST',body:{classNames:['sample']}};
 const calls=[];
 const elapsed=ms=>ms===240?AbortSignal.abort(new DOMException('late','TimeoutError')):new AbortController().signal;
 const make=deny=>openingTransport(signal=>async(path,options)=>{
   calls.push([path,options]);
   if(deny)throw Object.assign(Error('denied'),{status:403});
   signal.throwIfAborted();
   return 'fresh';
 },new AbortController().signal,openingTrace(),elapsed);
 const api=make(false);
 for(const options of [{...post,body:{...post.body,write:true}},{...post,body:{classNames:[]}}, {...post,method:'PUT'}])
   await api(schema,options);
 await api(entry,post);
 assert.equal(calls.length,4);
 assert.equal(await api(schema,post),'fresh');
 assert.deepEqual(calls.slice(4),[[schema,post],[schema,post]]);
 await api(schema,post);
 await api(entry);
 assert.equal(calls.length,9);
 await assert.rejects(make(true)(schema,post),/denied/);
 assert.equal(calls.length,10);
});

test('两次历史超时后仍复核导航，复核拒绝不能进入编辑器',async()=>{
 const nav='/api/data-query/platform/applications?purpose=navigation';
 const history='/api/assistant/sessions/one';
 let visits=0;
 const api=openingTransport(signal=>async path=>{
   if(path===nav)visits++;
   signal.throwIfAborted();
   if(path===nav)throw Object.assign(Error('revoked'),{status:403});
   return true;
 },new AbortController().signal,openingTrace(),ms=>ms<1000?
   AbortSignal.abort(new DOMException('late','TimeoutError')):new AbortController().signal);
 await Promise.all([api(history),api(history+'/runs/two')]);
 await assert.rejects(api(nav),/revoked/);
 assert.equal(visits,2);
 await assert.rejects(api(nav),/revoked/);
 assert.equal(visits,3);
});

test('来源和地图目录各自限次复核，权限拒绝及非目录查询不复核',async()=>{
 const base='/api/product-projections?componentId=chora-editor%3AChoraPublishedMap&scope=all&limit=100';
 const overview='/api/data-query/ontology/query/overview';
 const calls=[];
 const make=denied=>openingTransport(signal=>async path=>{
   calls.push(path);
   if(denied)throw Object.assign(Error('denied'),{status:403});
   signal.throwIfAborted();
   return true;
 },new AbortController().signal,openingTrace(),ms=>ms<1000?
   AbortSignal.abort(new DOMException('late','TimeoutError')):new AbortController().signal);
 const request=make(false);
 const cursor=base+'&cursor=next';
 await request(cursor);
 await request(base);
 await request(overview);
 await request(overview);
 assert.deepEqual(calls,[cursor,cursor,base,overview,overview,overview]);
 await assert.rejects(make(true)(base),/denied/);
 await make(false)(base+'&cursor=next&unsafe=1');
 await make(false)(base,{method:'POST'});
 assert.equal(calls.length,9);
});

test('附件和轮次同时过期后，会话顺序可再核验一次，其他请求没有额外额度',async()=>{
 const session='/api/assistant/sessions/sample';
 const counts=new Map();
 const read=openingTransport(signal=>async path=>{
   counts.set(path,(counts.get(path)??0)+1);
   signal.throwIfAborted();
   return true;
 },new AbortController().signal,openingTrace(),ms=>ms<1000?
    AbortSignal.abort(new DOMException('late','TimeoutError')):new AbortController().signal);
 await Promise.all([read(session+'/runs/one'),read(session+'/artifacts/a/content',{text:true}),read(session)]);
 await read(session);
 await read(session+'/runs/extra');
 assert.deepEqual([...counts.values()],[2,2,3,1]);
});

test('复核窗口裁剪相交长任务，排空队列并释放观察器，不保存原始归因',()=>{
 let now=100,closed=0;
 const clock={now:()=>now};
 class Observer{
   static supportedEntryTypes=['longtask'];
   constructor(callback){this.callback=callback}
   observe(){this.callback({getEntries:()=>[{startTime:65,duration:60,name:'secret'}]})}
   takeRecords(){return [{startTime:140,duration:90},{startTime:240,duration:60}]}
   disconnect(){closed++}
 }
 const stop=reviewWindow(clock,10,Observer);
 now=200;
 assert.deepEqual(stop(),{at:90,ms:100,tasks:[{at:90,ms:25},{at:130,ms:60}]});
 assert.equal(closed,1);
 assert.equal(reviewWindow(clock,0,null)().tasks,null);
});
test('取消时结束复核并清除迟到请求的记录入口',async()=>{
 const trace=openingTrace();
 trace.beginReview();
 let resolve;
 const request=trace.wrap(()=>new Promise(done=>{resolve=done}))('/api/private/getCur');
 trace.finish('取消');
 resolve();
 await request;
 const item=latestOpenings()[0];
 assert.ok(item.review.ms>=0);
 assert.deepEqual(item.waiting,['身份']);
 assert.deepEqual(item.steps,[]);
});
