import test from 'node:test';
import assert from 'node:assert/strict';
import {revise} from './multi/revise.mjs';
import {emptyPlan,scoped} from './multi/model.mjs';
import {describe} from './multi/features.mjs';
import {relatedSummary} from './multi/data.mjs';
const summary={source:'logs',left:'id',right:'device',time:'time',unique:'ticket'};
const plan=emptyPlan('分布');
plan.sources=[{id:'s',name:'设备',kind:'ontology',key:'id',type:'thing',x:'x',y:'y'},
 {id:'logs',name:'巡检',kind:'ontology',key:'id',type:'reading',time:'time'},
 {id:'orders',name:'工单',kind:'ontology',key:'id',type:'order'}];
plan.layers=[['全部设备','Point'],['告警设备','Point'],['巡检 H3 网格','H3'],['巡检热力','Heatmap']].map(([name,type],i)=>({
  id:'mapLayer'+i,name,type,map:plan.maps[0].id,source:'s',summary,measure:'$count',operation:'sum',palette:'Sunset'
}));
const data={s:[{id:'a',x:116,y:39},{id:'b',x:116,y:39}],logs:[
  {id:'1',device:'a',ticket:'t',time:'2026-05-01T00:00:00Z'},
  {id:'2',device:'b',ticket:'t',time:'2026-05-03T00:00:00Z'},
  {id:'3',device:'b',ticket:null,time:'2026-05-02T00:00:00Z'}],orders:[{id:'t'},{id:'unlinked'}]};
test('改图识别名称、保留歧义保护及原声明',()=>{
 const next=revise(plan,data,'把全部设备改成绿色，隐藏巡检H3网格，关闭巡检热力');
 assert.equal(next.layers[0].color,'#188654');
 assert.equal(next.layers[0].palette,undefined);
 assert.deepEqual(next.layers[1],plan.layers[1]);
 assert.equal(next.layers[2].visible,false);assert.equal(next.layers[3].visible,false);
 assert.equal(revise(next,data,'显示 H3 网格').layers[2].visible,true);
 assert.throws(()=>revise(plan,data,'隐藏点位'),/明确/);
 assert.throws(()=>revise(plan,data,'添加明细表'),/明确/);
 assert.equal(plan.layers[2].visible,undefined);
});
test('示例改图保留关联度量，同句明细沿用该关联来源',()=>{
 const next=revise(plan,data,'把热力图改成六边形，再加一个明细表',()=> 'extra');
 const layer=next.layers.at(-1);
 assert.equal(layer.type,'H3');assert.equal(layer.operation,'sum');assert.equal(layer.measure,'$count');
 assert.deepEqual(layer.summary,summary);
 assert.equal(next.nodes.at(-1).source,'logs');
});
test('同格多对象的计数、去重、最近记录与关联表口径',()=>{
 const p={...plan,nodes:[{id:'rows',component:'ChoraTable',source:'orders',config:{related:{source:'logs',field:'ticket',key:'id'}}}]};
 const views=scoped(p,data,[]);
 assert.deepEqual(views.rows.rows,[data.orders[0]]);
 for(const type of ['H3','Quadbin','Cluster']){
  const l={...plan.layers[2],type};
  const sums=relatedSummary(p,data,l,[],scoped);
  const {data:[group]}=describe(p,l,views,{[l.id]:sums},10);
  assert.equal(group.value,3);assert.equal(group.stats.count,3);
  assert.equal(group.stats.orders.size,1);assert.equal(group.stats.latest.id,'2');
 }
});
