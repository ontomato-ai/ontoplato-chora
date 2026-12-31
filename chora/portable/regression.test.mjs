import test from 'node:test';
import assert from 'node:assert/strict';
import {typedValue} from './sdk-fields.mjs';
import {candidate} from './proposal.mjs';

const version='00000000-1111-4222-8333-444444444444';
const name='望京商圈 · 800 米服务盲区复核';
const source='retail_demand';
const p={version:'chora-map-v1',title:name,filters:[],maps:[{id:'map',source}],
 sources:[{id:source,type:source,kind:'ontology',key:'id',x:'x',y:'y',display:{labels:{id:'编号',x:'经度',y:'纬度',demand_day:'需求'}}}],
 layers:[{id:'uncoveredGrids',type:'Point',source,map:'map',name:'未覆盖需求网格',color:'#d9480f'}],
 nodes:[{id:'count',source,component:'ChoraFormula',config:{operation:'COUNT'}},
  {id:'amount',source,component:'ChoraFormula',config:{operation:'SUM',measure:'demand_day'}}],
 relations:[],links:[],filterBindings:[]};
const state={p,data:{value:{[source]:[]}}};
const sample='只把「未覆盖需求网格」图层（uncoveredGrids）的颜色改为蓝色，保留当前手动修改的标题和两个指标，不改动其他内容';
const offer=(text,v=version)=>candidate(state,JSON.stringify({version,text}),v);
test('望京会话中“不要改动其他内容”约束改色范围，保留全部配置且不能夹带操作',()=>{
 const text='只把当前图层「未覆盖需求网格」的符号颜色改为红色，保留标题、两个指标和矩形圈选，不要改动其他内容';
 const before=structuredClone(p);
 const result=offer(text);
 assert(result.colorOnly);
 assert.deepEqual(result.next,{...before,layers:[{...before.layers[0],color:'#d83a35'}]});
 assert.deepEqual(p,before);
 for(const extra of ['并发布','，删除 count','，隐藏 uncoveredGrids'])assert.throws(()=>offer(text+extra),/一项/);
 assert.throws(()=>offer('不要把当前图层改为红色，不要改动其他内容'),/一项/);
});
test('当前图层改色只变目标颜色，保留两个指标和矩形圈选，缺项或歧义时拒绝',()=>{
 const text='只把当前图层改为红色，保留两个指标和矩形圈选';
 const controls=[{id:'tools',component:'ChoraMapControls',map:'map',tools:['box','clear']}];
 const layers=[...p.layers,{...p.layers[0],id:'other',name:'第二层'}];
 const plan={...p,layers,controls};
 const propose=(p,active)=>candidate({...state,p,active:{value:active}},JSON.stringify({version,text,run:'this'}),version);
 const result=propose(plan,'other');
 assert(result.colorOnly);assert.equal(result.run,'this');
 assert.deepEqual(result.next,{...plan,layers:[layers[0],{...layers[1],color:'#d83a35'}]});
 assert.throws(()=>propose(plan),/选中/);
 assert.throws(()=>propose({...plan,nodes:p.nodes.slice(0,1)},'other'),/数量/);
 assert.throws(()=>propose({...plan,controls:[{...controls[0],tools:['polygon']}]},'other'),/圈选/);
 assert.throws(()=>offer('把图层改成红色，保留标题并且发布'));
 assert.throws(()=>offer('我不想把 uncoveredGrids 改为红色'));
 assert(offer('把图层颜色改成红色，保持标题、两个指标和矩形圈选不变').colorOnly);
});
test('望京真实追问只改颜色，保留手改标题和两个指标，等待用户确认',()=>{
 const old=structuredClone(p);
 const {next,text}=offer(sample);
 assert.equal(text,sample);
 assert.equal(next.title,name);
 assert.deepEqual(next.nodes,p.nodes);
 assert.equal(next.layers[0].color,'#2169b4');
 assert.deepEqual(p,old);
});
test('拒绝过期、夹带第二项、否定、删除或越权操作',()=>{
 assert.throws(()=>offer(sample,'other'),/已变化/);
 for(const more of ['隐藏 uncoveredGrids','删除 count','将 uncoveredGrids 改为红色','发布地图','保留标题并删除指标'])
   assert.throws(()=>offer(sample+'，'+more),/一项/);
 assert.throws(()=>offer('不要将 uncoveredGrids 改为红色，保留标题'));
 assert.throws(()=>offer('删除 uncoveredGrids，保留标题'));
});
test('正式页按字段类型读取 SDK 展示文本，保留编号，拒绝脏值和不安全整数',()=>{
 assert.equal(typedValue('001','varchar'),'001');
 assert.equal(typedValue('0','int'),0);
 assert.equal(typedValue('44','int'),44);
 assert.equal(typedValue('1.2e-5','double'),0.000012);
 assert.equal(typedValue('','double'),null);
 for(const bad of [' ','0x22','1.1',true,'9007199254740993','n/a','8,888','1e309'])assert.throws(()=>typedValue(bad,'int'));
});
