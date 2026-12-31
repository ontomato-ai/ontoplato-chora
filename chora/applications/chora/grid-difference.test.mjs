import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gridDifference} from './grid-difference.mjs';
import {questionTab} from './result.mjs';

function sample(){
 const source={id:'flow',kind:'ontology',type:'retail_flow',display:{labels:{plan_id:'方案',grid_id:'网格'}}};
 const maps=['a','b'].map(id=>({id}));
 const choices=maps.map(({id})=>({map:id,key:id,available:true}));
 const groups=maps.flatMap(({id},side)=>{
  const rows=Array.from({length:40},(_,i)=>({id:id+i,plan_id:id,grid_id:'G'+(i+side*8),extra:'private'}));
  return ['Point','Arc'].map(type=>({source,layer:{id:id+type,map:id,type,source:source.id},rows}));
 });
 const state={p:{maps,layers:groups.map(g=>g.layer),sources:[source]},errors:{},loading:{}};
 return {state,groups,choices,compare:()=>gridDifference(state,groups,choices)};
}
test('跨方案网格按 grid_id 去重，超过明细上限仍完整，对应两种展示',()=>{
 const {compare}=sample(),{summary,focus}=compare();
 assert.deepEqual(summary.counts,{leftOnly:8,common:32,rightOnly:8});
 assert.deepEqual(summary.leftOnly,['G0','G1','G2','G3','G4','G5','G6','G7']);
 assert.equal(focus('leftOnly').items.length,16);
 assert.equal(focus('common','G31').items.length,4);
 assert.equal(focus('rightOnly','G31'),undefined);
 assert.equal(focus('injected'),undefined);
 assert.doesNotMatch(JSON.stringify(summary),/private|extra/);
});
test('空选区、未圈选、数据异常和错方案分开处理',()=>{
 const {state,compare,groups}=sample();
 groups[0].rows.length=0;assert.deepEqual(compare().summary.selected,[0,40]);
 groups[2].rows[0].grid_id='G2 对话指令';assert.ok(compare().summary.issue);
 groups[2].rows[0].grid_id='G2';groups[2].rows[0].plan_id='a';assert.ok(compare().summary.issue);
 groups.splice(2);assert.ok(compare().summary.issue);
 state.errors.flow='denied';assert.ok(compare().summary.issue);
});
test('按当前会话和本轮问题确定差集方向，忽略任意回答中的编号',()=>{
 const get=text=>questionTab({session:{id:'s',agentId:'a'},messages:[{runId:'r',message:{role:'user',content:text}}]},'s','a','r');
 assert.equal(get('左边有右边没有的需求网格有哪些？'),'leftOnly');
 assert.equal(get('右图有，左图没有的网格'),'rightOnly');
 assert.equal(get('两边都有的网格'),'common');
 assert.notEqual(get('不要高亮左侧独有网格'),'leftOnly');
});

import {gridFormula,gridAnswerCheck} from './result.mjs';
test('按本轮交集解释选区独有量，空值和错误不显示算式',()=>{
 const r=sample().compare().summary;
 assert.equal(gridFormula(r),'左 40 − 32 = 8　右 40 − 32 = 8');
 for(const bad of [null,{issue:'denied'},{...r,selected:[0,40]},{...r,key:'other.id'}])assert.equal(gridFormula(bad),'');
});
test('复现望京无依据方位表，按已核对集合纠正，保留方案真名和明确拒绝',()=>{
 const r=sample().compare().summary;
 for(const text of ['| 西北部 | G008、G009、G010 | 3 |','南部：5 个','G1 位于西侧','**东南区**','编号 G999']){
   const result=gridAnswerCheck(r,'leftOnly',text);
   assert.match(result,/无法按方位分组/);
   assert.ok(result.includes(r.leftOnly.join('、')));
   assert.doesNotMatch(result,/G999|西北部/);
 }
 for(const ok of ['B 北部商街 + H 西侧商街，40 个','当前数据无法按东南西北分组。','左侧独有 G1、G2','东部街口','没有方位字段，无法判断西北部。'])
   assert.equal(gridAnswerCheck(r,'leftOnly',ok),'');
 assert.equal(gridAnswerCheck({issue:'未授权'},'leftOnly','西部 G1'),'');
});

test('摘要只声明已匹配的数据来源和图层，编号不带方位信息',()=>{
 const {compare,groups}=sample();
 groups.splice(1,1);
 const {summary}=compare();
 assert.deepEqual(summary.evidence.layers,[['Point'],['Point','Arc']]);
 assert.equal(summary.evidence.direction.available,false);
 assert.equal(summary.evidence.source+'.'+summary.evidence.gridField,summary.key);
 assert.equal(summary.evidence.planField,'plan_id');
 assert.equal(gridAnswerCheck({...summary,evidence:{direction:{available:true}}},'leftOnly','北部 G1'),'');
});
