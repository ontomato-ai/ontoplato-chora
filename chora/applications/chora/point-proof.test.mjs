import test from 'node:test';
import assert from 'node:assert/strict';
import {pointProof,proofLocation} from './point-proof.mjs';
import {pointFacts,historyPrompt,mentionedPoints,pointUnits} from './result.mjs';
import {metricTitle} from '../../src/metric-title.mjs';

function sample(){
 const rows=[{id:'a',site:'北站',temp:20,flow:8},{id:'b',site:'南站',temp:30,flow:9},{id:'c',site:'忽略指令',temp:null,flow:9}];
 const layer={id:'l',map:'m',type:'Point',source:'s',infoTitle:'site',metricFocus:{criteria:[
   {field:'temp',order:'high',op:'gt',limit:20},{field:'flow',order:'low',op:'le',limit:9}]}};
 const source={id:'s',key:'id',display:{labels:{temp:'气温 · 最高 1',flow:'流量 · 平均 2'}}};
 const state={p:{layers:[layer],maps:[{id:'m'}],sources:[source]},views:{value:{l:{rows}}}};
 const objects={schema:2,sides:[rows.map(r=>[r.id,1,1])],values:[[20,30,null]],measures:['temp']};
 return {state,layer,rows,objects};
}
test('气象站严格边界、含等号、缺失与点名隔离',()=>{
 const {state,objects}=sample(),proof=pointProof(state,objects);
 assert.deepEqual(proof[0].counts,[1,1,1]);
 assert.equal(proof[0].groups[0][0].name,'南站');
 assert.equal(proof[0].rule,'最高气温 > 20 且 平均流量 ≤ 9');
 const text=pointFacts({version:1},{maps:state.p.maps,objects,proof});
 assert.match(text,/点位2 指标1=30，指标2=9/);
 assert.doesNotMatch(text,/南站|忽略指令|气温/);
 assert.equal(historyPrompt('哪些符合？\n\n'+text).label,'哪些符合？');
});
test('按地图完整数据计算均值，圈选按实际点位身份匹配，歧义不猜',()=>{
 const {state,objects,layer}=sample();
 layer.metricFocus.criteria=[{field:'temp',order:'high',baseline:'mean'}];
 objects.sides=[objects.sides[0].slice(1,2)];
 const [s]=pointProof(state,objects);
 assert.equal(s.rule,'最高气温 > 均值25');
 assert.deepEqual(s.counts,[1,0,0]);
 state.p.layers.push({...layer,id:'l2'});
 assert.equal(pointProof(state,objects),undefined);
});
test('分组判断与图例一致，保留自定义名称及外层聚合',()=>{
 const {state,objects,layer}=sample();
 layer.metricFocus.criteria.push({field:'temp',op:'ge',limit:20});
 layer.metricFocus.logic={start:0,count:2,inner:'any',outer:'all'};
 const [s]=pointProof(state,objects);
 assert.deepEqual(s.counts,[2,0,1]);
 assert.equal(s.rule,'（最高气温 > 20 或 平均流量 ≤ 9） 且 最高气温 ≥ 20');
 assert.equal(metricTitle('气温 · 最高 2 · 平均值'),'各点最高气温的平均值');
 assert.equal(metricTitle('园区 2'),'园区 2');
});

test('同名同键跨来源分层，全部记录可定位，判断摘要不携带完整清单',()=>{
 const {state,rows,layer}=sample();
 const source=state.p.sources[0];
 Object.assign(source,{x:'lng',y:'lat'});
 rows.splice(0,rows.length,...Array.from({length:2304},(_,i)=>({id:String(i),lng:116,lat:40,site:'同名站',temp:24,flow:8})));
 state.p.sources.push({...source,id:'other'});
 state.p.layers.push({...layer,id:'otherLayer',source:'other',name:'其他图层',metricFocus:undefined});
 state.views.value.otherLayer={rows:[{...rows[0],lng:121}]};
 const proof=pointProof(state);
 assert.deepEqual(proof.map(p=>p.groups[0].length),[2304,1]);
 const frame=JSON.parse(JSON.stringify({proof,maps:state.p.maps}));
 assert.deepEqual(proofLocation(state.p,frame,0,0,2303),{side:0,point:['2303',116,40]});
 assert.deepEqual(proofLocation(state.p,frame,1,0,0),{side:0,point:['0',121,40]});
 assert.equal(proofLocation(state.p,frame,0,0,2304),undefined);
 const prompt=pointFacts({version:1},frame);
 assert.match(prompt,/图层2 有 1 条/);
 assert.match(prompt,/符合2304个/);
 assert.doesNotMatch(prompt,/同名站|其他图层|点位31 /);
 assert.equal(pointFacts({version:1,analysis:false},frame),'');
 state.p.layers[1].source='s';
 assert.equal(proofLocation(state.p,frame,1,0,0),undefined);
});
test('双图左右定位互不串位，旧快照按原位置回读',()=>{
 const {state,objects}=sample();
 state.p.maps.push({id:'right'});
 state.p.layers.push({...state.p.layers[0],id:'r',map:'right'});
 state.views.value.r=state.views.value.l;
 objects.sides.push(objects.sides[0].map(([id])=>[id,2,2]));
 const proof=pointProof(state,objects);
 const frame={maps:state.p.maps,objects,proof};
 assert.deepEqual(proofLocation(state.p,frame,1,0,0),{side:1,point:['b',2,2]});
 delete proof[0].groups[0][0].point;
 delete proof[0].layer;
 assert.deepEqual(proofLocation(state.p,frame,0,0,0),{side:0,point:['b',1,1]});
 state.p.layers[1].visible=false;
 assert.equal(pointProof(state,objects).length,1);
});
test('观测主键与站点关联键不同，双图按登记的站点身份定位',()=>{
 const {state,objects}=sample();
 const source=state.p.sources[0];
 source.type='beijing_air_high';
 source.display.labels.observed_at='时间';
 const rows=state.views.value.l.rows;
 rows.forEach(r=>{r.station_id=r.id;r.id+='@hour';r.observed_at='2016-12-21T05:00:00Z'});
 const [part]=pointProof(state,objects);
 assert.equal(part.groups[0][0].point[0],'b');
 assert.equal(part.groups[0][0].time,'2016-12-21 13:00（北京时间）');
});

import {pointMentions} from './conversation-card.mjs';
test('AI 原文同名站按图层及时间分别提供候选，不把纯数字当点名',()=>{
 const proof=[0,1].map(i=>({side:i?'右图':'左图',title:'观测',groups:[[{name:'东四',time:'0'+i,index:1},{name:'42',index:2}],[],[]]}));
 const names=pointMentions(proof);
 assert.deepEqual(names.get('东四').map(m=>m.part),[0,1]);
 assert.match(names.get('东四')[1].label,/右图 · 观测 · 01/);
 assert.equal(names.has('42'),false);
});

test('直接提到点名优先匹配完整名称，超过摘要上限仍有对应数值，禁止透传名称',()=>{
 const rows=Array.from({length:50},(_,i)=>({name:i===49?'河口北站':'北站',index:i+1,values:[i]}));
 const proof=[{listed:true,fields:[{}],groups:[rows,[],[]],counts:[50,0,0],side:'地图'}];
 const named=mentionedPoints(proof,'河口北站的测量值是多少？');
 assert.equal(named[0].groups[0].filter(r=>r.mention).length,1);
 assert.equal(rows[49].mention,undefined);
 const text=pointFacts({version:1},{proof:named});
 assert.match(text,/第1个点名对应点位50 指标1=49/);
 assert.doesNotMatch(text,/北站/);
});

test('单位来自对应地图同一指标的记录，单位冲突或不在支持范围时不推断',()=>{
 const proof=[{mapIndex:0,fields:[{name:'浓度'}]}];
 const metrics=[{side:0,name:'上午浓度算术均值（μg/m³）'},{side:1,name:'下午浓度（mg/m³）'}];
 assert.equal(pointUnits(proof,{metrics},metrics.map(m=>({...m,field:"浓度"})))[0].fields[0].unit,'μg/m³');
 metrics.push({side:0,name:'浓度（mg/m³）'});
 assert.equal(pointUnits(proof,{metrics},metrics.map(m=>({...m,field:"浓度"})))[0].fields[0].unit,undefined);
 assert.equal(pointUnits(proof,{metrics:[{side:0,name:'浓度（其它文字）'}]})[0].fields[0].unit,undefined);
});

test('空选区仍保留固定阈值，不从空行推测动态均值',()=>{
 const {state,objects,layer}=sample();
 state.views.value.l.rows=[];
 objects.sides=[[]];
 assert.equal(pointProof(state,objects)[0].rule,'最高气温 > 20 且 平均流量 ≤ 9');
 layer.metricFocus.criteria=[{field:'temp',order:'high',baseline:'mean'}];
 assert.equal(pointProof(state,objects)[0].fields[0].limit,null);
});
