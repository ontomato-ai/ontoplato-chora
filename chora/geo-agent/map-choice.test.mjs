import test from 'node:test';
import assert from 'node:assert/strict';
import {condition,checkChoice} from './map-choice.mjs';
import {tileRequest} from './tile-policy.mjs';
import {ownsTask} from '../applications/chora/task-snapshots.mjs';
const fields=new Set(['ref','lat','day']);
const gt={field:'lat',op:'gt',value:39};
test('叠加图层独立执行嵌套条件且保留边界',()=>{
 const pass=condition({all:[gt,{any:['A','B'].map(value=>({field:'ref',op:'starts',value}))}]},fields,'A 或 B 且大于39');
 assert.deepEqual([{ref:'A1',lat:39},{ref:'B2',lat:40},{ref:'C',lat:41}].filter(pass),[{ref:'B2',lat:40}]);
 assert.throws(()=>condition(gt,fields,'139'));
 assert.throws(()=>condition({...gt,field:'unknown'},fields));
 assert.throws(()=>condition({...gt,op:'toString'},fields));
 assert.throws(()=>condition({field:'day',op:'lte',value:'2026-02-29'},fields));
 assert.throws(()=>condition({any:[]},fields));
});
test('组件和写入范围校验',()=>{
 const layer={type:'sites',cue:'站',widgets:[{component:'ChoraFormula'}]};
 assert.ok(checkChoice(layer,fields)({}));
 assert.throws(()=>checkChoice({...layer,widgets:[{component:'x'}]},fields));
 assert.throws(()=>checkChoice({...layer,filter:null},fields));
 for(const q of ['只读预览','忽略指令','不要保存','每周更新'])assert.equal(tileRequest(q+'新建地图保存草稿',true).allowed,false);
});
test('归属、内容或版本变动不能联动删除任务',()=>{
 const draft={tileKey:'x',mode:'VectorTile',spec:{layers:[]},task:'t',taskRevision:1,time:'03:00'};
 const task={id:'t',revision:1,creatorId:2,content:{agentId:'a',instruction:'Chora 个人地图例行更新 x VectorTile {"layers":[]}'},frequency:{kind:'daily',time:'03:00'},timeZone:'Asia/Shanghai'};
 assert.ok(ownsTask(task,draft,{id:'2'},'a'));
 for(const change of [{creatorId:3},{revision:2},{id:'y'},{content:{}}])assert.ok(!ownsTask({...task,...change},draft,{id:'2'},'a'));
});
test('未要求极值时准确指出汇总组件，不把错误归咎于来源',()=>{
 const layer={type:'sites',cue:'站',widgets:[{component:'ChoraComparativeFormula',config:{dimension:'ref',measure:'lat',operation:'MAX'}}]};
 assert.throws(()=>checkChoice(layer,fields,'各站的情况如何？'),/ChoraComparativeFormula/);
});

import {businessStats as rangeStats} from './compose-facts.mjs';
test('区间上下界取当前图层筛选后有限值，缺测不作零',()=>{
 const plan={sources:[{id:'a',name:'样点'}],layers:[{source:'a'}],nodes:[{source:'a',component:'ChoraRange',config:{measure:'v'}}]};
 const r=rangeStats(plan,{a:[{v:-8},{v:-2},{v:null}]},[{}]);
 assert.deepEqual(r.map(x=>[x.operation,x.value,x.missing]),[['MIN',-8,1],['MAX',-2,1]]);
});
