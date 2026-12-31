import test from 'node:test';
import assert from 'node:assert/strict';
import {createState} from '../../src/multi/state.mjs';
import {emptyPlan} from '../../src/multi/model.mjs';
import {selectionReport,mockOrders} from './selection.mjs';
import {mapContext,questionTab} from './result.mjs';
import {fixture} from './demo.mjs';

const app='app-a840a2df-1360-5eac-8384-4a49ce091be6',agent='4380c5fb-8844-58c1-9fb7-7ebc69a195f6';
const raw=fixture(app,agent);
const orders=mockOrders(raw,'-1');
function setup(){
  const p=emptyPlan('晴川');
  p.sources=[{id:'assets',kind:'ontology',type:'atlas_device',key:'id',name:'设备',x:'x',y:'y'}];
  p.layers=[{id:'points',name:'图层',type:'Point',map:'map',source:'assets'}];
  const s=createState(p);
  s.rows.assets=[['A1051','告警','冷机'],['A0343','离线','传感器'],['A0175','检修','传感器'],['A9999','未知','冷机'],['A0139','告警','冷机']]
    .map(([id,status,kind],i)=>({id,status,kind,x:i+1,y:2,secretColumn:'must not be sent'}));
  s.set('map:draw',{owner:'map',source:'assets',kind:'draw',geometry:{type:'Polygon',coordinates:[[[0,1],[4.5,1],[4.5,3],[0,3],[0,1]]]}});
  return s;
}
test('private sample joins by exact device key, preserves multiple orders, and isolates domains',()=>{
  assert.equal(fixture('app-other',agent),'');
  assert.equal(mockOrders(raw,'other'),null);
  const s=setup(),{summary}=selectionReport(s,orders);
  assert.deepEqual(summary.byStatus,{'告警':1,'离线':1,'检修':1,'在线':0,'未知':1});
  assert.equal(summary.deviceCount,4);
  assert.equal(summary.alertOrOffline,2);
  assert.deepEqual(summary.workOrders.items.map(o=>o.id).sort(),['SIM-001','SIM-003','SIM-004']);
  assert.doesNotMatch(JSON.stringify(summary),/secretColumn|must not be sent|coordinates/);
  s.p.sources[0].type='other_device';
  assert.equal(selectionReport(s,orders).summary.workOrders.items,undefined);
});
test('highlights use rendered rows and never change filters, selection or plan',()=>{
  const s=setup(),plan=JSON.stringify(s.p);
  const {items}=selectionReport(s,orders);
  s.highlightRows(items.filter(i=>i.alert));
  const active=()=>s.rendered.value.points.data.filter(i=>i.active).map(i=>i.key).sort();
  assert.deepEqual(active(),['A0343','A1051']);
  assert.equal(s.filters.size,1);
  assert.equal(JSON.stringify(s.p),plan);
  s.highlightRows([]);
  assert.deepEqual(active(),[]);
  s.set('kind',{owner:'kind',source:'assets',field:'kind',values:['传感器'],label:'传感器'});
  const filtered=selectionReport(s,orders).summary;
  assert.equal(filtered.deviceCount,2);
  assert.equal(filtered.workOrders.total,1);
  assert.equal(filtered.filters[0].label,'传感器');
  s.p.layers[0].visible=false;
  assert.equal(selectionReport(s,orders).summary.deviceCount,0);
  s.reset();
  assert.equal(selectionReport(s,orders).summary.drawn,false);
});
test('do not link responses across sessions, sources or runs',()=>{
  const message={runId:'r',message:{role:'user',content:'选区内有哪些关联工单？'}};
  const history={session:{id:'s',agentId:agent},messages:[message]};
  assert.equal(questionTab(history,'s',agent,'r'),'orders');
  assert.equal(questionTab(history,'s',agent,'previous'),null);
  assert.equal(questionTab(history,'x',agent,'r'),null);
  for(const [question,tab] of [['哪些设备异常？','alerts'],['有哪些对象？','objects'],['关联了哪些工单？','orders'],['之前的描述','']]){
    const turn={...message,message:{role:'user',content:question}};
    assert.equal(questionTab({...history,messages:[turn]},'s',agent,'r'),tab||null);
  }
  assert.equal(mapContext('{"source":"wrong","version":"1","layers":[],"filters":[],"rows":[]}','map'),null);
});
test('a second layer keeps independent counts without duplicating device IDs or tickets',()=>{
  const s=setup();
  s.p.layers.push({...s.p.layers[0],id:'duplicate'});
  const {summary}=selectionReport(s,orders);
  assert.equal(summary.rows.length,2);
  assert.equal(summary.deviceCount,4);
  assert.equal(summary.workOrders.total,3);
  assert.equal(mockOrders('not-json','-1'),null);
  const other=JSON.parse(raw);
  other.orders.push(other.orders[0]);
  assert.equal(mockOrders(JSON.stringify(other),other.domain),null);
});
test('an empty area, a cleared area, and unavailable sources are distinct from positive matches',()=>{
  const s=setup();
  s.rows.assets=[];
  const empty=selectionReport(s,orders).summary;
  assert.equal(empty.drawn,true);
  assert.equal(empty.rows[0].count,0);
  s.reset();
  assert.equal(selectionReport(s,orders).summary.drawn,false);
  const stale=setup();
  stale.errors.assets='access denied';
  const blocked=selectionReport(stale,orders).summary;
  assert.equal(blocked.drawn,false);
  assert.deepEqual(blocked.objects,[]);
  assert.equal(blocked.workOrders.items,undefined);
});
test('a large selection limits the excerpt, retains the deterministic counts and local rows',()=>{
  const s=setup();
  s.rows.assets=Array.from({length:45},(_,i)=>({id:'A'+(5000+i),kind:'传感器',status:'离线',x:2,y:2}));
  const {items,summary}=selectionReport(s,orders);
  assert.equal(items.length,45);
  assert.equal(summary.deviceCount,45);
  assert.equal(summary.objects.length,30);
  assert.equal(summary.alertIdsLimited,true);
  assert.equal(summary.objectsLimited,true);
  assert.equal(summary.workOrders.total,0);
});

import {insights} from './insights.mjs';
test('默认方案、主动切换、重置和失效，按绑定匹配双图指标，排除未展示字段',()=>{
 const maps=[{id:'left'},{id:'right'}];
 const sources=[{id:'s',name:'方案',display:{labels:{key:'编号',flag:'1 预算内，0 超预算',m:'比例'}}}];
 const layers=maps.map(m=>({id:m.id+'l',map:m.id}));
 const nodes=maps.flatMap(({id})=>[
  {id,source:'s',name:id,component:'ChoraCategoryControl',config:{dimension:'key',initialValue:id,labelField:'title',flagField:'flag'}},
  {id:id+'m',source:'s',name:'覆盖率（%）',component:'ChoraFormula',config:{measure:'m'}}]);
 const filterBindings=maps.map(({id})=>({from:id,scope:'targets',targets:[id+'l',id+'m']}));
 const rows=[{key:'left',title:'西',m:73.05,flag:1,secret:'hidden'},{key:'right',title:'东',m:72.94,flag:0}];
 const s={p:{sources,maps,layers,nodes,links:[],filterBindings},rows:{s:rows},errors:{},loading:{},filters:new Map(),
   views:{value:{left:{rows},right:{rows},leftm:{rows:[rows[0]]},rightm:{rows:[rows[1]]}}}};
 const a=insights(s);
 assert.equal(a.choices[0].status,'预算内');
 assert.equal(a.metrics[0].difference,'-0.11');
 assert.equal(a.metrics[0].unit,'百分点');
 assert.ok(!JSON.stringify(a).includes('hidden'));
 s.filters.set('left',{values:['right']});
 s.views.value.leftm.rows=[rows[1]];
 assert.equal(insights(s).choices[0].label,'东');
 assert.equal(insights(s).metrics[0].difference,'0');
 s.filters.clear();assert.equal(insights(s).choices[0].label,'西');
 s.errors.s='denied';assert.equal(insights(s).metrics,undefined);
});

import {choose} from './quick-link.mjs';
test('双图摘要区分临时联动、选区差与指标，清除一侧或图层归属不唯一时不计算差值',()=>{
 const s=setup(),p=s.p;
 p.maps[0].source='assets';
 p.maps.push({id:'peer',name:'右图',source:'assets'});
 p.layers.push({...p.layers[0],map:'peer',id:'other'});
 const right={owner:'peer',source:'assets',kind:'draw',geometry:{type:'Polygon',coordinates:[[[0,1],[2.5,1],[2.5,3],[0,3],[0,1]]]}};
 s.set('peer:draw',right);
 const original=JSON.stringify(p);
 choose(s,'map','view');choose(s,'peer','highlight');
 const summary=()=>selectionReport(s,null).summary;
 assert.deepEqual(summary().maps.map(m=>[m.linkage,m.temporary,m.drawn]),[['自由圈选',true,true],['突出选区',true,true]]);
 assert.deepEqual(summary().selectionDifferences,[{type:'Point',leftLayer:'points',rightLayer:'other',leftCount:4,rightCount:2,rightMinusLeft:-2}]);
 assert.equal(JSON.stringify(p),original);
 s.localRules.delete('peer');assert.equal(summary().maps[1].temporary,false);
 s.set('peer:draw',null);assert.equal(summary().maps[1].drawn,false);
 assert.deepEqual(summary().selectionDifferences,[]);
 s.set('peer:draw',right);
 p.layers.push({...p.layers[1],id:'ambiguous'});
 assert.deepEqual(summary().selectionDifferences,[]);
 assert.doesNotMatch(JSON.stringify(summary()),/coordinates|secretColumn/);
});
