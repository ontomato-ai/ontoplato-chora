import test from 'node:test';
import assert from 'node:assert/strict';
import {selections} from './design.mjs';
import {catalog,componentConfig,composeWidgets} from './map-components.mjs';
import {checkChoice} from './map-choice.mjs';
test('目录决定候选来源，允许同源多视角，拒绝目录外关联、模式与筛选注入',()=>{
 const list=[['r','巡查'],['a','服务站']];
 const c={type:'r',widgets:[]};
 const [l,r]=selections([c,{...c,join:{type:'a',op:'nearest',keep:'all'}}],list);
 assert.equal(l.cue,'巡查');
 assert.equal(r.join.cue,'服务站');
 assert.throws(()=>selections([{...c,join:{type:'x'}}],list));
 assert.throws(()=>selections([{...c,cue:'x'}],list));
 assert.throws(()=>checkChoice({...l,mode:'x'},new Set()));
 assert.throws(()=>checkChoice({...l,filter:{field:'n',op:'gte',value:8}},new Set(['n']),'展示巡查'));
 const d=catalog();
 assert.deepEqual(Object.keys(d.layerLabels),d.layers);
 assert.ok(Object.values(d.layerLabels).every(label=>label.trim()));
 assert.equal(new Set([d.map,...d.layers,...Object.keys(d.widgets),...Object.keys(d.controls),...Object.keys(d.panels)]).size,43);
});
test('回放按指定轨迹编号绑定当前图层，不接受未知字段',()=>{
 const w={component:'ChoraPlayback',config:{period:'dt',track:'vehicle'}};
 const plan={layers:[{source:'t',id:'L'}],nodes:[],filterBindings:[]};
 composeWidgets(plan,{widgets:[w]},{id:'t',name:'巡查',display:{labels:{dt:'时刻',vehicle:'车辆'}}},[{dt:'2026-01-02',vehicle:'A'}]);
 assert.equal(plan.nodes[0].config.targetLayer,'L');
 assert.ok(!w.config.targetLayer);
 assert.throws(()=>componentConfig(w,new Set(['dt'])));
});
import {profile} from './design.mjs';
test('只返回用户原话命中的字符串，避免回传完整属性样本',()=>{
 const result=profile([{x:'甲区'},{x:'乙区'},{x:'甲区'}],[['x','区域','varchar',false]],'看甲区');
 assert.deepEqual(result[0].mentioned,['甲区']);
 assert.equal(result[0].distinct,2);
 assert.ok(!JSON.stringify(result).includes('乙区'));
});
import {evidence,checkSpatialRequest} from './design.mjs';
test('距离统计不接受预汇总列，最近点绑定双端坐标，跨引擎尾数不影响校验',()=>{
 const q='周边300米内有多少个服务点';
 assert.throws(()=>checkSpatialRequest([{type:'a'}],q));
 checkSpatialRequest([{join:{op:'radius'}}],q);
 const shape=(distanceM,nearestX)=>evidence({sources:[{id:'a'}]},{a:[{x:0,y:0,nearestX,nearestY:1,distanceM}]},[{join:{op:'nearest'}}]);
 assert.deepEqual(shape(0.3,5),shape(0.1+0.2,5));
 assert.notDeepEqual(shape(0.3,5),shape(0.3,6));
});
test('数值完整性区分缺测、非数值和零值，不更改原始记录',()=>{
 const fields=profile([{a:0,b:1,c:'3'},{a:2,b:null,c:2}],[['a'],['b'],['c']],'');
 assert.deepEqual(fields.map(f=>[f.numeric,f.completeNumeric]),[[true,true],[true,false],[false,false]]);
});
test('对比组件的极值口径须由原话支持',()=>{
 const choice={type:'r',cue:'观测',widgets:[{component:'ChoraComparativeFormula',config:{dimension:'region',measure:'score',operation:'MAX'}}]};
 const fields=new Set(['region','score']);
 assert.doesNotThrow(()=>checkChoice(choice,fields,'各区域最强的记录'));
 assert.throws(()=>checkChoice(choice,fields,'各区域最弱的记录'));
});
import {comparisons} from './compose-facts.mjs';
test('极值的缺测与并列分开核算，仅报告用户点名的分组和选择的时间',()=>{
 const plan={sources:[{id:'s',name:'统计'}],nodes:[{source:'s',component:'ChoraComparativeFormula',config:{dimension:'g',measure:'v',operation:'MAX'}}]};
 const data={s:[{g:'甲区',v:0},{g:'甲区',v:null},{g:'甲区',v:0},{g:'乙区',v:3}]};
 const out=comparisons(plan,data,'甲区最大值',()=>[1,2]);
 assert.equal(out.length,1);
 assert.deepEqual([out[0].missing,out[0].value,out[0].ties],[1,0,2]);
 assert.equal(out[0].examples[0].time,undefined);
});
test('半径关联返回展示记录的最少和最多匹配数，不臆造零匹配',()=>{
 const plan={sources:[{id:'a',name:'服务点',display:{labels:{title:'名称'}}}],nodes:[]};
 const data={a:[{title:'甲',matchCount:3},{title:'乙',matchCount:1}]};
 const run=()=>comparisons(plan,data,'',()=>null,[{join:{op:'radius'}}]);
 assert.deepEqual(run().map(v=>[v.operation,v.value,v.zero,v.examples]),[['MIN',1,0,['乙']],['MAX',3,0,['甲']]]);
 data.a.push({title:'丙',matchCount:0});
 assert.equal(run()[0].zero,1);
 assert.deepEqual(comparisons(plan,data,'',()=>null),[]);
});
import {groupedStats} from './compose-facts.mjs';
test('排序截断不改变占比分母，缺测、并列和非可加度量单独处理',()=>{
 const data=Array.from({length:10},(_,g)=>({g,v:g}));
 const summary=groupedStats([...data,{g:null}],{dimension:'g'});
 assert.deepEqual([summary.leading.length,summary.leading[0].percent,summary.total,summary.maximumTies,summary.missing],[8,10,10,10,1]);
 const mean=groupedStats([...data,{g:9,v:1}],{operation:'AVG',dimension:'g',measure:'v'});
 assert.equal(mean.leading[0].group,8);
 assert.equal(mean.leading[0].percent,undefined);
 assert.equal(groupedStats(data,{dimension:'g',operation:'SUM',measure:'v'}).total,45);
 assert.equal(groupedStats([],{dimension:'g'}),undefined);
});
import {namedEndpoint} from './compose-facts.mjs';
test('名称只从已读取的唯一坐标匹配返回，并列及坐标重复不猜测',()=>{
 const p={sources:[{id:'x',type:'stop',x:'lon',y:'lat',display:{labels:{label:'名称'}}}]};
 const data={x:[{label:'门口',lon:1,lat:2}]};
 const r={matchCount:1,nearestX:1,nearestY:2};
 assert.equal(namedEndpoint(p,data,'stop',r),'门口');
 assert.equal(namedEndpoint(p,data,'stop',{...r,matchCount:2}),undefined);
 data.x.push({...data.x[0]});
 assert.equal(namedEndpoint(p,data,'stop',r),undefined);
});
import {businessStats} from './compose-facts.mjs';
test('对比时每组分别计算占比，避免混用总体分母',()=>{
 const plan={layers:[],sources:[{id:'s'}],nodes:[{source:'s',component:'ChoraComparativePie',config:{series:'a',dimension:'b'}}]};
 const rows=[{a:1,b:'x'},{a:1,b:'y'},{a:2,b:'y'}];
 const stats=businessStats(plan,{s:rows},[{}]);
 assert.deepEqual(stats.map(v=>[v.total,v.leading[0].percent]),[[2,50],[1,100]]);
});
import {requestedDays} from './business-days.mjs';
import {condition} from './map-choice.mjs';
test('仅使用提问明确的日期，东八区零点及不合法日期',()=>{
 const q='2024年2月29日与3月1日，2月30日';
 assert.deepEqual(requestedDays(q),['2024-02-29','2024-03-01']);
 assert.deepEqual(requestedDays('2024年和2025年，3月1日'),[]);
 const f=value=>condition({field:'time',op:'day',value},new Set(['time']),q);
 assert.throws(()=>f('2024-03-02'));
 assert(f('2024-03-01')({time:'2024-02-29T16:00:00Z'}));
 assert(!f('2024-03-01')({time:'2024-02-29T15:59:59Z'}));
});
