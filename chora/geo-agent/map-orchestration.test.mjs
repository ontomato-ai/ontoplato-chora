import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog,componentConfig,configureLayer,composeWidgets} from './map-components.mjs';
import {checkJoin,joinRows} from './map-join.mjs';
import {emptyPlan,checkPlan} from '../src/multi/model.mjs';
import {withLayer} from '../portable/new-map.mjs';
const source={id:'sites0',kind:'ontology',type:'sites',key:'id',name:'站点',x:'x',y:'y',display:{labels:{id:'标识',x:'经度',y:'纬度',time:'时间',n:'数量'}}};
const rows=[{x:0,y:0,id:1,n:1,time:'2026-01-01'},{x:4,y:4,id:2,n:2,time:'2026-01-02'}];
const j={type:'other',cue:'其他',keep:'all'};
test('组件候选集合与安装清单逐个相等，方案经现有契约检查',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../package/components.json',import.meta.url)));
 const c=catalog(),names=[c.map,...c.layers,...Object.keys(c.widgets),...Object.keys(c.controls),...Object.keys(c.panels)];
 assert.deepEqual(names.sort(),(manifest.components??manifest).map(v=>v.exportName).sort());
 const plan=withLayer(emptyPlan('测试'),source,{map:'map',type:'Point'});
 const panelNames=Object.keys(c.panels);
 const widgets=Object.entries(c.widgets).map(([component,[, ...keys]],i)=>({component,panel:panelNames[i%panelNames.length],config:Object.fromEntries(keys.map(k=>[k,k==='period'||/Date|Time/.test(component)?'time':k==='x'||k==='y'?k:'n']))}));
 composeWidgets(plan,{widgets:[...widgets,...Object.keys(c.controls).map(component=>({component}))]},source,rows);
 checkPlan(plan);
 for(const component of c.layers){
   const p=structuredClone(plan),l=p.layers[0];
   if(/Polygon|Choropleth/.test(component))l.type='Polygon';
   if(component==='ChoraLineLayer')l.type='Line';
   const view={component,.../Column|Choropleth/.test(component)?{measure:'n'}:{},...component==='ChoraArcLayer'?{targetX:'x',targetY:'y'}:{}};
   configureLayer(p,l,{view},rows);checkPlan(p);
 }
 assert.throws(()=>componentConfig({component:'ChoraHistogram',config:{measure:'time'}},new Set(['time']),rows));
});
test('点落面含边界，最近点保留并列，米制半径须有原文依据',()=>{
 const polygon={geometry:{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,0]]]}};
 for(const op of ['within','intersects']){
   const out=joinRows({...j,op,keep:'matched'},source,rows,{geometry:'geometry'},[polygon]);
   assert.deepEqual(out.map(r=>r.id),[1]);
 }
 const near=joinRows({...j,op:'nearest'},source,rows,source,[{x:1,y:0},{x:-1,y:0}]);
 assert.equal(near[0].matchCount,2);assert.ok(near[0].distanceM>0);
 const radius={...j,op:'radius',meters:300};
 checkJoin(radius,'周边 0.3 公里');assert.throws(()=>checkJoin(radius,'周边 1300 米'));
 assert.deepEqual(joinRows(radius,source,rows,source,rows).map(r=>r.matchCount),[1,1]);
});
test('关联保留主记录，空键不匹配，拒绝非主键对、覆盖原字段和中断',()=>{
 const rule={...j,op:'key',field:'id',key:'ref',stat:'avg',value:'n'};
 const targets=[{ref:1,n:1},{ref:1,n:3},{ref:null,n:5}];
 const values=joinRows(rule,source,rows,{key:'pk'},targets);
 assert.deepEqual(values.map(r=>[r.matchCount,r.matchValue]),[[2,2],[0,null]]);
 assert.throws(()=>joinRows({...rule,field:'x'},source,rows,{key:'pk'},targets));
 assert.throws(()=>joinRows(rule,source,[{matchCount:1}],source,targets));
 assert.throws(()=>joinRows(rule,source,rows,source,targets,AbortSignal.abort()));
});
import {writeConfirmed} from './tile-platform.mjs';
test('写入回执丢失后按内容回读，不重写、不接管冲突文件',async()=>{
 let reads=0;
 const files={writeFile:async()=>{throw Error('timeout')},readFile:async()=>{reads++;return {metadata:{revision:'v2'},data:new Blob(['{"key":"x"}'])}}};
 assert.equal((await writeConfirmed(files,'test',{key:'x'},{ifMatch:'v1'})).revision,'v2');
 await assert.rejects(writeConfirmed(files,'test',{key:'y'},{ifMatch:'v1'}));
 files.writeFile=async()=>{throw Object.assign(Error('changed'),{status:412})};
 await assert.rejects(writeConfirmed(files,'test',{key:'x'},{ifMatch:'v1'}));
 assert.equal(reads,2);
});
import {chatReport} from './compose-facts.mjs';
test('主聊天区分原始数、展示数、业务配对和地图缓存',()=>{
 const [r]=chatReport({layers:[{inputRows:47,features:15,matches:15,matched:15,pairs:63}]}).核算结果;
 assert.equal(r.业务统计,'原始主记录 47 条，展示 15 条，展示记录中命中 15 条，业务关联 15 对');
 assert.equal(r.地图缓存,'MVT 和 PNG 各 63 个');
});
import {tileRequest} from './tile-policy.mjs';
import {composeLimit} from './compose-facts.mjs';
test('按日期展示每日指标不产生周期任务，周期写入仍需明确时间',()=>{
 const r=tileRequest('新建地图按日期展示每日降水时间趋势并保存个人草稿',true);
 assert.ok(r.allowed);assert.equal(r.time,null);
 assert.ok(!tileRequest('按日期显示每日降水时间趋势，每天更新瓦片并保存草稿',true).allowed);
 assert.ok(!composeLimit(['ChoraComposeRejected']));
 assert.ok(composeLimit(['ChoraComposeRejected','ChoraComposeRejected']));
 assert.ok(composeLimit(['ChoraComposeReady']));
});
test('最近目标飞线绑定唯一坐标，等距离无唯一目标时阻止渲染',()=>{
 const rule={...j,op:'nearest'};
 const bind={join:rule,view:{component:'ChoraArcLayer',targetX:'nearestX',targetY:'nearestY'}};
 const near=joinRows(rule,source,rows,source,[{x:1,y:0}]);
 const layer={type:'Point'};
 configureLayer({},layer,bind,near);
 assert.equal(layer.type,'Arc');
 const tie=joinRows(rule,source,rows,source,[{x:1,y:0},{x:-1,y:0}]);
 assert.throws(()=>configureLayer({},{type:'Point'},bind,tie));
});
import {widgetGroup} from './map-components.mjs';
test('图表网格支持单独容器或子项声明，拒绝空容器、冲突位置和重复声明',()=>{
 const grid={component:'ChoraWidgetPanel',config:{columns:3}};
 const charts=['ChoraComparativeCategory','ChoraComparativePie','ChoraComparativeFormula'].map(component=>({component}));
 assert.deepEqual(widgetGroup([grid,...charts]),widgetGroup([grid,...charts.map(c=>({...c,panel:grid.component}))]));
 assert.throws(()=>widgetGroup([grid]));
 assert.throws(()=>widgetGroup([grid,grid,...charts]));
 assert.throws(()=>widgetGroup([grid,{...charts[0],side:'top'},{...charts[1],side:'left'}]));
});
import {sourceChoices} from './compose-facts.mjs';
test('来源重复携带用户标题时仅接受原文，冲突与无依据标题拒绝',()=>{
 const choice={title:'地图甲',type:'sites'};
 assert.deepEqual(sourceChoices('新建地图《地图甲》',[choice]),[{type:'sites'}]);
 assert.throws(()=>sourceChoices('新建地图《地图乙》',[choice]));
 assert.throws(()=>sourceChoices('新建地图',[choice]));
});
import {pieGroups,chartProperties} from '../src/comparative-widget-data.mjs';
test('四组及更多分类对比为每组显式供色，指标仅显示时格式化',()=>{
 const metric={columns:['name','series','value'].map(key=>({key})),rows:Array.from({length:15},(_,i)=>({name:'A',series:String(i),value:i+1}))};
 const cfg={dimension:'name',measure:'value',series:'series'};
 const props=chartProperties('ComparativeCategory',metric,cfg,[],()=>{});
 assert.equal(props.colors.length,15);
 assert.ok(props.colors.every(color=>/^#[a-f0-9]{6}$/i.test(color)));
 const value=1000/3;
 const card=chartProperties('ComparativeFormula',{...metric,rows:[{name:'A',value}]},cfg,[],()=>{});
 assert.equal(card.data[0].value,value);
 assert.equal(card.formatter(value),'333.33');
});

test('四系列饼图各自显示，联动仍使用原分类',()=>{
 const chosen=[];
 const rows=['2','3','4','5'].flatMap((series,i)=>['A','B'].map((name,j)=>({name,series,value:i*2+j})));
 const props=chartProperties('ComparativePie',{columns:Object.keys(rows[0]).map(key=>({key})),rows},
   {dimension:'name',series:'series',measure:'value'},['A'],v=>chosen.push(v));
 const charts=pieGroups(props);
 assert.deepEqual(charts.map(c=>c.names),[['2'],['3'],['4'],['5']]);
 assert.deepEqual(charts.flatMap(c=>c.data.flat()),rows.map(({name,value})=>({name,value})));
 assert.ok(charts.every(c=>c.selectedCategories[0]==='A'));
 charts[3].onCategorySelected(['B']);
 assert.deepEqual(chosen,[['B']]);
});

import {selections} from './design.mjs';
import {condition} from './join-condition.mjs';
test('两跳按合格中间对象计数，内层多条命中不放大外层',()=>{
 const inner={type:'orders',op:'key',key:'site',field:'id',keep:'matched'};
 const config=[{type:'area',widgets:[],join:{type:'sites',op:'key',field:'id',key:'parent',keep:'all',join:inner,filter:{field:'matchCount',op:'gte',value:2}}}];
 const [layer]=selections(config,[['area','片区'],['sites','门店'],['orders','订单']]);
 const outer=layer.join;
 checkJoin(outer,'关联订单至少2笔的门店');
 const mid=joinRows(outer.join,source,[{id:1,parent:9},{id:2,parent:9}],{key:'pk'},[{site:1},{site:1},{site:2}]);
 const filtered=mid.filter(condition(outer.filter,new Set(['matchCount']),'至少2笔'));
 assert.deepEqual(joinRows(outer,source,[{id:9}],source,filtered),[{id:9,matchCount:1}]);
 assert.throws(()=>checkJoin({...outer,join:{...outer.join,join:outer}}));
 assert.throws(()=>selections(config,[['area','片区'],['sites','门店']]));
 assert.throws(()=>condition(outer.filter,new Set(['matchCount']),'至少3笔'));
});
import {joinPath} from './join-path.mjs';
test('三跳路径逐层校验，拒绝环、非法末端和超长路径',()=>{
 const edge=(type,join)=>({type,op:'radius',meters:100,cue:type,keep:'matched',...join?{join}:{}});
 const chain=edge('b',edge('c',edge('d')));
 checkJoin(chain,'周围100米');
 assert.deepEqual(joinPath({type:'a',join:chain}).map(x=>x.type),['b','c','d']);
 assert.throws(()=>joinPath({type:'d',join:chain}));
 assert.throws(()=>checkJoin(edge('e',chain)));
 assert.throws(()=>checkJoin(edge('b',edge('c',{...edge('d'),meters:-1}))));
});
