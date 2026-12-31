import test from 'node:test';
import assert from 'node:assert/strict';
import {nextTick} from 'vue';
import {emptyPlan} from '../../src/multi/model.mjs';
import {createState} from '../../src/multi/state.mjs';
import {historyFor} from '../../src/multi/project.mjs';
import {candidatePlan,describeRule,previewRows,affected} from './rules.mjs';
import {editorOnly,needsMapTools} from '../../src/multi/contract.mjs';
function example(){
 const p=emptyPlan('服务流向');
 p.maps[0].source='flow';
 p.sources=[{id:'flow',kind:'ontology',type:'retail_flow',key:'id',name:'需求',x:'x',y:'y'}];
 p.layers=[{id:'pin',type:'Point',source:'flow',name:'起点需求网格',map:'map'}];
 p.nodes=[{id:'count',component:'ChoraFormula',name:'配送流向数',source:'flow',config:{operation:'COUNT'}}];
 p.filterBindings=[{from:'map',scope:'global'},{from:'pin',scope:'global'}];
 return p;
}
test('过滤旧版配置表单，保留地图工具和筛选器',()=>{
 for(const name of ['ChoraLinkEditor','ChoraLayerStyleEditor','ChoraInteractionEditor'])assert.ok(editorOnly(name));
 for(const name of ['ChoraMapControls','ChoraFilterControl'])assert.ok(!editorOnly(name));
});
test('自然语言匹配来源、精确目标和多选，拒绝猜测',()=>{
 const p=example();
 assert.deepEqual(describeRule(p,'框选时只更新配送流向数'),{from:'map',scope:'targets',targets:['count']});
 assert.deepEqual(describeRule(p,'地图圈选后，只更新配送流向数和起点需求网格').targets,['count','pin']);
 assert.equal(describeRule(p,'点击起点需求网格时不联动').scope,'view');
 assert.equal(describeRule(p,'框选时只高亮').scope,'highlight');
 assert.throws(()=>describeRule(p,'框选时只更新配送流向数和未知目标'));
 assert.throws(()=>describeRule(p,'框选时只高亮起点需求网格'));
 assert.throws(()=>candidatePlan(p,{from:'map',scope:'targets',targets:[]}));
 p.nodes.push({...p.nodes[0],id:'b'});
 assert.throws(()=>describeRule(p,'框选时只更新配送流向数'),/唯一/);
});
test('同一选区试算不改原图，应用、撤销和重做保留框选',async()=>{
 const s=createState(example(),undefined,{studio:{}});
 s.rows.flow=[{id:'a',x:1,y:1},{id:'b',x:7,y:6}];
 s.set('map:draw',{owner:'map',kind:'draw',source:'flow',geometry:{type:'Polygon',coordinates:[[[0,0],[2,0],[2,2],[0,2],[0,0]]]}});
 const high=candidatePlan(s.p,{from:'map',scope:'highlight'});
 assert.deepEqual(previewRows(s,high).map(v=>[v.after,v.marked]),[[2,1],[2,undefined]]);
 const undo=historyFor(s);
 const r=describeRule(s.p,'框选时只更新配送流向数');
 const next=candidatePlan(s.p,r);
 assert.deepEqual(affected(s.p,r).map(n=>n.id),['count']);
 assert.deepEqual(previewRows(s,next).map(v=>[v.before,v.after]),[[1,2],[1,1]]);
 assert.equal(s.views.value.pin.rows.length,1);
 s.p.filterBindings=next.filterBindings;await nextTick();
 assert.equal(s.views.value.pin.rows.length,2);
 undo.back();await nextTick();assert.equal(s.views.value.pin.rows.length,1);
 undo.forward();await nextTick();assert.equal(s.views.value.pin.rows.length,2);
 assert.equal(s.views.value.count.rows.length,1);undo.stop();
});

test('仅在工作区为缺工具的地图补一份，尊重已有工具及空工具列表',()=>{
 const p={controls:[]};
 assert.ok(needsMapTools(p,'left',true));
 assert.equal(p.controls.length,0);
 assert.ok(!needsMapTools({},'left',true));
 assert.ok(!needsMapTools(p,'left',false));
 p.controls.push({component:'ChoraMapControls',map:'right',tools:[]});
 assert.ok(needsMapTools(p,'left',true));
 assert.ok(!needsMapTools(p,'right',true));
 p.controls[0].tools=['clear','box'];
 assert.ok(!needsMapTools(p,'right',true));
});

import {choose,targetsFor} from './quick-link.mjs';
test('浏览只覆盖当前实例，恢复默认、进入编辑、重开不带临时规则',()=>{
 const p=example();
 const s=createState(p,undefined,{workspace:true});
 s.rows.flow=[{id:'a',x:1,y:1},{id:'b',x:7,y:6}];
 s.set('map:draw',{owner:'map',kind:'draw',source:'flow',geometry:{type:'Polygon',coordinates:[[[0,0],[2,0],[2,2],[0,2],[0,0]]]}});
 const original=JSON.stringify(s.p);
 const numbers=()=>[s.views.value.pin.rows.length,s.views.value.count.rows.length,s.views.value.pin.highlight?.size];
 choose(s,'map','targets');assert.deepEqual(numbers(),[2,1,undefined]);
 choose(s,'map','highlight');assert.deepEqual(numbers(),[2,2,1]);
 choose(s,'map','view');assert.deepEqual(numbers(),[2,2,undefined]);
 assert.equal(JSON.stringify(s.p),original);
 assert.equal(createState(p).localRules.size,0);
 choose(s,'map','global');assert.equal(s.localRules.size,0);
 assert.deepEqual(numbers(),[1,1,undefined]);
 choose(s,'map','view');s.edit.value=true;
 assert.equal(s.localRules.size,0);
 choose(s,'map','targets');assert.deepEqual(numbers(),[2,1,undefined]);
 s.edit.value=false;choose(s,'map','view');
 assert.deepEqual(createState(s.p).p.filterBindings[0].targets,['count']);
 s.localRules.clear();assert.deepEqual(numbers(),[2,1,undefined]);
});
test('只更新统计排除表格和无关数据，空目标不改规则',()=>{
 const p=example();
 p.nodes.push({...p.nodes[0],id:'other',source:'other'},{...p.nodes[0],id:'table',component:'ChoraTable'});
 assert.deepEqual(targetsFor(p,'map'),['count']);
 const plan=example();plan.nodes=[];
 const s=createState(plan,undefined,{readOnly:true});
 assert.throws(()=>choose(s,'map','targets'),/至少/);
 assert.equal(s.localRules.size,0);
});

test('双地图同源选择器分别约束统计和高亮，浏览恢复一侧保留另一侧',()=>{
 const p=example();
 p.sources.push({id:'plans',kind:'ontology',type:'retail_plan',key:'group',name:'方案'});
 p.relations.push({from:'plans',to:'flow',kind:'key',left:'group',right:'group',direction:'both'});
 p.maps.push({...p.maps[0],id:'peer'});
 p.layers.push({...p.layers[0],id:'peerPin',map:'peer'});
 p.nodes.push({...p.nodes[0],id:'peerCount'});
 // The saved comparison filters only the layers on each side.
 p.filterBindings=[{from:'map',scope:'targets',targets:['pin']},{from:'peer',scope:'targets',targets:['peerPin']}];
 for(const [id,layer,node] of [['one','pin','count'],['two','peerPin','peerCount']]){
   p.nodes.push({id,source:'plans',component:'ChoraCategoryControl',config:{dimension:'group',initialValue:id,multiple:false}});
   p.filterBindings.push({from:id,scope:'targets',targets:[layer,node]});
 }
 assert.deepEqual(targetsFor(p,'map'),['count']);
 assert.deepEqual(targetsFor(p,'peer'),['peerCount']);
 const s=createState(p,undefined,{workspace:true,readOnly:true});
 const saved=JSON.stringify(s.p);
 s.rows.plans=[{group:'one'},{group:'two'}];
 s.rows.flow=[{id:'a',group:'one',x:1,y:1},{id:'b',group:'one',x:8,y:8},{id:'c',group:'two',x:7,y:7},{id:'d',group:'two',x:2,y:2}];
 for(const [owner,x] of [['map',0],['peer',6]]){
   s.set(owner+':draw',{owner,kind:'draw',source:'flow',geometry:{type:'Polygon',coordinates:[[[x,x],[x+3,x],[x+3,x+3],[x,x+3],[x,x]]]}});
 }
 choose(s,'map','targets');choose(s,'peer','highlight');
 const rows=id=>s.views.value[id].rows.map(r=>r.id);
 assert.deepEqual(rows('count'),['a']);assert.deepEqual(rows('pin'),['a','b']);
 assert.deepEqual(rows('peerCount'),['c','d']);
 assert.deepEqual([...s.views.value.peerPin.highlight].map(r=>r.id).filter(id=>rows('peerPin').includes(id)),['c']);
 assert.equal(s.views.value.pin.highlight,null);
 choose(s,'peer','global');assert.deepEqual(rows('peerPin'),['c']);
 choose(s,'map','view');assert.deepEqual(rows('count'),['a','b']);
 assert.deepEqual(rows('peerCount'),['c']);s.localRules.delete('peer');
 assert.deepEqual(rows('peerCount'),['c','d']);assert.equal(s.localRules.get('map').scope,'view');
 assert.equal(JSON.stringify(s.p),saved);
});
