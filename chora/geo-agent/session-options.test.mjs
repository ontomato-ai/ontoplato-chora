import {sessionChoices,optionsFor,spatialCounts,checkEvidence} from './session-options.mjs';
import {joinRows} from './map-join.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
test('区分空间关联对数、边界点、多重命中与未匹配',()=>{
 const source={x:'x',y:'y'},join={type:'a',cue:'范围',op:'within',keep:'all'};
 const polygon={g:{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1],[0,0]]]}};
 const rows=joinRows(join,source,[{x:1,y:1},{x:2,y:2}],{geometry:'g'},[polygon,polygon]);
 assert.deepEqual(spatialCounts(rows,join),{operation:'within',keep:'all',matched:1,unmatched:1,pairs:2,shown:2,multiple:1});
});
test('相交与落面统计禁止仅凭叠加给出结论',()=>{
 assert.throws(()=>checkEvidence([],'多少范围相交'));
 assert.throws(()=>checkEvidence([],'哪些点落在街道范围内'));
 checkEvidence([{join:{op:'intersects'}}],'哪些范围相交');
 checkEvidence([],'两者分布有什么关系');
});
test('按真值判断概览聚合、可用日期和缺失值',()=>{
 const options=optionsFor({sources:[{x:'x',y:'y'}],layers:[{type:'Point'}]},[1,null].map(v=>({v,x:1,y:2,d:'2026-01-01'})),[{field:'v'},{field:'d'}]);
 assert.deepEqual(options,{dates:['d'],numeric:[{field:'v',min:1,max:1,missing:1}],overviewCells:1,aggregates:true});
});
import {componentConfig} from './map-components.mjs';
test('控件仅接受唯一有依据的字段，保留实际日期和数值校验',()=>{
 const f=new Set(['day','n']),rows=[{day:'2026-01-01',n:7}];
 for(const [component,field] of [['ChoraNumericControl','n'],['ChoraDateControl','day'],['ChoraDateRangeControl','day']]){
   const w={component,config:{field}};
   assert.deepEqual(componentConfig(w,f,rows),{dimension:field});
   assert.throws(()=>componentConfig({...w,field},f,rows));
   assert.throws(()=>componentConfig({...w,config:{field,script:'x'}},f,rows));
   assert.throws(()=>componentConfig({...w,config:{field:'unknown'}},f,rows));
 }
 assert.throws(()=>componentConfig({component:'ChoraNumericControl',config:{field:'day'}},f,rows));
});
import {configureLayer} from './map-components.mjs';
test('基础和瓦片图层的度量只能绑定完整数值，拒绝冲突和额外参数',()=>{
 for(const component of ['ChoraPointLayer','ChoraVectorTileLayer','ChoraRasterTileLayer']){
   const apply=(rows,extra={})=>{
     const layer={type:'Point'};
     configureLayer({},layer,{view:{component,measure:'n',...extra}},rows);
     return layer.measure;
   };
   assert.equal(apply([{n:0}]),'n');
   assert.throws(()=>apply([{n:null}]));
   assert.throws(()=>apply([{n:1}],{targetX:'n'}));
 }
});
import {checkJoin} from './map-join.mjs';
test('距离口径未明提示核对半径，不将覆盖问题当作已确认的距离依据',()=>{
 const request={op:'radius',meters:500,type:'stop',cue:'站点',keep:'all'};
 assert.throws(()=>checkJoin(request,'500米公交覆盖'),/距离依据/);
 checkJoin(request,'直线半径500米范围内');
 checkJoin(request,'每个网点周围0.5公里有多少家门店？');
 assert.throws(()=>checkJoin(request,'营业厅周围500米步行能到达多少门店？'),/距离依据/);
 assert.throws(()=>checkJoin(request,'每个网点周围800米有几家门店？'));
 assert.throws(()=>checkJoin(request,'直线半径300米范围内'));
});
import {checkChoice} from './map-choice.mjs';
import {composeWidgets} from './map-components.mjs';
test('同源按不同业务字段使用同种条件控件，旧 ID 不变且绑定独立，拒绝等价重复',()=>{
 const a={component:'ChoraCategoryControl',field:'district'},b={...a,field:'kind'};
 const source={id:'s',display:{labels:{district:'辖区',kind:'品类'}}};
 const fields=new Set(Object.keys(source.display.labels));
 const choice={type:'test',cue:'对象',widgets:[a,b]};
 checkChoice(choice,fields);
 const plan={nodes:[],filterBindings:[]};
 composeWidgets(plan,choice,source,[{district:'甲',kind:'乙'}]);
 assert.deepEqual(plan.nodes.map(n=>n.id),['sChoraCategoryControl','sChoraCategoryControl_1']);
 assert.deepEqual(plan.filterBindings.map(f=>f.from),plan.nodes.map(n=>n.id));
 assert.throws(()=>checkChoice({...choice,widgets:[a,{component:a.component,config:{dimension:a.field}}]},fields));
 assert.throws(()=>checkChoice({...choice,widgets:[{component:'ChoraFormula'},{component:'ChoraFormula'}]},fields));
});
import {widgetGroup} from './map-components.mjs';
test('显式控件栏须有绑定的输入或地图控件，拒绝空容器、冲突方向及未知配置',()=>{
 const bar={component:'ChoraControlBar',side:'top'},member={component:'ChoraFilterControl',panel:bar.component};
 assert.deepEqual(widgetGroup([bar,member]).children,[{...member,side:'top'}]);
 for(const invalid of [[bar],[bar,{...member,side:'left'}],[{...bar,config:{}},member],[bar,{...member,component:'ChoraTable'}]])
   assert.throws(()=>widgetGroup(invalid));
});
test('规范化悬浮位置、范围数值和容器自引用，保留冲突供契约拒绝',()=>{
 const source=[{widgets:[{component:'ChoraControlBar',panel:'ChoraControlBar'},
  {component:'ChoraRange',field:'km'},{component:'ChoraFormula',panel:'ChoraFloatingPanel',side:'top-right'},
  {component:'ChoraHistogram',field:'bad',config:{measure:'other'}}]}];
 const [{widgets:w}]=sessionChoices(source);
 assert.equal(w[0].panel,undefined);
 assert.deepEqual(w[1].config,{measure:'km'});
 assert.equal(w[2].side,undefined);
 assert.equal(source[0].widgets[2].side,'top-right');
 assert.deepEqual(w[3],source[0].widgets[3]);
 assert.throws(()=>sessionChoices([{widgets:[null]}]),/组件名称/);
});
test('柱高和分级设色接收同层唯一的度量，冲突时不猜测',()=>{
 for(const component of ['ChoraColumnLayer','ChoraChoroplethLayer']){
   const layer={view:{component},measure:'total',widgets:[]};
   assert.equal(sessionChoices([layer])[0].view.measure,'total');
   assert.throws(()=>sessionChoices([{...layer,view:{component,measure:'area'}}]),/不一致/);
 }
});
test('明确拒绝跨契约的 links 并指出同源对象选择入口',()=>{
 const w={component:'ChoraInfoCard',config:{device:'code'}};
 const links=[{from:'activeId',to:'selectedDevice'}];
 for(const layer of [{widgets:[w],links},{widgets:[{...w,links}]}])
   assert.throws(()=>sessionChoices([layer]),/links.*config.device/);
 assert.deepEqual(sessionChoices([{widgets:[w]}]),[{widgets:[w]}]);
});
test('主表为地块时按地块核算内部点，含边界、重叠、多面和无匹配地块',()=>{
 const join={type:'site',cue:'站点',op:'within',keep:'all'};
 const ring=x=>[[x,0],[x+2,0],[x+2,2],[x,2],[x,0]];
 const areas=[0,1,8].map(x=>({g:{type:'Polygon',coordinates:[ring(x)]}}));
 areas.push({g:{type:'MultiPolygon',coordinates:[[ring(12)],[ring(16)]]}});
 const points=[0,1.5,3,6,17].map(x=>({x,y:1}));
 const count=(rows,targets,mode='all')=>joinRows({...join,keep:mode},{geometry:'g'},rows,{x:'x',y:'y'},targets).map(r=>r.matchCount);
 assert.deepEqual(count(areas,points),[2,2,0,1]);
 assert.deepEqual(count(areas,points,'unmatched'),[0]);
 assert.deepEqual(count(areas,points,'matched'),[2,2,1]);
 const hole={g:{type:'Polygon',coordinates:[ring(0),[[1,0.5],[1,1.5],[1.8,1.5],[1.8,0.5],[1,0.5]]]}};
 assert.deepEqual(count([hole],points),[1]);
 assert.throws(()=>joinRows(join,{x:'x',y:'y'},[{x:-20,y:1}],{x:'x',y:'y'},points),/请核对/);
});
test('显式纯图层允许省略空组件数组，错误类型仍拒绝',()=>{
 const layer={type:'site',view:{component:'ChoraPolygonLayer'}};
 assert.deepEqual(sessionChoices([layer]),[{...layer,widgets:[]}]);
 assert(!Object.hasOwn(layer,'widgets'));
 for(const widgets of [null,{},true,''])assert.throws(()=>sessionChoices([{...layer,widgets}]));
 assert.throws(()=>sessionChoices([{type:'site'}]));
});

test('线穿面需同一路径有内部和外部线段，排除触边、沿边和完全内部',()=>{
 const join={type:'lines',cue:'路径',op:'crosses',keep:'all'};
 const q='哪些路径穿过区域';
 checkEvidence([{join}],q);
 assert.throws(()=>checkEvidence([{join:{...join,op:'intersects'}}],q),/crosses/);
 const area={g:{type:'Polygon',coordinates:[[[0,0],[4,0],[4,4],[0,4],[0,0]],[[1,1],[3,1],[3,3],[1,3],[1,1]]]}};
 const lines=[[[-1,2],[5,2]],[[-1,2],[0,2]],[[0,0],[4,0]],[[0.5,1],[0.5,3]],[[2,2],[2,3.5]],[[0,0],[0,0]]]
   .map(coordinates=>({g:{type:'LineString',coordinates}}));
 lines.push({g:{type:'MultiLineString',coordinates:[[[-1,2],[-2,2]],[[0.2,3],[0.5,3]]]}});
 const source={geometry:'g'};
 assert.deepEqual(joinRows(join,source,lines,source,[area]).map(r=>r.matchCount),[1,0,0,0,1,0,0]);
 assert.equal(joinRows(join,source,[area],source,lines)[0].matchCount,2);
 assert.throws(()=>joinRows(join,source,[area],source,[area]));
});
test('双半径限定须同时保留内外口径、比较方向和阈值',()=>{
 const q='每家门店周围0.5公里内有多少仓库？只统计周围300米内至少有2个装卸点的仓库。';
 const filter={field:'matchCount',op:'gte',value:2};
 const join={op:'radius',meters:500,join:{op:'radius',meters:300},filter};
 checkEvidence([{join}],q);
 assert.throws(()=>checkEvidence([{join:{...join,meters:300}}],q));
 assert.throws(()=>checkEvidence([{join:{...join,filter:{...filter,op:'gt'}}}],q));
 assert.throws(()=>checkEvidence([{join:{...join,join:null}}],q));
});
test('三段半径及两个中间门槛必须同时命中同一条链',()=>{
 const question='每家门店周围500米有多少仓库？只统计周围300米内至少有2个装卸点的仓库，装卸点只计周围400米内不超过3个停车场的。';
 const edge=(meters,op,value,join)=>({op:'radius',meters,filter:{field:'matchCount',op,value},join});
 const middle=edge(300,'lte',3,{op:'radius',meters:400});
 const join=edge(500,'gte',2,middle);
 checkEvidence([{join}],question);
 assert.throws(()=>checkEvidence([{join:edge(500,'lte',3,middle)}],question));
 assert.throws(()=>checkEvidence([{join:edge(500,'gte',2,{...middle,join:{op:'radius',meters:300}})}],question));
 assert.throws(()=>checkEvidence([{join:edge(500,'gte',2,{...middle,filter:join.filter})}],question));
});
test('仅无必填项的正式组件可用字符串，不能由名称猜测字段',()=>{
 const parse=name=>sessionChoices([{widgets:[name]}])[0].widgets[0];
 for(const name of ['ChoraTable','ChoraLayerManager'])assert.deepEqual(parse(name),{component:name});
 for(const name of ['ChoraHistogram','ChoraInfoCard','ChoraPointLayer','constructor','DataTable','Unknown'])
   assert.throws(()=>parse(name),/组件名称/);
});
import {checkWidgetEvidence} from './widget-evidence.mjs';
test('一次列出空容器、重复指标和无依据汇总，允许不同字段的控件',()=>{
 const widgets=['ChoraControlBar','ChoraRange','ChoraRange','ChoraComparativeFormula'].map(component=>({component}));
 widgets[3].config={operation:'MAX'};
 assert.throws(()=>checkWidgetEvidence([{widgets}],'每处数量'),/空容器.*重复.*汇总依据/);
 const controls=['a','b'].map(field=>({field,panel:'ChoraControlBar',component:'ChoraTextControl'}));
 checkWidgetEvidence([{widgets:[widgets[0],widgets[3],...controls]}],'最大值');
});
import {componentConfig as validateTimeComponent} from './map-components.mjs';
test('数值月份不得作为时间字段，反馈可用日期目录',()=>{
 assert.throws(()=>validateTimeComponent({component:'ChoraTimeSeries',field:'month'},new Set(['month']),[{month:'2025-03'}]),/options.dates/);
});
test('显式视图缺少组件时指明 view.component，不猜选组件或改写图表',()=>{
 const widgets=[{component:'ChoraTable',config:{viewport:true}}];
 for(const view of [{live:'batch',observed:'when'},null,{component:5},{component:'  '},{measure:'weight'}]){
   const config=[{type:'equipment',view,widgets}];
   const before=structuredClone(config);
   assert.throws(()=>sessionChoices(config),/请核对 view\.component.*atlas\.layers/);
   assert.deepEqual(config,before);
 }
 const dynamic=[{type:'equipment',view:{component:'ChoraPointLayer',live:'batch',observed:'when'},widgets}];
 assert.deepEqual(sessionChoices(dynamic),dynamic);
 const plain=[{type:'equipment',widgets:[]}];
 assert.deepEqual(sessionChoices(plain),plain);
});
test('同轮指出多实时图层和错误面板中的具体组件，允许同层回放和范围筛选',()=>{
 const panel='ChoraControlBar',view={component:'ChoraPointLayer',live:'batch'};
 const a={type:'unit',view,widgets:[{component:'ChoraRange',config:{measure:'power'},panel}]};
 const b={type:'unit',view,widgets:[{component:'ChoraPlayback',config:{period:'when',track:'code'}}]};
 assert.throws(()=>checkWidgetEvidence([a,b],'追踪设备'),/view.live.*同一个 widgets.*ChoraRange 不适用/);
 const inputs=[{component:'ChoraNumericControl',field:'power',panel},{component:'ChoraMapControls',panel}];
 checkWidgetEvidence([{...b,widgets:[...b.widgets,...inputs,{...a.widgets[0],panel:'ChoraDockPanel'}]}],'追踪设备');
 checkWidgetEvidence([{widgets:[]},{widgets:[]}],'多个静态图层');
 assert.throws(()=>checkWidgetEvidence([{widgets:[{component:'untrusted text',panel}]}],''),e=>!e.message.includes('untrusted text'));
});
