import test from 'node:test';
import assert from 'node:assert/strict';
import {withMapReport} from '../geo-agent/map-report.mjs';
import {coverageProfile,updatedCoverage,coverageStats} from './coverage.mjs';

function fixture(){
 const source={id:'points',key:'id',name:'样本',display:{labels:{
   id:'编号',d:'最近现有网点距离（米）',q:'需求（单/日）',area:'分组'}}};
 const layers=[true,false].map(inside=>({id:String(inside),type:'Point',source:source.id,
   distanceBand:{inside,field:'d',meters:400}}));
 const plan={sources:[source],maps:[{}],layers,nodes:[],filterBindings:[],links:[]};
 const data={points:[{id:1,d:400,q:1,area:'a'},{id:2,d:440,q:3,area:'b'},{id:3,d:600,q:6,area:'a'}]};
 return {plan,data,report:withMapReport(plan,{data})};
}

test('完整同源报表保留覆盖关联，更新只改变图层，按原始行重新算需求占比',()=>{
 const {plan,report,data}=fixture();
 assert.deepEqual(coverageProfile(report),coverageProfile(plan));
 assert.equal(coverageStats(coverageProfile(report),data).percent,10);
 const next=updatedCoverage(report,450);
 assert.deepEqual(next.nodes,report.nodes);
 assert.equal(coverageStats(coverageProfile(next),data).percent,40);
});
test('混合来源、局部筛选、自定义度量和缺失报表均不推断覆盖关联',()=>{
 for(const change of [p=>p.nodes[1].source='other',p=>p.nodes[0].where='area',
   p=>p.nodes[1].config.measure='q',p=>p.layers[0].where='area',p=>p.nodes.pop(),
   p=>p.nodes[0].conditionLayer='true',p=>p.filterBindings.pop(),p=>p.nodes[2].config.targetLayer='unknown']){
   const {report}=fixture();
   change(report);
   assert.equal(coverageProfile(report),null);
 }
});
