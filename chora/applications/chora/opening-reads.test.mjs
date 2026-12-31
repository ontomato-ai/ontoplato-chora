import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openingReads} from './opening-reads.mjs';
import {warmPublicBase} from './public-basemap.mjs';
import {planet} from '../../src/base.mjs';

const current='/api/data-query/user/getCur',page='/api/data-query/data/getWholeClassDataByPage';
const schema='/api/data-query/ontology/query/schema',nav='/api/data-query/platform/applications?purpose=navigation';
const cover={owner:{id:'2',domainId:'3'},draftKey:'a'.repeat(32),types:['station','sample']};
const draft='/api/product-projections/chora-edit-'+cover.draftKey;
const post=classNames=>({method:'POST',body:{classNames}});
function fixture(){
 const counts=new Map(),actor={...cover.owner},controller=new AbortController();
 const raw=async path=>{
   counts.set(path,(counts.get(path)??0)+1);
   if(path===current)return {data:{...actor}};
   if(path===schema)return {data:{classes:cover.types.map(className=>({className,attrs:[{}]})),relationships:[{}]}};
   return {};
 };
 return {...openingReads(raw,cover,controller.signal),actor,controller,counts};
}
test('initial and post-row identity are independent and editor writes never reuse initial reads',async()=>{
 const {request,start,prime,close,counts}=fixture();
 await Promise.all([prime(),start(),request(draft),request(nav),request(nav)]);
 for(const path of [draft,nav,current])assert.equal(counts.get(path),1);
 await request(page,{method:'POST'});
 await Promise.all([request(current),request(current),request(nav)]);
 for(const path of [current,nav])assert.equal(counts.get(path),2);
 await request(draft,{method:'PUT',body:{}});
 close();
 await request(draft);
 assert.equal(counts.get(draft),3);
 await request(current);
 assert.equal(counts.get(current),3);
});
test('combined schema retains relationships and only serves known exact or single requests',async()=>{
 const {request,counts}=fixture();
 const [one,all]=await Promise.all([request(schema,post(['sample'])),request(schema,post(cover.types))]);
 assert.deepEqual(one.data.classes.map(c=>c.className),['sample']);
 assert.equal(all.data.relationships.length,1);
 assert.equal(counts.get(schema),1);
 await request(schema,post(['other']));
 assert.equal(counts.get(schema),2);
});
test('reject stale owner, abort, denied directory and incomplete metadata',async()=>{
 const {request,actor,controller}=fixture();
 await request(current);
 actor.domainId='4';
 await request(page);
 await assert.rejects(request(current),/业务域/);
 controller.abort();
 await assert.rejects(request(draft),{name:'AbortError'});
 const scope=openingReads(async path=>{
   if(path===current)return {data:cover.owner};
   if(path===nav)throw Error('denied');
   return {data:{classes:[]}};
 },cover,new AbortController().signal);
 await assert.rejects(scope.prime(),/来源结构/);
 await assert.rejects(scope.request(nav),/denied/);
});
test('warm only fixed public metadata with no credentials or referrer, deduplicated in flight',async t=>{
 const fetcher=t.mock.method(globalThis,'fetch',async()=>new Response('{}'));
 assert.equal(warmPublicBase([{provider:'custom'}]),undefined);
 await Promise.all([warmPublicBase([{provider:'planet'}]),warmPublicBase([{}])]);
 assert.equal(fetcher.mock.callCount(),1);
 const [url,options]=fetcher.mock.calls[0].arguments;
 assert.equal(url,planet);
 assert.equal(options.credentials,'omit');
 assert.equal(options.referrerPolicy,'no-referrer');
});
test('directory pages stay distinct and the editor only shares reads during opening',async()=>{
 const counts=new Map(),appId='app-example';
 const api=async path=>{
   counts.set(path,(counts.get(path)??0)+1);
   if(path===current)return {data:cover.owner};
   if(path===schema)return {data:{classes:cover.types.map(className=>({className,attrs:[{}]}))}};
   if(path.endsWith(appId))return {data:{id:appId,panelUses:[{id:'workbench',panelId:'chora-spatial-workbench',path:'/applications/'+appId+'/workbench'}]}};
   if(path.startsWith('/api/product-projections?'))return {items:[],nextCursor:path.includes('cursor=')?null:'second'};
   return {};
 };
 const scope=openingReads(api,cover,new AbortController().signal,appId);
 await scope.prime();
 const pages=[...counts.keys()].filter(p=>p.startsWith('/api/product-projections?'));
 assert.equal(pages.length,2);
 for(const p of pages){await scope.request(p);assert.equal(counts.get(p),1)}
 scope.close();
 await scope.request(pages[0]);
 assert.equal(counts.get(pages[0]),2);
});
test('only a matching owned publication is read early and its read expires after opening',async()=>{
 const appId='app-example';
 const id='chora-map-'+cover.draftKey+'-live';
 let reads=0;
 for(const mine of [false,true]){
   const api=async path=>{
     if(path===current)return {data:cover.owner};
     if(path===schema)return {data:{classes:cover.types.map(className=>({className,attrs:[{}]}))}};
     if(path.endsWith(appId))return {data:{id:appId,panelUses:[{id:'workbench',panelId:'chora-spatial-workbench',path:'/applications/'+appId+'/workbench'}]}};
     if(path.startsWith('/api/product-projections?'))return {items:[{id,ownerId:mine?'2':'7',domainId:'3',componentId:'chora-editor:ChoraPublishedMap'}]};
     if(path.endsWith('/'+id))reads++;
     return {};
   };
   const scope=openingReads(api,cover,new AbortController().signal,appId);
   await scope.prime();
   assert.equal(reads,mine?1:0);
   if(!mine){scope.close();continue}
   await scope.request('/api/product-projections/'+id);
   assert.equal(reads,1);
   scope.close();
   await scope.request('/api/product-projections/'+id);
   assert.equal(reads,2);
 }
});
test('a conversation without a saved draft primes metadata without probing private drafts',async()=>{
 const {prime,request,counts,close}=fixture();
 await prime(false);
 assert.equal(counts.has(draft),false);
 await request(schema,post(['station']));
 assert.equal(counts.get(schema),1);
 await request(page,{method:'POST'});
 await request(current);
 assert.equal(counts.get(current),2);
 close();
});

test('published refresh settings reject arbitrary timers and distinguish manual from missing',async()=>{
 const {emptyPlan,checkPlan}=await import('../../src/multi/model.mjs');
 for(const refreshSeconds of [0,10,30,60,300,undefined]){
   const plan={...emptyPlan(),refreshSeconds};
   assert.equal(checkPlan(plan).refreshSeconds,refreshSeconds);
 }
 for(const refreshSeconds of [1,9,-1,NaN,'10',null])assert.throws(()=>checkPlan({...emptyPlan(),refreshSeconds}),/刷新周期/);
});
test('source age is measured from the snapshot, never the local reload time',async()=>{
 const {ageLabel}=await import('../../src/multi/live-status.mjs');
 assert.equal(ageLabel('2026-01-01T00:00:00Z',Date.parse('2026-01-01T00:07:46Z')),'距快照 7 分 46 秒');
 assert.equal(ageLabel('',0),'快照时间未知');
});
test('已核验静态预览的无筛选首个空页只补查一次，持续为空时不伪造数据',async()=>{
 const blank={data:[],cur_page:1,total_page:0,total_count:0,readable_fields:['v']};
 const input={method:'POST',body:{pagenum:1,pagecount:1000,classname:'station'}};
 let reads=0,identities=0;
 const scope=openingReads(async path=>{
   if(path===current){identities++;return {data:cover.owner}}
   reads++;
   return blank;
 },{...cover,image:'authorized'},new AbortController().signal);
 assert.equal(await scope.request(page,input),blank);
 assert.equal(reads,2);
 assert.equal(identities,2);
 await scope.request(page,input);
 assert.equal(reads,3);
});
test('空页补查先复核用户，明确拒绝或附带筛选不重试',async()=>{
 for(const mode of ['switch','deny','filtered','ok']){
   let reads=0,checks=0;
   const scope=openingReads(async path=>{
     if(path===current)return {data:++checks===2&&mode==='switch'?{...cover.owner,id:'x'}:cover.owner};
     reads++;
     if(mode==='deny')throw Object.assign(Error('denied'),{status:403});
     if(reads===2)return {data:[{v:1}]};
     return {data:[],cur_page:1,total_page:0,total_count:0,readable_fields:['v']};
   },{...cover,image:'yes'},new AbortController().signal);
   const promise=scope.request(page,{method:'POST',body:{classname:'station',pagenum:1,pagecount:500,...mode==='filtered'?{filters:[{}]}:{}}});
   if(mode==='deny'||mode==='switch')await assert.rejects(promise,/denied|业务域/);
   else assert.equal((await promise).data.length,mode==='ok'?1:0);
   assert.equal(reads,mode==='ok'?2:1);
 }
});
