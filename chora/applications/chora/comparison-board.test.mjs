import {test} from 'node:test';
import assert from 'node:assert/strict';
import {comparisonBoard} from './comparison-board.mjs';
import {emptyPlan,scoped,checkPlan} from '../../src/multi/model.mjs';
import {comparisonRows} from '../../src/multi/scheme-comparison.mjs';

test('two comparison sides explain exclusive hits and route filters by mode',()=>{
 const build=(limit)=>{
   const plan=emptyPlan('来源');
   const s={id:'events',type:'events',key:'id',kind:'ontology',x:'lng',y:'lat',display:{labels:{id:'编号',name:'名称',depth:'深度',lng:'经度',lat:'纬度'}}};
   plan.sources=[s];
   plan.layers=[{id:'points',type:'Point',source:'events',map:'map',label:'name',metricFocus:{
     field:'depth',order:'high',theme:'blue',criteria:[{field:'depth',op:'gt',limit,order:'high'}]}}];
   plan.nodes=[{id:'stat',source:'events',component:'ChoraBar',config:{dimension:'name',measure:'depth',operation:'MAX'}}];
   return {plan,subject:{id:'events'},data:{events:[{id:'a',name:'A',depth:34},{id:'b',name:'B',depth:39}]}};
 };
 const {plan,data}=comparisonBoard([build(35),build(30)],[{number:1},{number:2}],false);
 checkPlan(plan);
 const input=comparisonRows(plan,data);
 assert.equal(input.right_events[0].chora_scheme_match,'仅本侧命中');
 assert.match(input.right_events[0].chora_scheme_reason,/深度 34/);
 const filter={owner:'left_search',source:'left_events',field:'name',text:'a'};
 assert.equal(scoped(plan,input,[filter]).right_stat.rows.length,2);
 plan.schemeComparison.sync=true;
 assert.equal(scoped(plan,input,[filter]).right_stat.rows.length,1);
 assert.equal(scoped(plan,input,[filter]).left_stat.rows.length,0);
});
