import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeFixture} from './native-fixture.mjs';
import {nativeSource,publishNative} from './native-dashboard.mjs';

const plan={title:'验收',sources:[{type:'retail_demand'}]};
const guard=()=>{};
test('同名同来源重复发布只核对三张卡片，不覆盖不同来源',async()=>{
 const {state,api}=nativeFixture();
 const source=await nativeSource(api,state.source,plan);
 const first=await publishNative(api,plan,source,guard);
 assert.equal(first.path,'/dashboards?dashboardId='+state.board.id);
 assert.equal(first.cards,3);
 assert.deepEqual(await publishNative(api,plan,source,guard),first);
 state.board.source={};
 await assert.rejects(publishNative(api,plan,source,guard),/来源不同/);
 assert.equal(state.writes.length,3);
});
test('跨运行、缺少回执、附件冲突、截断、空数据和版本变化均在写入前停止',async()=>{
 for(const mutate of [s=>s.files[0].sessionId='other',s=>s.files.push(s.files[0]),s=>s.files.splice(1),s=>s.data.rows=[],s=>s.data.truncation={truncated:true},s=>s.data.recipe={kind:'python',code:'other'}]){
   const {state,api}=nativeFixture(); mutate(state);
   await assert.rejects(publishNative(api,plan,state.source,guard));assert.deepEqual(state.writes,[]);
 }
 const {state,api}=nativeFixture();
 await assert.rejects(publishNative((p,o)=>p.endsWith('dataset-source')?{}:api(p,o),plan,state.source,guard));
 await assert.rejects(publishNative(api,plan,state.source,()=>{throw Error('页面已变化')}),/变化/);
 assert.deepEqual(state.writes,[]);
});
test('超时不自动重发，明确重试只补缺失图表，拒绝空卡片回读',async()=>{
 const {state,api}=nativeFixture();
 const timeout=async(p,o)=>{
   const result=await api(p,o);
   if(p.endsWith('add-chart-file'))throw new DOMException('timeout','TimeoutError');
   return result;
 };
 await assert.rejects(publishNative(timeout,plan,state.source,guard),/timeout/);
 assert.equal(state.writes.length,2);
 await publishNative(api,plan,state.source,guard);
 assert.equal(state.writes.length,3);
 await assert.rejects(publishNative((p,o)=>p.endsWith('query-card')?{success:true,data:{rows:[]}}:api(p,o),plan,state.source,guard),/完整数据/);
 assert.equal(state.writes.length,3);
});

test('正式取数子运行只通过当前图表运行的 resolve 读取，拒绝跨会话替换',async()=>{
 const {state,api}=nativeFixture();
 const transport=async(p,o)=>{
   const v=await api(p,o);
   if(v.artifacts)v.artifacts=v.artifacts.slice(1);
   if(v.artifact)v.artifact.runId=state.agent;
   return v;
 };
 assert.equal((await nativeSource(transport,state.source,plan)).dataset,state.dataset);
 await assert.rejects(nativeSource(async(p,o)=>{
   const v=await transport(p,o);
   if(v.artifact)v.artifact.sessionId=state.agent;
   return v;
 },state.source,plan));
 assert.deepEqual(state.writes,[]);
});
test('新建末图超时但可查，核对当前运行和卡片，无重复写入',async()=>{
 const {state,api}=nativeFixture();
 const result=await publishNative(async(p,o)=>{
   const value=await api(p,o);
   if(p.endsWith('/add-chart-file')&&state.writes.length===3)throw new DOMException('timeout','TimeoutError');
   return value;
 },plan,state.source,guard);
 assert.equal(result.cards,3);
 assert.equal(state.writes.length,3);
});
