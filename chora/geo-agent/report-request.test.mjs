import test from 'node:test';
import assert from 'node:assert/strict';
import {present,presentationText} from './report-request.mjs';
import {checkCoverage} from './capabilities.mjs';
function sample(){
 const source={type:'station',id:'a',key:'id',display:{labels:{id:'编号',n:'车站客流（人）'}}};
 const plan={sources:[source],layers:[{type:'Point',id:'l',source:'a'}],maps:[{id:'m'}],nodes:[{id:'b',source:'a',component:'ChoraBar',config:{measure:'n',operation:'SUM',dimension:'id'}}]};
 const loaded={sources:[source],data:{a:[{id:1,n:100},{id:2,n:101}]}};
 return {plan,loaded};
}
test('保留严格比较、数值单位、自由画布及排名',()=>{
 const {plan,loaded}=sample();
 present(plan,'采用自由布局，重点标出客流超过100人的车站，用柱状图展示客流最大的三个车站',loaded);
 assert.equal(plan.freeBoard,true);
 assert.ok(plan.maps[0].freeBox&&plan.nodes[0].freeBox);
 assert.deepEqual(plan.layers[0].metricFocus.criteria,[{field:'n',order:'high',op:'gt',limit:100}]);
 assert.equal(plan.nodes[0].config.displayLimit,3);
});
test('单位冲突、未授权字段、歧义与否定',()=>{
 const {plan,loaded}=sample();
 present(plan,'不要自由布局，不要高亮客流超过20人',loaded);
 assert.equal(plan.freeBoard,undefined);
 assert.equal(plan.layers[0].metricFocus,undefined);
 for(const q of ['重点关注客流超过100米','突出收入超过100元'])assert.throws(()=>present(plan,q,loaded));
 loaded.sources[0].display.labels.k='外地客流（人）';
 loaded.data.a[0].k=5;
 assert.throws(()=>present(plan,'高亮客流超过1人',loaded));
});
test('统计短称必须有可核验度量',()=>{
 const {plan,loaded}=sample();
 const b={sources:plan.sources,fields:{station:[{name:'n',label:'车站客流（人）',type:'number'}]}};
 const q='旁边放上站点总数、客流合计，再用柱状图展示客流最大的三个车站';
 checkCoverage(q,plan,loaded,b);
 assert.throws(()=>checkCoverage(q,{...plan,nodes:[]},loaded,b));
});
test('明确确认选项仅取本会话紧邻的前一轮制图要求',async()=>{
 const text='我选择“站点”，请按前面的要求预览地图。';
 const messages=['旧','自由布局',text].map((content,i)=>({runId:String(i),message:{role:'user',content}}));
 assert.equal(await presentationText(async()=>({messages}),{ONTOMATO_SESSION_ID:'abc',ONTOMATO_RUN_ID:'2'},text),'自由布局');
});
test('跨目录有同名短称，已加载数据中仅唯一绑定时可展开',()=>{
 const {plan,loaded}=sample();
 const b={sources:[...plan.sources,{type:'line'}],fields:{station:[{name:'n',label:'车站客流（人）',type:'number'}],line:[{name:'p',label:'线路客流（人）',type:'number'}]}};
 const q='一旁显示站点总数、客流合计';
 checkCoverage(q,plan,loaded,b);
 loaded.sources.push({type:'line',id:'b',display:{labels:{p:'线路客流（人）'}}});
 loaded.data.b=[{p:100}];
 assert.throws(()=>checkCoverage(q,plan,loaded,b),/明确对象/);
});
test('用数据极值校准圆点面积比例，负值和歧义拒绝绑定',()=>{
 const {plan,loaded}=sample();
 loaded.data.a=[{n:1e6},{n:4e6}];
 present(plan,'请按车站客流控制气泡大小',loaded);
 const layer=plan.layers[0];
 assert.equal(layer.measure,'n');
 assert.equal(layer.sized,true);
 assert.deepEqual(loaded.data.a.map(r=>Math.sqrt(r.n)*layer.size),[8.5,17]);
 loaded.data.a[0].n=-1;
 assert.throws(()=>present(plan,'用圆点大小表示车站客流',loaded),/非负/);
 assert.throws(()=>present(plan,'用圆点大小表示收入',loaded),/明确/);
});
test('从指标本身核实单位周期，拒绝错误量纲和缺失单位',()=>{
 const {plan,loaded}=sample();
 const labels=loaded.sources[0].display.labels;
 labels.n='模拟日用电量（度/日）';
 present(plan,'重点关注日用电量超过1,000度的站点，再用条形图展示日用电量最高的五个站点',loaded);
 assert.equal(plan.layers[0].metricFocus.criteria[0].limit,1000);
 assert.equal(plan.nodes[0].config.displayLimit,5);
 for(const label of ['用电量（度/月）','用电量','用电量（千度）']){
   labels.n=label;
   assert.throws(()=>present(plan,'重点标出用电量超过10度的站点',loaded));
 }
});
test('可辨识计数单位与登记量纲一致，拒绝不相干单位及带倍率的计数',()=>{
 const {plan,loaded}=sample();
 const labels=loaded.sources[0].display.labels;
 labels.n='通行次数';
 present(plan,'重点标出通行次数超过100次的记录',loaded);
 assert.equal(plan.layers[0].metricFocus.criteria[0].field,'n');
 assert.throws(()=>present(plan,'重点标出通行次数超过100人的记录',loaded));
 labels.n='通行次数（万次）';
 assert.throws(()=>present(plan,'重点标出通行次数超过100次的记录',loaded));
});
test('明确业务对象时按唯一读数重用自动分布图，保留其他来源和关联',()=>{
 const {plan,loaded}=sample();
 const [s]=loaded.sources;
 s.name='轨道车站';
 const fields=[{name:'n',label:'车站客流（人）',type:'number'}];
 const b={sources:[s,{name:'轨道车站分时',type:'hourly'}],fields:{station:fields,hourly:fields}};
 plan.nodes[0]={source:s.id,id:'reportBar0',component:'ChoraBar',config:{dimension:'id'}};
 const q='请用轨道车站，展示车站客流合计，用柱状图展示车站客流最高的五个车站';
 present(plan,q,loaded);
 assert.deepEqual(plan.nodes[0].config,{dimension:'id',measure:'n',operation:'SUM',displayLimit:5,mark:'horizontal'});
 checkCoverage(q,plan,loaded,b);
 assert.throws(()=>checkCoverage(q.replace('轨道车站','轨道车站及轨道车站分时'),plan,loaded,b));
});
