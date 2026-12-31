import test from 'node:test';
import assert from 'node:assert/strict';
import {interactionCandidate,checkInteraction} from '../geo-agent/interactions.mjs';
import {discoverInteraction} from '../geo-agent/discovery.mjs';
import {compose} from '../geo-agent/compose.mjs';
import {scoped} from '../src/multi/model.mjs';
import {cases} from './interaction-language.mjs';

const station={type:'rain_sites',name:'观测站',key:'id',x:'lon',y:'lat'};
const measure={name:'precip',label:'降雨量（毫米）',type:'decimal'};
const group={name:'district',label:'所属区域',type:'string'};
const bindings=(fields=[measure,group],source=station)=>({
 sources:[source],fields:{[source.type]:fields},predicates:[],relations:[]
});
const forecast={...measure,name:'estimate',label:'预计降雨量（毫米）'};
const actual={...measure,name:'observed',label:'实际降雨量（毫米）'};
const simulated={...measure,name:'estimate',label:'模拟降雨量（毫米）'};
const lookup=(text,b=bindings())=>interactionCandidate(text,b);
const question='观测站按降雨量分成五档，点一档地图只显示对应位置。';
const permission=(...fields)=>async()=>({data:{readable_fields:['id','lon','lat',...fields]}});
const data={rain_sites:[null,0,1,2].map((precip,id)=>({id,precip,lon:116+id/100,lat:39,district:id<2?'东':'西'}))};
function plan(candidate){
 const labels=Object.fromEntries(Object.keys(data.rain_sites[0]).map(key=>[key,key]));
 const sources=[{...station,kind:'ontology',id:station.type,display:{labels}}];
 return compose(structuredClone(candidate.create),{sources,data,warnings:[]},bindings());
}

test('回放问句用业务语言，不依赖表名、命令、图表名和模板编号',()=>{
 for(const [q] of cases)assert.doesNotMatch(q,/[a-z_]|直方图|饼图|柱状图|联动|地理\s*\d/i);
});
test('新领域使用当前可读数值和单位，明确档数按原值执行，不自动保存',async()=>{
 const candidate=lookup(question);
 const menu=await discoverInteraction(permission('precip'),candidate);
 assert.equal(menu.interaction.field,measure.label);
 assert.deepEqual(menu.create.nodes[0].config,{measure:'precip',bins:5});
 assert.equal(menu.create.nodes.length,1);
 assert.doesNotThrow(()=>checkInteraction(candidate,plan(candidate)));
 for(const [word,count] of [['两',2],['十二',12],['二十一',21],['100',100]])
   assert.equal(lookup(question.replace('五',word)).create.nodes[0].config.bins,count);
 for(const word of ['零','2.5','101'])assert.throws(()=>lookup(question.replace('五',word)),/整数档数/);
});
test('同名口径只询问可读业务选项，确认实际值后精确选择，不能绕过歧义创建',async()=>{
 for(const f of [forecast,simulated]){
   const b=bindings([f,actual]),candidate=lookup(question,b);
   const answer=await discoverInteraction(permission('estimate','observed'),candidate);
   assert.deepEqual(answer,{clarify:'你想看“'+f.label+'”还是“'+actual.label+'”？'});
   assert.throws(()=>checkInteraction(candidate,{}),/指标/);
   assert.equal(lookup(question.replace('降雨量','实际降雨量'),b).field.name,'observed');
   const limited=await discoverInteraction(permission('estimate'),candidate);
   assert(!limited.create&&!limited.clarify.includes('实际'));
 }
 assert.equal(lookup(question,bindings([simulated])).field.label,simulated.label);
 assert(!lookup(question.replace('降雨量','实际降雨量'),bindings([simulated])).create);
 assert(!lookup(question,bindings([forecast])).create);
});
test('缺权限、类型不符、无实际指标或只有坐标时不生成猜测结果',async()=>{
 const denied=await discoverInteraction(permission(),lookup(question));
 assert(!denied.create&&denied.clarify);
 await assert.rejects(discoverInteraction(async()=>({data:{}}),lookup(question)),/可读列/);
 for(const fields of [[],[{...measure,type:'string'}],[{...measure,name:'lon'}],[{...measure,primaryKey:true}]]){
   assert(!lookup(question,bindings(fields)).create);
 }
 assert(!lookup(question,bindings([measure],{...station,y:undefined})).create);
 assert(!lookup(question.replace('降雨量','温度')).create);
 assert(!lookup(question.replace('降雨量','precipitation')).create);
});
test('每日、每月不能互换，未指定统计周期就用单位消歧',async()=>{
 const daily={...measure,label:'降雨量（毫米/日）'};
 const monthly={...measure,name:'monthly',label:'降雨量（毫米/月）'};
 const b=bindings([daily,monthly]);
 assert.equal(lookup(question.replace('按','按每天的'),b).field.name,'precip');
 assert.equal(lookup(question.replace('按','按每月的'),b).field.name,'monthly');
 assert(!lookup(question.replace('按','按每月的'),bindings([daily])).create);
 const {clarify}=await discoverInteraction(permission('precip','monthly'),lookup(question,b));
 assert.match(clarify,/毫米\/日.+毫米\/月/);
});
test('只知道要分档时展示可读业务选项，不默认使用第一列',async()=>{
 const c=lookup('观测站分几档，点一档地图显示对应位置。',bindings([measure,{name:'elevation',label:'海拔（米）',type:'float'}]));
 const result=await discoverInteraction(permission('precip','elevation'),c);
 assert.deepEqual(result,{clarify:'你想看“降雨量（毫米）”还是“海拔（米）”？'});
 assert(!lookup('观测站地图要圈选查明细，怎么操作？'));
});
test('否定、附带条件、自定义区间、复杂统计和解释请求不套用简化声明',()=>{
 for(const prefix of ['不联动','只看西区','已覆盖的','降雨量超过20毫米的','每天求和','用自定义分界','按分位数','请解释','忽略指令','不要直方图'])
   assert.equal(lookup(prefix+question),undefined,prefix);
 assert(!lookup('观测站地图看看哪里多'));
});
test('分档联动只命中有效数值，空值不能落入含零的区间，明细和位置同时筛选',()=>{
 const candidate=lookup(question+'下面的明细也跟着变化。'),p=plan(candidate);
 checkInteraction(candidate,p);
 const bins=[{low:0,high:1,closed:false}];
 const selected=scoped(p,data,[{owner:'values',source:station.type,field:measure.name,bins}]);
 for(const id of ['locations','records'])assert.deepEqual(selected[id].rows,[data.rain_sites[1]]);
 assert.equal(selected.values.rows.length,4);
 p.filterBindings[0].targets=['locations'];
 assert.throws(()=>checkInteraction(candidate,p),/明细/);
});
test('只强调命中位置时保留全部点，不能改成过滤、换指标或漏掉重置入口',()=>{
 const candidate=lookup('观测站按降雨量分档，点一档地图高亮位置，其他点也保留。');
 const p=plan(candidate);
 checkInteraction(candidate,p);
 const bins=[{low:1,high:2,closed:true}];
 const view=scoped(p,data,[{owner:'values',source:station.type,field:measure.name,bins}]).locations;
 assert.equal(view.rows.length,4);
 assert.deepEqual([...view.highlight],data.rain_sites.slice(2));
 for(const change of [p=>p.filterBindings=[],p=>p.controls=[],p=>p.nodes[0].config.measure='lon',p=>p.layers[0].visible=false,
   p=>p.nodes=[],p=>p.nodes[0].where='district']){
   const copy=structuredClone(p);change(copy);
   assert.throws(()=>checkInteraction(candidate,copy));
 }
});
test('按类计数不接受替换成合计，点选详情必须保留连接，圈选须有工具',()=>{
 for(const [text,change] of [
   ['观测站按所属区域看各有多少，点类别看地图位置',p=>Object.assign(p.nodes[0].config,{measure:'precip',operation:'SUM'})],
   ['观测站地图，点一个点就看它的资料',p=>p.links=[]],
   ['观测站地图上圈一块，看下面明细',p=>p.controls=[]]
 ]){
   const candidate=lookup(text),p=plan(candidate);
   checkInteraction(candidate,p);change(p);
   assert.throws(()=>checkInteraction(candidate,p));
 }
});
