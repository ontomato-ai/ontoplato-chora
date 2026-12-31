import test from 'node:test';
import assert from 'node:assert/strict';
import {bindArc,coordinatePair,effectIntent,preparePair,checkEffects} from '../geo-agent/effects.mjs';
import {requestedFacts} from '../geo-agent/capabilities.mjs';
import {compose,evaluate} from '../geo-agent/compose.mjs';
import {deliveryData} from '../geo-agent/delivery.mjs';
import {validateScope} from '../geo-agent/scope.mjs';
import {scoped} from './multi/model.mjs';
import {relatedSummary} from './multi/data.mjs';

const labels={id:'主键',lon:'经度',lat:'纬度',end_lon:'终点经度',end_lat:'终点纬度',size:'重量（千克）'};
const source={id:'legs',type:'legs',kind:'ontology',key:'id',x:'lon',y:'lat',name:'区段',display:{labels}};
const rows=[{id:1,lon:0,lat:0,end_lon:1,end_lat:1,size:4},{id:2,lon:1,lat:1,end_lon:2,end_lat:2,size:6}];
const bindings={sources:[source],relations:[],predicates:[],fields:{legs:[{name:'size',label:labels.size,type:'double'}]}};
const loaded={sources:[source],data:{legs:rows},warnings:[],datasets:{legs:{rows,columns:Object.keys(labels).map(key=>({key}))}}};
const arc={source:'legs',id:'arcs',type:'Arc'};
const spec={title:'区段分析',app:{},sources:['legs'],layers:[arc],nodes:[]};
test('飞线候选匹配词首与完整经纬度，不推断缺失或歧义终点',()=>{
 const names=(...args)=>args.map(name=>({name}));
 assert.deepEqual(coordinatePair(names('origin_lon','origin_lat'),'start'),{x:'origin_lon',y:'origin_lat'});
 assert.deepEqual(coordinatePair(names('targetLongitude','targetLatitude'),'end'),{x:'targetLongitude',y:'targetLatitude'});
 assert.equal(coordinatePair(names('end_lat','end_lon','to_lon'),'end'),undefined);
 assert.equal(coordinatePair(names('comment_to_lon','to_lat'),'end'),undefined);
 const item={...arc};
 bindArc(item,source);
 assert.deepEqual([item.targetX,item.targetY],['end_lon','end_lat']);
 for(const [targetX,targetY] of [['lon','lat'],['end_lon','none'],['end_lon','end_lon'],['end_lat','end_lon'],['end_lon',undefined],['__proto__','size']]){
   assert.throws(()=>bindArc({targetX,targetY},source),/飞线/);
 }
});
test('区分正向请求与否定，合计后提及明细仍核对单位前的度量',()=>{
 for(const t of ['仅展示点，不要飞线','无需双图和飞线','不做双地图','去掉飞线','仅看双图表']){
   const w=effectIntent(t);
   assert(!w.arc&&!w.pair);
 }
 assert(effectIntent('双图').pair);
 assert(effectIntent('左图是起点，右图是飞线').arc);
 assert.deepEqual(requestedFacts('重量合计和区段明细',bindings),['重量']);
});
test('有效飞线、非零坐标和指标回执，空层或坐标不全不允许伪装成完整飞线',()=>{
 const metric={component:'ChoraFormula',id:'mass',source:'legs',config:{operation:'SUM',measure:'size'}};
 const p=compose({...spec,nodes:[metric]},loaded,bindings),want=effectIntent('动态飞线');
 const summary=evaluate(p,loaded.data);
 checkEffects(p,want,loaded,summary);
 assert.equal(summary.widgets[0].value,10);
 assert.equal(summary.layers[0].count,2);
 assert.equal(arc.targetX,undefined);
 for(const change of [{visible:false},{speed:0},{opacity:0},{width:0},{type:'Point'}]){
   assert.throws(()=>checkEffects({...p,layers:[{...p.layers[0],...change}]},want,loaded,summary),/飞线/);
 }
 for(const legs of [[],[rows[0],{...rows[1],end_lat:91}],[{...rows[0],end_lat:0,end_lon:0}]]){
   const data={legs};
   assert.throws(()=>checkEffects(p,want,{data},evaluate(p,data)),/飞线/);
 }
});
test('两张地图同步相机且圈选只过滤本侧，禁止跨侧目标和单图降级',()=>{
 const maps=['left','right'].map(id=>({id,source:'legs'}));
 const layers=maps.map(({id})=>({...arc,type:'Point',id:id+'points',map:id}));
 const p=compose({...spec,maps,layers},loaded,bindings);
 const want=effectIntent('左右并排两张地图，同步平移缩放，独立框选');
 preparePair(p,want,[]);
 validateScope('',p,loaded,bindings,{create:true,independent:want.independent});
 const summary=evaluate(p,loaded.data);
 checkEffects(p,want,loaded,summary);
 const views=scoped(p,loaded.data,[{source:'legs',owner:'left',values:[1]}]);
 assert.equal(views.leftpoints.rows.length,1);
 assert.equal(views.rightpoints.rows.length,2);
 assert.equal(p.maps[0].syncGroup,p.maps[1].syncGroup);
 assert.equal(p.controls.length,2);
 assert.throws(()=>preparePair({...p,maps:[maps[0]]},want,[]),/两张地图/);
 p.filterBindings.find(f=>f.from==='left').targets.push('rightpoints');
 assert.throws(()=>checkEffects(p,want,loaded,summary),/独立/);
});
test('双焦点地图中的关联统计继承所属图层的范围',()=>{
 const events=[{id:'a',parent:1},{id:'b',parent:1},{id:'c',parent:2}];
 const maps=['a','b'].map((id,index)=>({id,source:'legs',focus:{source:'legs',id:index+1}}));
 const layers=maps.map(({id})=>({id:id+'Layer',source:'legs',map:id,type:'Point',
    summary:{source:'events',left:'id',right:'parent'}}));
 const plan={maps,layers,nodes:[],filterBindings:[],sources:[source,{id:'events',key:'id'}],
   relations:[{from:'legs',to:'events',kind:'key',left:'id',right:'parent',direction:'both'}]};
 const values=layers.map(l=>[...relatedSummary(plan,{...loaded.data,events},l,[],scoped)].map(([k,v])=>[k,v.count]));
 assert.deepEqual(values,[[[1,2]],[[2,1]]]);
});
test('要求上方展示时纠正误放侧栏的双图统计，两套地图工具按地图次序对齐',()=>{
 const maps=['left','right'].map(id=>({id,source:'legs'}));
 const layers=maps.map(({id})=>({...arc,type:'Point',id:id+'points',map:id}));
 const nodes=maps.map(({id})=>({id:id+'Value',component:'ChoraFormula',source:'legs',side:id,config:{operation:'COUNT'}}));
 const controls=maps.toReversed().map(({id})=>({id:id+'Actions',component:'ChoraMapControls',map:id,side:id,tools:['box','clear']}));
 const p=compose({...spec,maps,layers,nodes,controls},loaded,bindings);
 preparePair(p,effectIntent('双图对比，同步平移缩放，独立框选，上方显示统计'),[]);
 for(const item of [...p.controls,...p.nodes])assert.equal(p.panels.find(box=>box.id===item.panel).side,'top');
 assert(p.controls.every(c=>c.tools.includes('zoom')));
 assert.deepEqual(p.controls.map(c=>c.map),maps.map(m=>m.id));
 assert.equal(p.panels.length,2);
});
test('跨源终点沿登记主外键查找，主键乱序仍匹配，未登记、重复声明或缺列均失败',()=>{
 const dest={...source,id:'places',type:'places',name:'目的地',display:{labels:{id:'编号',lon:'经度',lat:'纬度'}}};
 const origins={...source,display:{labels:{...dest.display.labels,ref:'引用'}}};
 const legs=rows.map(({id,lon,lat})=>({id,lon,lat,ref:id+10}));
 const places=[{id:12,lon:20,lat:4},{id:11,lon:130,lat:7}];
 const data={legs,places};
 const store={...loaded,data,sources:[origins,dest],datasets:{...loaded.datasets,places:{columns:[],rows:places}}};
 const rel={parent:{type:'places',field:'id'},child:{type:'legs',field:'ref'}};
 const create=(relations,extra)=>compose({...spec,sources:['legs','places'],layers:[{...arc,targetSource:'places',...extra}]},store,{...bindings,relations});
 const p=create([rel]);
 assert.equal(p.layers[0].targetSource,undefined);
 assert.equal(origins.display.derived,undefined);
 const actual=deliveryData(p,store);
 assert.deepEqual(actual.data.legs.map(r=>[r[p.layers[0].targetX],r[p.layers[0].targetY]]),[[130,7],[20,4]]);
 checkEffects(p,effectIntent('动态飞线'),actual,evaluate(p,actual.data));
 for(const relations of [[],[rel,rel]])assert.throws(()=>create(relations),/跨来源|重复/);
 assert.throws(()=>create([rel],{targetX:'lon'}),/跨来源/);
 const missing=deliveryData(p,{...store,data:{legs,places:places.slice(0,1)}});
 assert.throws(()=>checkEffects(p,effectIntent('飞线'),missing,evaluate(p,missing.data)),/飞线/);
});

test('双图层不是双图，空间对比中的需求和布局不构成求和',()=>{
 assert.equal(effectIntent('双图层地图，上方叠加门店').pair,false);
 assert.equal(effectIntent('双图对比，每张都是双图层').pair,true);
 assert.deepEqual(requestedFacts('我想比较望京的需求和网点布局'),[]);
 assert.deepEqual(requestedFacts('订单金额求和'),['订单金额']);
});
