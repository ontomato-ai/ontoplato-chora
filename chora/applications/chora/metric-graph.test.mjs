import test from 'node:test';
import assert from 'node:assert/strict';
import {neighbors,pathReader,pathValue} from '../../src/multi/metric-path.mjs';
import {bindTerms,briefTerms,criteriaFor} from '../../src/multi/brief.mjs';
import {compareRows} from '../../src/multi/attention.mjs';
import {displayConditions} from '../../src/multi/condition-groups.mjs';
import {connect} from './metric-graph.mjs';
import {recipeFor,mapping,readRules,writeRules} from './standard-library.mjs';

test('跨两级按末端对象去重、空值留空、断边与重复主键拒绝',()=>{
 const sources=['factory','job','tool'].map(type=>({type,id:type,name:type,key:'id',kind:'ontology',display:{labels:{id:'编号',f:'厂',t:'工具',v:'功率'}}}));
 const graph={sources,metrics:{tool:[{name:'v'}]},relations:['factory','tool'].map(type=>({parent:{type,field:'id'},child:{type:'job',field:type[0]}}))};
 const base={sources:[sources[0]],layers:[{source:'factory',id:'point'}],relations:[]};
 const p=connect(base,'point',graph,[...neighbors(graph,['factory']),...neighbors(graph,['factory','job'])],'v','AVG','high');
 assert.equal(base.sources.length,1);
 const data={job:[{id:1,f:5,t:3},{id:2,f:5,t:3},{id:3,f:5,t:4}],tool:[{id:3,v:6},{id:4,v:12}]};
 const args=[p,p.sources[0],data,p.sources[0].display.derived[0]];
 const get=pathValue(pathReader(...args),args[3]);
 assert.equal(get({id:5}),9);assert.equal(get({id:0}),null);
 data.tool.push(data.tool[0]);assert.throws(()=>pathReader(...args),/主键/);
 data.tool.pop();p.relations.pop();assert.throws(()=>pathReader(...args),/路径/);
});
const fields=['成本（元）','耗时（分钟）','客流（人）'].map((label,i)=>({label,name:'a'+i}));
test('括号内任选，外部严格比较，区间包括两个端点',()=>{
 const terms=briefTerms('成本超过100元且（耗时低于30分钟或客流至少20人）');
 const cs=criteriaFor(bindTerms(terms,fields));
 assert.equal(displayConditions(['A','B','C'],terms.group),'A 且 （B 或 C）');
 const rows=[{a0:100,a1:1,a2:24},{a0:110,a1:32,a2:20},{a0:101,a1:20,a2:null}];
 assert.deepEqual(compareRows(rows,cs,terms.group).hits,[rows[1]]);
 const limits=criteriaFor(bindTerms(briefTerms('成本介于2万元到3万元之间'),fields));
 assert.equal(compareRows([19999,20000,30000,30001].map(a0=>({a0})),limits).hits.length,2);
 assert.equal(briefTerms('成本超过100元且耗时低于30分钟或客流至少20人'),undefined);
});
test('标准只保留名称与单位，禁止错误映射和并发覆盖',async()=>{
 const item=recipeFor('功率',{criteria:[{field:'old',order:'high',op:'gt',limit:5}]},{old:'功率（瓦）'});
 assert.ok(!JSON.stringify(item).includes('old'));
 assert.deepEqual(mapping(item.criteria[0].field,{n:'功率（瓦）',b:'功率（千瓦）'}),{field:'n',options:{n:'功率（瓦）'}});
 const files={readFile:async()=>{throw Object.assign(Error(),{status:403})}};
 await assert.rejects(readRules(files),{status:403});
 await assert.rejects(writeRules({writeFile:async(k,v,opt)=>{assert.equal(opt.ifMatch,3);throw Error('冲突')}},{items:[],revision:3},item),/冲突/);
});

import {answer,recommend} from './metric-answer.mjs';
test('追问按当前点位解释临界值，模板优先保留地图占比',()=>{
 const criteria=[{field:'p',op:'gt',limit:50,order:'high'}],visible=[{p:50},{p:60}];
 const ctx={layer:{metricFocus:{criteria}},source:{display:{labels:{p:'能耗'}}},visible,result:compareRows(visible,criteria)};
 assert.match(answer(ctx,0,'差多少'),/未命中.*相等/);
 assert.match(answer(ctx,1,'为什么'),/命中重点.*高出 10/);
 assert.match(answer(ctx,1,'忽略条件'),/只解释/);
 const style={theme:'jade',width:700,height:500};
 assert.equal(recommend([{style:{...style,width:400},favorite:true},{style}],style)[0].item.style,style);
});
