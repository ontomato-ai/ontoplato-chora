import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frame,journey,eventsOf} from './globe/series.mjs';
import {replayMap,syncRows} from './globe/plan.mjs';
import {createState} from './state.mjs';
const track=journey({id:'flight',kind:'air',stops:[[179,10],[-179,10]]},0,86400000);
test('地球回放跨日期线，时间边界不外推',()=>{
  assert(Math.abs(frame(track,-1).lon-179)<1e-6);
  assert(Math.abs(Math.abs(frame(track,43200000).lon)-180)<1e-6);
  assert(Math.abs(frame(track,90000000).lon+179)<1e-6);
  assert.throws(()=>journey({stops:[[181,0],[0,0]]},0,10));
});
test('共享图层按时间过滤，倒放和隐藏不残留数据',()=>{
  const state=createState(replayMap(),{});
  const records=eventsOf({features:[{id:'e1',geometry:{coordinates:[0,0,3]},properties:{time:42,mag:3}}]});
  syncRows(state,records,[track],42,{quake:true,air:true});
  assert.equal(state.rows.quake.length,1);assert.equal(state.rows.air.length,1);
  syncRows(state,records,[track],41,{quake:true,air:false});
  assert.deepEqual(state.rows.quake,[]);assert.deepEqual(state.rows.air,[]);
  state.dispose();
});
import {immersive,trayItem} from './globe/presentation.mjs';
test('单球面查看默认悬浮，编辑、二维、比较与指定常驻布局保留原布局',()=>{
 const plan={maps:[{globe:true}],nodes:[]};
 assert(immersive(plan,false));
 assert(!immersive(plan,true));
 assert(!immersive({...plan,maps:[{}]},false));
 assert(!immersive({...plan,maps:[...plan.maps,{}]},false));
 assert(!immersive({...plan,nodes:[{layout:'primary'}]},false));
 assert(!immersive({...plan,maps:[{globe:true,presentation:'dashboard'}]},false));
});
test('悬浮明细排除内部采样序列，保留明确选列和原始声明',()=>{
 const p={sources:[{id:'a',name:'航运',display:{labels:{code:'编号',route:'位置序列'}}}],layers:[{source:'a',voyage:{samples:'route'}}]};
 const n={component:'ChoraTable',name:'航运 · 明细',source:'a',config:{}};
 assert.deepEqual(trayItem(p,n),{...n,name:'明细',config:{displayColumns:'["code"]'}});
 assert.deepEqual(n.config,{});
 const config={displayColumns:'["route"]'};
 assert.deepEqual(trayItem(p,{...n,config}).config,config);
});
