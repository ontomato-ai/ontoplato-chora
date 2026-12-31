import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../geo-agent/compose.mjs';
import {validateScope} from '../geo-agent/scope.mjs';
import {checkLinks} from './multi/linkage.mjs';
import {scoped} from './multi/model.mjs';
import {readableColumns} from '../geo-agent/discovery.mjs';
const data={hubs:[{k:'H1',x:116,y:39},{k:'H2',x:117,y:39}],
  checks:[{k:1,station:'H1',ref:'A',time:'2026-01-02T01:00:00Z'},{k:2,station:'H1',ref:null,time:'2026-01-03T01:00:00Z'}],
  jobs:[{k:'A',site:'H1',opened:'2026-01-03T02:00:00Z'},{k:'B',site:'H1',opened:'2026-01-02T00:00:00Z'}]};
const sources=Object.keys(data).map(id=>({id,type:id,name:id,kind:'ontology',key:'k',
  display:{labels:Object.fromEntries(Object.keys(data[id][0]).map(k=>[k,k]))},
  ...id==='hubs'?{x:'x',y:'y'}:id==='checks'?{time:'time'}:{}}));
const loaded={sources,data,warnings:[]};
const b={sources,predicates:[],relations:[['hubs','checks','station'],['jobs','checks','ref'],['hubs','jobs','site','checks']]
 .map(([type,to,field,via])=>({parent:{type,field:'k'},child:{type:to,field},via})),
 independent:[{type:'jobs',time:'opened',via:'checks'}],focus:{terms:{checks:['检查'],jobs:['派单']}}};
const nodes=['checks','jobs'].map(source=>({source,component:'ChoraTable',config:{},id:source+'Rows',side:'left',name:source}));
const date={source:'checks',id:'rangeTime',kind:'dates'};
const request={title:'核对',sources:Object.keys(data),app:{filters:[date]},nodes,
 filterBindings:[{from:date.id,scope:'targets',targets:['checksRows']}]};
const make=(spec=request,notes=[])=>compose(spec,loaded,b,undefined,notes);
test('登记的关联明细跟随主表日期，空点位仍可选，主表无引用时工单为空',()=>{
 const p=make();
 assert.throws(()=>checkLinks(p),/缺少关联明细/);
 const scope=validateScope('每次检查对应的派单',p,loaded,b,{create:true});
 assert.equal(scope.changes.length,1);
 assert.deepEqual(scope.dates[0].tables,['checksRows','jobsRows']);
 checkLinks(p);
 for(const [k,day,n,m] of [['H1',2,1,1],['H1',3,1,0],['H2',2,0,0]]){
   const start=Date.parse('2026-01-0'+day+'T00:00:00Z');
   const view=scoped(p,data,[{source:'hubs',owner:'layer0',kind:'pick',values:[k]},
    {source:'checks',owner:date.id,field:'time',time:true,range:[start,start+86399999]}]);
   assert.deepEqual([view.layer0.rows.length,view.checksRows.rows.length,view.jobsRows.rows.length],[2,n,m]);
 }
 assert.deepEqual(request.filterBindings[0].targets,['checksRows']);
});
test('独立直连覆盖未经检查的派单，拦截全量与关联混用以及不响应点选的表',()=>{
 assert.throws(()=>validateScope('逐单核对全部派单',make(),loaded,b),/全量/);
 const p=make({...request,app:{...request.app,allRecords:['jobs']}});
 assert.throws(()=>validateScope('每次检查对应的派单',p,loaded,b),/关联明细/);
 const {tables}=validateScope('逐单核对全部派单',p,loaded,b);
 assert.equal(tables[1].count,2);
 assert.equal(tables[1].via,null);
 p.filterBindings.push({from:'layer0',scope:'targets',targets:['checksRows']});
 assert.throws(()=>checkLinks(p),/点选/);
});
test('只有明确要求保留空点位时才缩小默认日期范围，错误引用被拦截',()=>{
 const p=make({...request,filterBindings:[]});
 const s=validateScope('没有记录的站点也要找得到',p,loaded,b,{create:true});
 assert.equal(s.changes.length,1);
 assert.deepEqual(p.filterBindings.find(f=>f.from===date.id).targets,['checksRows','jobsRows']);
 p.nodes[1].config.related.field='station';
 assert.throws(()=>checkLinks(p),/登记关系/);
});
test('重复快捷日期无歧义才合并，手写两个重叠控件或未登记标题均失败',()=>{
 const notes=[];
 const d={source:'checks',id:date.id,component:'ChoraDateRangeControl',side:'top',config:{dimension:'time'}};
 const p=make({...request,nodes:[...nodes,d]},notes);
 assert.equal(notes.length,1);assert.equal(p.nodes.length,3);
 const other={...d,id:'otherDate'};
 assert.throws(()=>checkLinks(make({...request,app:{},filterBindings:[],nodes:[...nodes,d,other]})),/重复/);
 assert.throws(()=>make({...request,layers:[{type:'Point',source:'hubs',infoTitle:'不存在'}]}),/infoTitle/);
});
test('发现响应只含可读列名，未读到字段时明确失败',async()=>{
 const columns=await readableColumns(async()=>({data:[{k:'hidden'}],readable_fields:['k']}),['jobs']);
 assert.deepEqual(columns,{jobs:['k']});
 await assert.rejects(readableColumns(async()=>({data:[]}),['jobs']),/可读列/);
});
test('两张地图按可读边界隔离，左图圈选不隐藏右图，失效边界拒绝生成',()=>{
 const zone=(id,x)=>({id,name:id,geometry:{type:'Polygon',coordinates:[[[x-0.2,38],[x+.2,38],[x+.2,40],[x-.2,40],[x-.2,38]]]}});
 const areas=[zone('west',116),zone('east',117)];
 const input={data:{hubs:data.hubs,areas},sources:[sources[0],{id:'areas',kind:'zones',name:'边界',key:'id',geometry:'geometry'}],warnings:[]};
 const maps=areas.map(({id})=>({id,source:'hubs',focus:{source:'areas',id}}));
 const layers=maps.map(m=>({id:m.id+'Pins',map:m.id,type:'Point',source:'hubs'}));
 const p=compose({title:'对比',sources:['hubs',{id:'areas',kind:'zones'}],app:{},nodes:[],maps,layers},input,b);
 validateScope('分区对比',p,input,b,{create:true});
 const before=scoped(p,input.data,[]);
 assert.deepEqual(before.westPins.rows,[data.hubs[0]]);
 assert.deepEqual(before.eastPins.rows,[data.hubs[1]]);
 const selected=scoped(p,input.data,[{owner:'west',source:'hubs',geometry:areas[1].geometry}]);
 assert.equal(selected.westPins.rows.length,0);
 assert.deepEqual(selected.eastPins.rows,[data.hubs[1]]);
 p.maps[0].focus.id='missing';
 assert.throws(()=>validateScope('',p,input,b),/未唯一命中/);
});
test('按唯一主键核对一个对象，地图及其关联记录保持相同范围',()=>{
 const p=make({...request,maps:[{id:'map',source:'hubs',focus:{source:'hubs',id:'H2'}}]});
 validateScope('查看 H2 及明细',p,loaded,b,{create:true});
 const v=scoped(p,data,[]);
 assert.deepEqual(v.layer0.rows,[data.hubs[1]]);
 assert.equal(v.checksRows.rows.length,0);
 assert.equal(v.jobsRows.rows.length,0);
});

test('同一数据源保留其他来源记录，全局模式通过关联筛掉无匹配的明细',()=>{
 const p=make();
 const pick={source:'hubs',owner:'layer0',kind:'pick',values:['H2']};
 const count=scope=>scoped({...p,filterBindings:[{from:pick.owner,scope}]},data,[pick]).checksRows.rows.length;
 assert.equal(count('global'),0);
 assert.equal(count('source'),data.checks.length);
});
