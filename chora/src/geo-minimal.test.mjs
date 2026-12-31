import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {minimalRequest,sourceAdvice} from '../geo-agent/minimal.mjs';
import {choiceMenu,compactDetails,expandChoices} from '../geo-agent/choices.mjs';
import {requiresDraft} from '../geo-agent/request-coverage.mjs';
import {validateScope} from '../geo-agent/scope.mjs';
import {load} from '../geo-agent/sources.mjs';
import {compose,evaluate} from '../geo-agent/compose.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)));
const b=read('../domain-profiles/campus/profile.json');
const [site,visit,order,defect]=b.sources.map(s=>s.type);
const all=[site,visit,order,defect];
const cases=read('../evaluation/spatial-p0-v1.json');
const request={title:'总览',sources:all.toReversed(),app:{}};
const inputs={
 [site]:[{id:'P1',longitude:113,latitude:32,alarm_state:'ALARM'},{id:'P2',longitude:114,latitude:31,alarm_state:'NORMAL'}],
 [visit]:[{id:'V',pump_id:'P1',order_id:'W1',created_at:'2026-01-02T02:03:00Z'}],
 [order]:['W1','W2'].map(id=>({id,pump_id:'P1',created_at:'2026-01-02T03:00:00Z'})),
 [defect]:[{id:'D',pump_id:'P1',part_id:'base',created_at:'2026-01-02T02:04:00Z'}]
};
async function build(question,spec=request){
 const {input,layout}=minimalRequest(question,spec,b);
 const reads=[],schemas=[];
 const api=async(path,{body})=>{
  if(path.endsWith('schema')){
   schemas.push(...body.classNames);
   return {classes:body.classNames.map(className=>({className,attrs:[{name:'id',primaryKey:true}]}))};
  }
  reads.push(body.classname);
  const data=inputs[body.classname];
  return {data,cur_page:1,total_page:1,total_count:data.length,readable_fields:Object.keys(data[0])};
 };
 const loaded=await load(api,input.sources,b,[]);
 const plan=compose(input,loaded,b,layout);
 return {reads,schemas,plan,data:loaded.data,components:plan.nodes.map(n=>n.component)};
}
test('设备总览在元数据和实例读取前裁剪额外来源，保留点选、状态和设备表',async()=>{
 const original=structuredClone(request);
 for(const q of ['只要设备总览','维修班只看设备分布和状态，不用巡检、工单或缺陷','只看泵的位置和详情，不要其它业务记录']){
  const r=await build(q);
  assert.deepEqual(r.reads,[site]);
  assert.deepEqual(r.schemas,[site]);
  assert.deepEqual(r.components,['ChoraFormula','ChoraPie','ChoraTable']);
  assert.equal(r.plan.layers[0].summary,undefined);
  assert.equal(r.plan.nodes.at(-1).config.targetLayer,r.plan.layers[0].id);
  assert.deepEqual(r.plan.relations,[]);
 }
 assert.deepEqual(request,original);
});
test('每个原始问句在候选来源漏选、多选、乱序时保持一致，按需生成趋势、排行和时间筛选',async()=>{
 const expected=[[site],[site,order],[site,defect],[site,visit],[site,order],[site,visit,order]];
 for(const [i,{question}] of cases.entries()){
  const first=await build(question);
  assert.deepEqual(first.reads,expected[i]);
  const second=await build(question,{...request,sources:[site]});
  assert.deepEqual(first.plan,second.plan);
  assert.equal(first.components.filter(k=>k==='ChoraCategory').length,i===5?2:0);
  assert.equal(first.components.filter(k=>k==='ChoraTimeSeries').length,[1,2,3].includes(i)?1:0);
  assert.equal(first.components.filter(k=>k==='ChoraDateRangeControl').length,i===0?0:1);
  if(i===2)assert(first.components.includes('ChoraCategoryControl'));
  if(i===0)assert.equal(first.plan.layers[1].equals,'ALARM');
 }
});
test('工单独立全量和巡检关联口径不混用，显式排除和无巡检记录的设备分开识别',async()=>{
 const count=async q=>{
  const {plan,data}=await build(q);
  const id=plan.nodes.find(n=>n.source===order&&n.component==='ChoraTable').id;
  return evaluate(plan,data,[{source:site,owner:'layer0',kind:'pick',values:['P1']}]).widgets.find(w=>w.id===id).count;
 };
 assert.equal(await count('泵的巡检和关联工单'),1);
 assert.equal(await count(cases[5].question),2);
 assert.deepEqual((await build('查看没有巡检记录的设备')).reads,[site,visit]);
 assert.deepEqual((await build('查看设备，不需要巡检和维修')).reads,[site]);
 assert.deepEqual((await build('展示设备维修和缺陷，不看巡检')).reads,[site,order,defect]);
});
test('其他领域按登记关系保留必需中间类，不为中间类添加图表，未知场景和自定义声明保留',()=>{
 const fields={focus:{anchor:'shop',terms:{shop:['门店'],visit:['签到'],receipt:['小票']}},
  sources:[{type:'shop'},{type:'visit'},{type:'receipt'}],relations:[{parent:{type:'shop'},child:{type:'visit'}},{parent:{type:'receipt'},child:{type:'visit'}}]};
 assert.deepEqual(sourceAdvice('看每个门店的小票',fields).sources,['shop','visit','receipt']);
 assert.deepEqual(sourceAdvice('看每个门店的小票',fields).bridges,['visit']);
 assert.equal(sourceAdvice('建立站点路线',fields),null);
 assert.deepEqual(minimalRequest('',request,b).input,request);
 assert.deepEqual(minimalRequest('给我做应用',request,b).input,request);
 const explicit={...request,sources:['other',site]};
 assert.deepEqual(minimalRequest('设备位置',explicit,b).input,explicit);
 assert.deepEqual(minimalRequest('设备状态',request,{...b,focus:undefined}).input,request);
});

test('显式组件和纯地图请求不受宽泛词表影响',()=>{
 for(const nodes of [[],[{id:'one',component:'ChoraTable',source:site,config:{}}]]){
  const explicit={...request,sources:[site],nodes};
  assert.deepEqual(minimalRequest('设备和巡检维修工作量对比',explicit,b).input,explicit);
 }
});

test('精简选型走完整组件校验，六个场景在取数时只访问必要类，倒序选择不改变声明',async()=>{
 const expected=[[site],[site,order],[site,defect],[site,visit],[site,order],[site,visit,order]];
 for(const [i,{question}] of cases.entries()){
  const menu=choiceMenu(question,b,()=>true);
  const spec=expandChoices(question,{title:'核对',pick:menu.pick},b);
  const reverse=expandChoices(question,{title:'核对',pick:menu.pick.toReversed()},b);
  assert.deepEqual(reverse,spec);
  const r=await build(question,spec);
  assert.deepEqual(r.reads,expected[i]);
  assert.deepEqual(r.schemas,expected[i]);
  assert.deepEqual(r.components,menu.items.map(n=>n.component));
  assert.deepEqual(r.plan.sources.map(s=>s.type),menu.sources);
  const scope=validateScope(question,r.plan,{data:r.data},b,{create:true});
  assert.equal(scope.tables.length,expected[i].length);
  assert.equal(scope.dates.length,i===0?0:1);
  const picked=evaluate(r.plan,r.data,[{source:site,owner:r.plan.layers[0].id,kind:'pick',values:['P2']}]);
  for(const n of r.plan.nodes.filter(n=>n.component==='ChoraTable'))
   assert.equal(picked.widgets.find(w=>w.id===n.id).count,n.source===site?1:0);
 }
});

test('不信任模型传入的旧选择和重复面板，也不改动明确指定的组件',()=>{
 const q='园区设备总览';
 const wrap=pick=>expandChoices(q,{title:'测试',pick},b);
 assert.deepEqual(wrap(['rows0']).nodes.map(n=>n.component),['ChoraTable']);
 assert.throws(()=>wrap(['rows0','rows0']),/一次/);
 assert.throws(()=>wrap(['rows1']),/本轮/);
 assert.throws(()=>expandChoices(q,{title:'测试',nodes:[],pick:['rows0']},b),/精简/);
 assert.equal(choiceMenu(q,b,t=>t!==site),undefined);
 assert.equal(choiceMenu('查每台设备的实付金额',b,()=>true),undefined);
 const spec={...request,nodes:[]};
 assert.deepEqual(expandChoices(q,spec,b),spec);
});

test('精简展示排除已登记技术列，保留主键、原始数据及明确指定的完整字段',async()=>{
 const q='设备总览';
 const {plan}=await build(q);
 const table=plan.nodes.at(-1);
 const cols=JSON.parse(table.config.displayColumns);
 cols.push({field:'model_manifest',title:'设备模型校验清单'});
 table.config.displayColumns=JSON.stringify(cols);
 plan.layers[0].infoFields=table.config.displayColumns;
 const condensed=compactDetails(plan,b);
 for(const json of [condensed.nodes.at(-1).config.displayColumns,condensed.layers[0].infoFields]){
  assert(!json.includes('model_manifest'));
  assert(JSON.parse(json).some(c=>c.field==='id'));
 }
 assert(table.config.displayColumns.includes('model_manifest'));
 assert.equal(choiceMenu('设备总览，列出所有字段',b,()=>true),undefined);
});

test('自然问句按业务范围给出候选，按设备分别统计时不丢独立记录',async()=>{
 for(const {id,question} of read('../evaluation/minimal-p0-v53.json')){
  const i=(id-1)%4;
  const menu=choiceMenu(question,b,()=>true);
  assert.deepEqual(menu.sources,[[site],[site,order],[site,defect],[site,visit,order]][i]);
  const spec=expandChoices(question,{title:'范围检查',pick:menu.pick},b);
  const {plan,data}=await build(question,spec);
  validateScope(question,plan,{data},b,{create:true});
  if(i===0)assert.equal(plan.layers[1]?.equals,'ALARM');
  if(i===1)assert(plan.nodes.some(n=>n.source===order&&n.component==='ChoraDateRangeControl'));
  if(i===2)assert(plan.nodes.some(n=>n.source===defect&&n.component==='ChoraCategoryControl'&&n.config.dimension==='part_id'));
  if(i===3){
   assert.equal(plan.nodes.filter(n=>n.component==='ChoraCategory').length,2);
   assert(!plan.nodes.find(n=>n.component==='ChoraTable'&&n.source===order).config.related);
  }
 }
});
test('并列工作量与关联限定互斥，重命名业务类型后仍适用',async()=>{
 const other={...b,focus:{...b.focus,terms:{[site]:['门店'],[visit]:['签到'],[order]:['小票']}}};
 const select=q=>choiceMenu(q,other,()=>true).allRecords;
 assert.deepEqual(select('分别比较每家门店的签到和小票数量'),[order]);
 assert.deepEqual(select('比较签到和关联的小票数量'),[]);
 assert.deepEqual(select('按签到查对应的小票'),[]);
 assert.deepEqual(select('分别统计签到和小票的工作量，包含无关联的小票'),[order]);
 assert.deepEqual(select('签到和全部小票，未关联的也要算'),[order]);
 assert.deepEqual(select('只看签到关联的小票，不需要未关联的'),[]);
 assert.deepEqual(select('按门店做签到和小票工作量统计'),[order]);
 const related=await build('设备巡检及关联工单的工作量');
 assert.throws(()=>validateScope('核对设备巡检及维修工作量',related.plan,{data:related.data},b,{create:true}),/独立直连/);
});

test('明确创建应用须交付草稿，但预览、咨询、否定和普通查询不能推导写入',()=>{
 for(const q of ['新建一份门店分析应用。','请帮我做个统计应用，按周比较'])assert(requiresDraft(q));
 for(const q of ['做个地图','做个分析应用，先预览','不想做应用','怎么创建应用？','给我做个报表应用，不保存','查看应用'])assert(!requiresDraft(q));
});
test('已要求的筛选不可从精简选择中静默丢失',()=>{
 for(const q of ['按日期找工单','按部位查询缺陷']){
  const {items}=choiceMenu(q,b,()=>true);
  const pick=items.filter(n=>!n.component.endsWith('Control')).map(n=>n.id);
  assert.throws(()=>expandChoices(q,{title:'筛选',pick},b),/缺少本轮要求的筛选/);
 }
});

test('单地图圈选、日期、趋势和排行能直接创建，主表及关联明细保留对象下钻',async()=>{
 const q='在地图上框选设备，按巡检日期筛选，看每日巡检趋势和设备排行，联动巡检明细及关联工单，另存为我的私有草稿，不发布。';
 const menu=choiceMenu(q,b,()=>true);
 assert(requiresDraft(q));
 assert(!requiresDraft(q+'不要保存。'));
 assert.deepEqual(menu.sources,[site,visit,order]);
 assert(menu.interactions.includes('矩形圈选'));
 const spec=expandChoices(q,{title:'巡检复盘',pick:menu.pick},b);
 const {plan,data,components}=await build(q,spec);
 const scope=validateScope(q,plan,{data},b,{create:true});
 assert(components.includes('ChoraBar'));
 assert(plan.controls.some(c=>c.component==='ChoraMapControls'&&(!c.tools||c.tools.includes('box'))));
 assert.equal(plan.nodes.find(n=>n.component==='ChoraTimeSeries').config.stepSize,'day');
 const table=plan.nodes.find(n=>n.source===order&&n.component==='ChoraTable');
 assert.equal(table.config.related.source,visit);
 assert.equal(scope.tables.find(t=>t.id===table.id).count,1);
 assert(JSON.parse(table.config.displayColumns).some(c=>c.type==='object'&&c.objectType===order&&c.field==='id'));
 assert(scope.dates[0].tables.includes(table.id));
 for(const text of ['双图比较设备，圈选地图','框选泵，看热力图','框选设备，显示网格','只要地图，框选设备'])
   assert.equal(choiceMenu(text,b,()=>true),undefined);
});
