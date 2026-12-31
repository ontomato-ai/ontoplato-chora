import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldPlan,distribution} from './field-binding.mjs';
import {envelope,frameColumns} from '../../src/multi/column-frame.mjs';
import {emptyPlan} from '../../src/multi/model.mjs';
import {choiceDetail} from './conversation-card.mjs';
test('全量分布保留零、负数、上边界与缺失',()=>{
 const d=distribution([-4,0,4,null,undefined,NaN,0].map(v=>({v})),'v');
 assert.deepEqual([d.count,d.missing,d.mean,d.min,d.max,d.distinct],[4,3,0,-4,4,3]);
 assert.equal(d.bins.at(-1),1);
 assert.equal(d.bins.reduce((a,b)=>a+b),4);
 assert.deepEqual(distribution([{v:0},{v:0}],'v').bins,[2]);
 assert.deepEqual(distribution([{v:'甲'},{v:'乙'},{v:'甲'}],'v').top,[['甲',2],['乙',1]]);
 assert.equal(distribution([],'v').count,0);
});
function model(){
 const p=emptyPlan();
 p.sources=['plant','other'].map(id=>({id,type:id,kind:'ontology',key:'pk',x:'x',y:'y',display:{labels:{pk:'编号',v:'功率',cost:'成本',name:'名称',x:'经度',y:'纬度'}}}));
 p.layers=[{id:'points',source:'plant',type:'Point',map:'map'}];
 p.nodes=[{id:'chart',name:'成本',component:'ChoraBar',source:'plant',config:{dimension:'name',measure:'cost',operation:'AVG'}}];
 return p;
}
const field={source:'plant',key:'v',numeric:true,label:'功率'};
test('拖入地图保留原点位，二次拖入更新已有柱，图表保留聚合方式',()=>{
 const p=model(),a=fieldPlan(p,field,'map','points',new Set(),'bars').next;
 assert.equal(a.layers[1].measure,'v');assert.equal(p.layers.length,1);
 const b=fieldPlan(a,{...field,key:'cost'},'map','bars',new Set(),'new').next;
 assert.equal(b.layers.length,2);assert.equal(b.layers[1].measure,'cost');
 const next=fieldPlan(p,field,'chart').next;
 assert.deepEqual(next.nodes[0].config,{dimension:'name',measure:'v',operation:'AVG'});
 assert.deepEqual(next.links,p.links);
 assert.throws(()=>fieldPlan(p,{...field,source:'other'},'chart'),/来源不同/);
 assert.throws(()=>fieldPlan(p,field,'map','points',new Set(['points'])),/锁定/);
});
test('三维柱在宽窄画布、倾角、朝向和大数值下保留边距，正常高度不改',()=>{
 const box=envelope([{position:[116.38,39.98],value:33500},{position:[116.42,40.02],value:800}]);
 for(const width of [320,768,1440])for(const bearing of [0,50])for(const pitch of [0,45,60]){
   const view={width,height:440,zoom:14,longitude:116.4,latitude:40,bearing,pitch};
   const result=frameColumns(view,[{...box,height:25}]);
   assert.ok(result.scale>0&&result.scale<=1&&result.edge>=14);
   const metres=40075017*Math.cos(view.latitude*Math.PI/180)/(512*2**result.zoom);
   assert.ok(result.scale*box.maximum*25/metres>=Math.min(width/2,view.height/3)-1);
   assert.equal(frameColumns({...view,zoom:10},[{...box,height:0.001}]).scale,1);
 }
});
test('追问仅拆出明确给定的单位',()=>{
 assert.deepEqual(choiceDetail('运行功率，单位千瓦'),{detail:'运行功率',unit:'千瓦'});
 assert.deepEqual(choiceDetail('客流'),{detail:'客流',unit:''});
});
test('五种图表按类型保留原分组、统计和直方图分档，禁止把类别作为数值',()=>{
 for(const component of ['ChoraBar','ChoraPie','ChoraCategory','ChoraFormula','ChoraHistogram']){
   const p=model();
   const chart=p.nodes[0];
   chart.component=component;
   if(component==='ChoraHistogram')chart.config={measure:'cost',bins:6};
   if(component==='ChoraFormula')chart.config={operation:'COUNT'};
   const result=fieldPlan(p,field,'chart').next.nodes[0].config;
   assert.equal(result.measure,'v');
   const text={...field,key:'name',numeric:false,label:'名称'};
   if(component==='ChoraHistogram'||component==='ChoraFormula'){
     assert.throws(()=>fieldPlan(p,text,'chart'),/数值/);
     if(component==='ChoraHistogram')assert.deepEqual(result,{measure:'v',bins:6});
     else assert.equal(result.operation,'SUM');
   }else{
     assert.equal(result.dimension,'name');
     assert.equal(result.operation,'AVG');
     assert.equal(fieldPlan(p,text,'chart').next.nodes[0].config.measure,'cost');
   }
 }
});
test('同一来源多层必须先消歧，文本只改标签，不改变固定相机',()=>{
 const p=model();
 p.layers.push({...p.layers[0],id:'second'});
 p.maps[0].keepCamera=true;
 const text={...field,key:'name',numeric:false,label:'名称'};
 assert.throws(()=>fieldPlan(p,text,'map'),/选中/);
 const result=fieldPlan(p,text,'map','second').next;
 assert.equal(result.layers[1].label,'name');
 assert.deepEqual(result.layers[0],p.layers[0]);
 assert.deepEqual(result.maps,p.maps);
});
import {recommend,bind,clear} from './drag-preview.mjs';
test('根据值域推荐，负数不能使用会截断的符号，临时层取消不修改原图',()=>{
 assert.deepEqual(recommend(distribution([{v:-1},{v:3}],'v')),['Color']);
 const data=[{v:4},{v:16}];
 const plan=model(),before=structuredClone(plan);
 const ui={layer(){},select(){}};
 const s={p:plan,active:{value:'points'},adapters:{studio:ui},data:{value:{plant:data}},edit:{value:true},runtime:new Map(),filters:new Map(),errors:{},loading:{}};
 for(const style of recommend(distribution(data,'v'))){
   bind(s,{...field,style},'map',true);
   assert.equal(ui.trial.layers.at(-1).measure,'v');
   if(style==='Bubble')assert.equal(ui.trial.layers.at(-1).size,4.5);
   clear(ui);
   assert.equal(ui.trial,null);
   assert.deepEqual(plan,before);
 }
 bind(s,field,'chart',true);
 assert.equal(ui.trial.node.config.measure,'v');
 assert.deepEqual(plan,before);
 clear(ui);bind(s,field,'chart');
 assert.equal(plan.nodes[0].config.measure,'v');
});
import {linkedField,suggestions} from './drag-links.mjs';
test('指标组合明确显示标签、分组和双指标散点，原图不变',()=>{
 const p=model();
 const second={...field,key:'cost',label:'成本'};
 const pair={...field,extra:second};
 const chart=fieldPlan(p,pair,'chart').next.nodes[0];
 assert.equal(chart.component,'ChoraScatterPlot');
 assert.deepEqual(chart.config,{x:'v',y:'cost'});
 const next=fieldPlan(p,pair,'map','points',new Set(),'columns').next;
 assert.equal(next.layers.at(-1).label,'cost');
 assert.equal(p.layers.length,1);
 assert.equal(p.nodes[0].component,'ChoraBar');
 assert.throws(()=>fieldPlan(p,{...pair,style:'Heatmap'},'map'),/热力/);
 assert.throws(()=>fieldPlan(p,{...field,extra:field},'chart'),/另一个/);
});
test('跨本体仅复用唯一的已绑定指标，拒绝同名或汇总歧义',()=>{
 const p=model(),f={...field,source:'other'};
 assert.throws(()=>linkedField(p,f,'map'),/关联/);
 const root=p.sources[0];
 root.display.derived=[{kind:'path',source:'other',value:'v',as:'power'}];
 root.display.labels.power='设备功率';
 assert.equal(linkedField(p,f,'map').key,'power');
 root.display.derived.push({...root.display.derived[0],as:'power2'});
 assert.throws(()=>linkedField(p,f,'chart'),/关联/);
});
test('推荐路径沿本体逐层解析，平行边与等长歧义不默认选择',()=>{
 const g={sources:['a','b','c','d','e'].map(type=>({type,key:'id'})),metrics:{d:[{}],e:[{}]},relations:[]};
 const edge=(a,b)=>({parent:{type:a,field:'id'},child:{type:b,field:'parent'}});
 g.relations.push(edge('a','b'),edge('b','d'),edge('d','e'));
 assert.deepEqual(suggestions(g,'a').map(v=>v.length),[2,3]);
 g.relations.push(edge('a','c'),edge('c','d'));
 assert.deepEqual(suggestions(g,'a'),[]);
});
test('业务选项读取名称和说明中明确登记的单位',()=>{
 assert.deepEqual(choiceDetail('共有 8 条，单位为千瓦，按功率比较'),{detail:'共有 8 条，按功率比较',unit:'千瓦'});
 assert.equal(choiceDetail('设备流量','流量（吨/时）').unit,'吨/时');
 assert.equal(choiceDetail('单位未登记，不能比较').unit,'未登记');
});
test('多段选项保留登记口径的附注',()=>{
 assert.deepEqual(choiceDetail('来源 · 实测，单位 · 次（历史汇总）'),{detail:'来源 · 实测（历史汇总）',unit:'次'});
});
