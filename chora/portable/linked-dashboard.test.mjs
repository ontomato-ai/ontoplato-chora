import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {nativeFixture} from './native-fixture.mjs';
import {publishNative} from './native-dashboard.mjs';
import {linkedEntry,updateLinkedDashboard} from './linked-dashboard.mjs';
import {updateMeters,authorize,dispatch} from './intent.mjs';
import {coverageCandidate,coverageStats} from './coverage.mjs';
import {cases} from '../evaluation/geo-natural-cases.mjs';

const plan={title:'服务范围',sources:[{type:'retail_demand'}]};
const rows=[700,800,820,1000,1010].map((d,id)=>({id,d,q:id+1}));
const stats=meters=>coverageStats({source:'s',distance:'d',demand:'q',key:'id',meters},{s:rows});
const dataset=meters=>stats(meters).groups.map(g=>({...g,coveragePercent:stats(meters).percent}));
async function prepare(){
 const {api,state,advance}=nativeFixture();
 const link=state.source;
 state.data.rows=dataset(800);
 const first=await publishNative(api,plan,link,()=>{},stats(800));
 advance(randomUUID(),dataset(1000));
 const run=(transport=api,guard=()=>{})=>updateLinkedDashboard(transport,plan,link,state.source,stats(800),stats(1000),guard);
 return {state,api,run,first,link};
}
test('双入口更新之前，拒绝来源不符、冲突、旧统计及旧页签',async()=>{
 for(const mutate of [f=>f.state.board.groups[0].metrics.push({id:randomUUID()}),
   f=>f.state.board.groups[0].charts[0].source.runId=randomUUID(),f=>f.state.board.id=randomUUID(),
   f=>f.state.data.rows=dataset(800),f=>f.state.data.rows[0].coveragePercent=null,
   f=>f.state.board.source.sessionId=randomUUID(),f=>f.link.id=randomUUID()]){
   const f=await prepare();mutate(f);
   await assert.rejects(f.run());assert.equal(f.state.writes.length,3);
 }
 const f=await prepare();
 await assert.rejects(f.run(f.api,()=>{throw Error('旧页签')}));
 assert.equal(f.state.writes.length,3);
});
test('先核对新卡片，追加失败或并发编辑时不执行布局替换、不重发',async()=>{
 for(const mode of ['timeout','changed','wrong']){
   const f=await prepare(),old=f.state.board.groups[0].charts.map(c=>c.id);
   const api=async(p,o)=>{
     const response=await f.api(p,o);
     if(p.endsWith('/add-dataset')&&mode==='timeout')throw new DOMException('timeout','TimeoutError');
     if(f.state.writes.length===6&&p.endsWith('/query-card')){
       if(mode==='wrong')response.data.rows=dataset(800);
       if(mode==='changed')f.state.board.groups[0].title='手工调整';
     }
     return response;
   };
   await assert.rejects(f.run(api),/未确认/);
   assert.equal(f.state.writes.filter(x=>x.endsWith('/add-dataset')).length,1);
   assert(!f.state.writes.some(x=>x.endsWith('/modifyLayout')));
   assert.deepEqual(f.state.board.groups[0].charts.slice(0,2).map(c=>c.id),old);
 }
});
test('同步半径必须匹配当前用户明确的操作，不读取模型提供的半径',async()=>{
 const session=randomUUID(),run=randomUUID(),version=randomUUID();
 const {state}=dispatch(cases.update,{ONTOMATO_SESSION_ID:session,ONTOMATO_RUN_ID:run},version,true);
 const cmd={...JSON.parse(state.proposal),meters:99};
 const check=content=>authorize(async()=>({run:{sessionId:session,id:run,status:'running'},messages:[{runId:run,message:{role:'user',content}}]}),cmd,version,session);
 assert.equal(await check(cases.update),1000);
 for(const q of [cases.followup,'解释'+cases.update,'不要'+cases.update,cases.update+'改成500米',cases.update.replace('1000','-1')]){
   assert.equal(updateMeters(q),null);await assert.rejects(check(q));
 }
});
test('来源歧义、无米制距离及缺测不自动选择，闭半径网格归属可复算',()=>{
 const c={className:'cells',attrs:['标识','经度','纬度','距最近现有门店（米）','潜在需求（单/日）'].map((attrDesc,i)=>({name:'f'+i,attrDesc,primaryKey:i===0}))};
 assert.equal(coverageCandidate(cases.preview,{classes:[c]}).distance,'f3');
 assert.equal(coverageCandidate(cases.preview,{classes:[c,c]}),null);
 assert.equal(coverageCandidate(cases.preview,{classes:[{...c,attrs:c.attrs.slice(0,3)}]}),null);
 assert.deepEqual(stats(800).groups.map(g=>g.count),[3,2]);
 assert.deepEqual(stats(1000).groups.map(g=>g.count),[1,4]);
 assert.throws(()=>coverageStats({source:'a',key:'id',demand:'q',distance:'d',meters:800},{a:[{id:'1',q:4,d:null}]}));
});
test('显式恢复核实原来源与新增三卡，不重新生成卡片或接管陌生编号',async()=>{
 const f=await prepare();
 const stop=async(p,o)=>{
   if(p.endsWith('/modifyLayout'))throw Error('interrupted');
   return f.api(p,o);
 };
 await assert.rejects(f.run(stop),/未确认/);
 const {board,source}=f.state,[g]=board.groups;
 const added=[g.tables[1].id,g.charts[2].id,g.charts[3].id];
 const recover=ids=>updateLinkedDashboard(f.api,plan,f.link,source,stats(800),stats(1000),()=>{},{id:board.id,group:g.id,added:ids});
 await assert.rejects(recover([added[0],added[1],g.charts[0].id]));
 assert.equal(f.state.writes.length,6);
 const result=await recover(added);
 assert.equal(result.path,f.first.path);assert.equal(f.state.writes.length,7);
 assert.equal(g.tables.length,1);assert.equal(g.charts.length,2);
});
test('末图超时只回读一次，来源和布局一致才继续原位替换',async()=>{
 for(const mode of ['ok','missing','changed','wrongRun']){
   const f=await prepare();
   const api=async(p,o)=>{
     const timeout=new DOMException('timeout','TimeoutError');
     if(p.endsWith('/add-chart-file')&&f.state.writes.length===5){
       if(mode==='missing')throw timeout;
       await f.api(p,o);
       const [group]=f.state.board.groups;
       if(mode==='changed')group.title='其他修改';
       if(mode==='wrongRun')group.charts.at(-1).source.runId=randomUUID();
       throw timeout;
     }
     return f.api(p,o);
   };
   if(mode==='ok')assert.equal((await f.run(api)).path,f.first.path);
   else await assert.rejects(f.run(api),/未确认/);
   assert.equal(f.state.writes.filter(p=>p.endsWith('/modifyLayout')).length,Number(mode==='ok'));
   assert.equal(f.state.writes.length,mode==='ok'?7:mode==='missing'?5:6);
 }
});
test('追问发布的回执区分原生仪表盘、私有草稿和正式地图',()=>{
 const env={ONTOMATO_SESSION_ID:randomUUID(),ONTOMATO_RUN_ID:randomUUID()};
 const {delivery}=dispatch(cases.followup,env,randomUUID());
 assert.match(delivery,/仅 success/);
 assert.match(delivery,/draft 是私有草稿，published 是左侧原生仪表盘。本次未发布正式地图/);
 assert.doesNotMatch(dispatch(cases.update,env,randomUUID(),true).delivery,/本次未发布正式地图/);
});
test('重开覆盖草稿用原会话和卡片来源恢复入口，拒绝同名替代、缺卡和跨运行',async()=>{
 const f=await prepare();
 const read=async(path,options)=>{
   assert.equal(options?.method??'GET','GET');
   return f.api(path,options);
 };
 const resolve=link=>linkedEntry(read,{link,plan});
 assert.equal((await resolve(f.link)).path,f.first.path);
 await assert.rejects(resolve({...f.link,id:randomUUID()}));
 await f.run();
 await assert.rejects(resolve(f.link));
 const next={...f.state.source,id:f.state.board.id};
 assert.equal((await resolve(next)).path,f.first.path);
 f.state.board.groups[0].charts.pop();
 await assert.rejects(resolve(next));
 assert.equal(f.state.writes.length,7);
});
test('旧关联按原数据集消除重名歧义，稳定编号优先，多个同源候选停止',async()=>{
 const f=await prepare();
 const copy=structuredClone(f.state.board);
 copy.id=randomUUID();
 copy.source.sessionId=randomUUID();
 const api=async(path,options)=>{
   if(path==='/api/dashboards')return {data:[{id:copy.id,name:copy.name},{id:f.state.board.id,name:copy.name}]};
   if(path.endsWith('/'+copy.id))return {data:copy};
   return f.api(path,options);
 };
 assert.equal((await linkedEntry(api,{link:f.link,plan})).path,f.first.path);
 copy.source=structuredClone(f.state.board.source);
 await assert.rejects(linkedEntry(api,{link:f.link,plan}));
 assert.equal((await linkedEntry(api,{link:{...f.link,id:f.state.board.id},plan:{...plan,title:'已更名'}})).path,f.first.path);
 assert.equal(f.state.writes.length,3);
});
