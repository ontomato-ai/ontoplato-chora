import test from 'node:test';
import assert from 'node:assert/strict';
import {createState} from '../../src/multi/state.mjs';
import {emptyPlan} from '../../src/multi/model.mjs';
import {captureView,applyView} from './replay.mjs';
import {rememberAnalysis} from './history-maps.mjs';
import {choose,currentLink} from './quick-link.mjs';

const ref='live-'+'e'.repeat(32);
function runtime(){
 const plan=emptyPlan('回放');
 plan.maps[0].source='flow';
 plan.sources=[{id:'flow',kind:'ontology',type:'retail_flow',key:'id',name:'需求',x:'x',y:'y'}];
 plan.layers=[{id:'pin',type:'Point',source:'flow',name:'网格',map:'map'}];
 plan.nodes=[{id:'choice',component:'ChoraCategoryControl',name:'方案',source:'flow',config:{dimension:'id',initialValue:'A',multiple:false}}];
 plan.filterBindings=[{from:'map',scope:'global'},{from:'choice',scope:'global'}];
 const s=createState(plan,undefined,{readOnly:true});
 s.rows.flow=[{id:'A',x:0,y:1},{id:'B',x:2,y:3}];
 const rt={v:{center:[116,40],zoom:11.75,pitch:30,bearing:12},viewport:{value:false},
   shape:{kind:'polygon',ring:[[0,0],[1,1],[2,0],[0,0]]},selection:()=>rt.shape,camera:()=>rt.v,
   sync:v=>{rt.v=v},restoreSelection:d=>{rt.shape=d},clear:()=>{rt.shape=null},stopView:()=>{rt.viewport.value=false},close(){}};
 s.runtime.set('map',rt);
 s.filters.set('choice',{owner:'choice',field:'id',source:'flow',label:'方案 B',values:['B']});
 choose(s,'map','view');
 return {s,rt};
}
test('restores viewport, camera, choices, polygon and local rule without changing the published plan',()=>{
 const {s,rt}=runtime(),before=JSON.stringify(s.p);
 s.filters.set('map:view',{kind:'view',label:'当前视野',owner:'map',source:'flow',geometry:{type:'Polygon',coordinates:[rt.shape.ring]}});
 const v=captureView(s,ref,1);
 rt.v.zoom=3;s.reset();s.localRules.clear();
 applyView(s,ref,1,v);
 assert.equal(rt.v.zoom,11.75);
 assert.equal(rt.v.pitch,30);
 assert.equal(rt.v.bearing,12);
 assert.equal(rt.shape.kind,'polygon');
 assert.equal(rt.viewport.value,true);
 assert.equal(currentLink(s,'map').current,'view');
 assert.deepEqual(s.filters.get('choice').values,['B']);
 assert.equal(JSON.stringify(s.p),before);
});
test('rejects another map, changed revision, malformed geometry and unavailable choices before mutating state',()=>{
 const {s,rt}=runtime(),v=captureView(s,ref,1);
 assert.throws(()=>applyView(s,'other',1,v));
 assert.throws(()=>applyView(s,ref,2,v));
 const damaged=structuredClone(v);
 damaged.maps[0].drawing.ring.pop();
 assert.throws(()=>applyView(s,ref,1,damaged));
 s.rows.flow=[];
 assert.throws(()=>applyView(s,ref,1,v));
 assert.ok(rt.shape);
});
test('session associations preserve distinct turns and reject cross-session or cross-map writes',async()=>{
 let record;
 const files={readFile:async()=>({metadata:{revision:1},data:new Blob([record])}),writeFile:async(_,v)=>{record=v}};
 record=JSON.stringify({session:'s',agent:'a',refs:[ref]});
 const view=captureView(runtime().s,ref,1);
 for(const run of ['one','two','one'])await rememberAnalysis(files,'s','a',ref,{...view,run});
 assert.deepEqual(JSON.parse(record).frames.map(f=>f.run),['one','two']);
 await assert.rejects(rememberAnalysis(files,'s2','a',ref,{...view,run:'bad'}));
 await assert.rejects(rememberAnalysis(files,'s','a',ref,{...view,run:'bad',ref:'other'}));
});

test('会话地图仅在查看态恢复同一附件的选区和筛选',()=>{
 const {s,rt}=runtime();
 const source='session.run.a1234567-89a.'+'f'.repeat(64);
 s.adapters.readOnly=false;
 s.edit.value=false;
 const view=captureView(s,source);
 assert.ok(view);
 s.reset();
 assert.throws(()=>applyView(s,source.replace('session','other'),undefined,view));
 applyView(s,source,undefined,view);
 assert.equal(rt.shape.kind,'polygon');
 assert.deepEqual(s.filters.get('choice').values,['B']);
 s.edit.value=true;
 assert.equal(captureView(s,source),null);
 assert.throws(()=>applyView(s,source,undefined,view));
});

import {frameMessage,questionFrames,historyPrompt} from './result.mjs';

test('先写服务端再分配运行号，关闭页面后只靠服务端历史还原同题的不同选区',async()=>{
 let raw=JSON.stringify({session:'s',agent:'a',refs:[ref]});
 const files={readFile:async()=>({metadata:{revision:1},data:new Blob([raw])}),writeFile:async(_,v)=>{raw=v}};
 const view=captureView(runtime().s,ref,1);
 const messages=[];
 for(const n of [1,2,3]){
   const request='bc923bc1-d4e2-44d2-b0ce-500aef897ad'+n;
   const frame={...view,run:request,request,filters:n===1?view.filters:[]};
   await rememberAnalysis(files,'s','a',ref,frame);
   if(n===3)break;
   const content=frameMessage('哪些符合？\n\n【Chora 点图统计 v1】\n统计\n【统计结束】',request);
   assert.deepEqual(historyPrompt(content),{kind:'pointFacts',label:'哪些符合？'});
   messages.push({runId:'r'+n,message:{role:'user',content:[{type:'text',text:content}]}});
 }
 const history={session:{id:'s',agentId:'a'},messages};
 const saved=JSON.parse(raw);
 const frames=questionFrames(saved,history);
 assert.deepEqual(frames.map(f=>f.run),['r1','r2']);
 assert.deepEqual(frames[0].maps[0].drawing,view.maps[0].drawing);
 assert.ok(frames[0].filters.length);
 assert.deepEqual(frames[1].filters,[]);
 assert.deepEqual(questionFrames({...saved,session:'other'},history),[]);
 assert.deepEqual(questionFrames({...saved,agent:'other'},history),[]);
 messages.push({...messages[0],runId:'copied'},{runId:'r2',message:{role:'assistant',stopReason:'aborted'}});
 assert.deepEqual(questionFrames(saved,history).map(f=>f.run),['r1']);
});
test('兼容旧快照，忽略未投递编号和恶意编号',()=>{
 const old={schema:1,run:'existing'};
 const saved={session:'s',agent:'a',frames:[old,{...old,run:'bad',request:'bad'}]};
 const history={session:{id:'s',agentId:'a'},messages:['bad','existing'].map(runId=>({runId,message:{role:'user',content:'问题'}}))};
 assert.deepEqual(questionFrames(saved,history),[old]);
 assert.throws(()=>frameMessage('问题','bad'));
});

import {captureDataset,createReplayData} from './replay-data.mjs';
import {checkedView} from './replay.mjs';
test('历史恢复按保存的行校验已删除的筛选值，多次回放后还原实时行',()=>{
 const {s}=runtime(),history=createReplayData();
 s.p.sources.push({...s.p.sources[0],id:'other'});
 s.rows.other=[{id:'A',value:12}];
 const view={...captureView(s,ref,1),dataset:captureDataset(s)};
 const play=v=>history.enter(s,v,(state,f)=>checkedView(state,ref,1,f),(state,f)=>applyView(state,ref,1,f));
 s.rows.other[0].value=45;
 const latest=s.rows.flow=[{id:'A',x:20,y:31}];
 assert.throws(()=>play({...view,revision:2}));
 assert.equal(s.rows.flow,latest);
 play(view);
 assert.equal(s.rows.flow[1].x,2);
 assert.equal(s.rows.other[0].value,12);
 assert.deepEqual(s.filters.get('choice').values,['B']);
 play({...view,dataset:undefined,filters:[]});
 assert.equal(s.rows.flow.length,0);
 assert.equal(s.p.layers[0].visible,false);
 history.leave(s);
 assert.equal(s.rows.flow,latest);
 assert.equal(s.rows.other[0].value,45);
});
test('不保存未加载或主键冲突的数据',()=>{
 const {s}=runtime();
 s.loading.flow=true;
 assert.throws(()=>captureDataset(s),/加载/);
 s.loading.flow=false;
 s.rows.flow.push({...s.rows.flow[0]});
 assert.throws(()=>captureDataset(s),/重复/);
 delete s.rows.flow;
 assert.throws(()=>captureDataset(s),/不完整/);
});

test('存储配额不足时的本地轮次沿用唯一消息编号，用户问题不显示内部标记',()=>{
 const id='11111111-1111-4111-a111-000000000000';
 const content=frameMessage('哪些符合？\n\n【Chora 点图统计 v1】\n统计\n【统计结束】',id,true);
 assert.deepEqual(historyPrompt(content),{kind:'pointFacts',label:'哪些符合？',temporary:id});
 const saved={session:'s',agent:'a',frames:[{schema:1,request:id,run:id}]};
 const history={session:{id:'s',agentId:'a'},messages:[{runId:'r',message:{role:'user',content}}]};
 assert.equal(questionFrames(saved,history)[0].run,'r');
 assert.deepEqual(questionFrames({...saved,frames:[]},history),[]);
});
