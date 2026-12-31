import test from 'node:test';
import assert from 'node:assert/strict';
import {liveInputs} from './live-inputs.mjs';

const current='/api/data-query/user/getCur';
const overview='/api/data-query/ontology/query/overview';
const schema='/api/data-query/ontology/query/schema';
const page='/api/data-query/data/getWholeClassDataByPage';
const post=body=>({method:'POST',body});
function fixture(){
 const owner={id:'7',domainId:'d'};
 const state={owner},controller=new AbortController();
 const sample={builds:0,pages:0,user:owner,source:'sensor',value:9,keys:['id','reading'],receipt:1,query:{classname:'sensor',pagenum:1,pagecount:10}};
 const api=async path=>{
   if(path===current)return {data:sample.user};
   if(path===overview)return {classes:[sample.source]};
   if(path===schema)return {classes:[{name:sample.source,attrs:sample.keys}]};
   assert.equal(path,page);
   sample.pages++;
   if(sample.denied)throw Object.assign(Error('denied'),{status:403});
   if(sample.switch)sample.user={...owner,id:'new'};
   return {data:[{id:'private-reading',reading:sample.value}],cur_page:1,total_count:1,total_page:1,readable_fields:sample.keys};
 };
 const run=()=>liveInputs(api,controller.signal,state,sample.receipt,async request=>{
   sample.builds++;
   await request(current);
   await request(overview);
   await request(schema,post({classNames:['sensor']}));
   const r=await request(page,post(sample.query));
   await request(current);
   return r.data[0];
 });
 return {sample,state,controller,run};
}
test('实时核验每次重新读授权数据，完全相同才省略组装，仅保留查询形状及摘要',async()=>{
 const {run,sample,state}=fixture();
 await run();
 assert(!JSON.stringify(state).includes('private-reading'));
 assert.deepEqual(await run(),{unchanged:true});
 assert.equal(sample.builds,1);
 sample.value=10;
 assert.equal((await run()).reading,10);
 sample.source='other';await run();
 sample.receipt=2;await run();
 sample.keys=['id'];await run();
 assert.equal(sample.builds,5);
 assert.equal(sample.pages,6);
});
test('拒绝、换账号、请求取消均不允许继续使用上次结果',async()=>{
 for(const mode of ['denied','switch','abort']){
   const {run,sample,controller,state}=fixture();
   await run();
   if(mode==='abort')controller.abort();else sample[mode]=true;
   await assert.rejects(run(),/denied|变化|abort/i);
   assert(!state.verified);
 }
});
test('筛选或分页请求不使用单页变化判断',async()=>{
 for(const params of [{filters:[]},{pagenum:2}]){
   const {run,sample}=fixture();
   Object.assign(sample.query,params);
   await run();await run();
   assert.equal(sample.builds,2);
 }
});
