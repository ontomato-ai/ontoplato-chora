import test from 'node:test';
import assert from 'node:assert/strict';
import {thumbnail} from './explore-thumbnail.mjs';
test('预览包含真实终点、按时间排序的轨迹和完整范围，不修改源记录',()=>{
 const plan={title:'流向',sources:[{id:'p',x:'x',y:'y'}],layers:[{source:'p',id:'a',type:'Arc',targetX:'u',targetY:'v'},{source:'p',id:'b',type:'Point'}],nodes:[{component:'ChoraPlayback',config:{track:'id',period:'date',targetLayer:'b'}}]};
 const data={p:[{x:2,y:4,id:'g',date:2,u:7,v:3},{x:1,y:3,id:'g',date:1,u:4,v:5}]};
 const scene=thumbnail({plan,data});
 assert.deepEqual(scene.focus,[{longitude:1,latitude:3},{longitude:7,latitude:5}]);
 assert.deepEqual(scene.shapes[2].geometry.coordinates,[[1,3],[2,4]]);
 assert.deepEqual(scene.shapes[0].geometry.coordinates,[[2,4],[7,3]]);
 assert.equal(data.p[0].date,2);
});
import {displayPlan} from './explore-thumbnail.mjs';
test('仅数值分区图补充连续色带，保留显式配色和原始附件',()=>{
 const layer={type:'Choropleth',measure:'total'};
 const plan={layers:[layer,{...layer,palette:'Sunset'},{type:'Polygon'}]};
 const out=displayPlan(plan);
 assert.equal(out.layers[0].palette.split(',').length,3);
 assert.equal(out.layers[1].palette,'Sunset');
 assert.equal(out.layers[2].palette,undefined);
 assert.equal(layer.palette,undefined);
});
import {gridResolution} from '../../src/grid-resolution.mjs';
test('同源不同网格分辨率随缩放分级，名称与色板可区分',()=>{
 const layers=['Quadbin','H3'].map(type=>({name:'样本',type,id:type}));
 const view=displayPlan({layers});
 assert.notEqual(view.layers[0].name,view.layers[1].name);
 assert.notEqual(view.layers[0].palette,view.layers[1].palette);
 assert.equal(gridResolution('H3',4),3);
 assert.equal(gridResolution('Quadbin',4),8);
 assert.equal(gridResolution('Quadbin',12),14);
 assert.equal(gridResolution('Point',12),undefined);
});
test('不同来源的样式及交互控件绑定所属图层，联动配置保留地图范围',()=>{
 const layers=['rail','road'].map(source=>({source,id:source+'_layer',name:source,type:'Line'}));
 const controls=['ChoraLayerStyleEditor','ChoraInteractionEditor','ChoraLinkEditor'].map((component,i)=>({id:layers[i%2].source+component,component}));
 const output=displayPlan({layers,controls}).controls;
 assert.deepEqual(output.map(c=>c.layer),['rail_layer','road_layer',undefined]);
 assert.equal(controls[0].layer,undefined);
 assert.throws(()=>displayPlan({layers:[],controls}));
});
import {visualPlan} from './explore-thumbnail.mjs';
test('可区分的分组沿用相同颜色，保留显式颜色方案，不循环复用六个颜色',()=>{
 const plan={sources:[{id:'s',x:'x',y:'y'}],layers:[{source:'s',type:'Point'}],nodes:[{source:'s',component:'ChoraCategoryControl',config:{dimension:'group'}}]};
 const data={s:['甲','乙','甲'].map((group,x)=>({x,y:1,group}))};
 assert.equal(visualPlan(plan,data).layers[0].category,'group');
 const colors=thumbnail({plan,data}).shapes.map(f=>f.properties.color);
 assert.equal(colors[0],colors[2]);assert.notEqual(colors[0],colors[1]);
 assert.equal(visualPlan(plan,{s:Array.from({length:7},(_,i)=>({group:String(i)}))}).layers[0].category,undefined);
 assert.equal(plan.layers[0].category,undefined);
});
import {linkedPlan} from './explore-thumbnail.mjs';
test('同一本体同一批记录可联动，不同筛选或重复键不能串联。表格定位原图层，隐藏原始几何文本',()=>{
 const sources=['a','b'].map(id=>({id,type:'items',key:'id',geometry:'g',display:{labels:{id:'标识',g:'轮廓'}}}));
 const plan={sources,layers:[{type:'Polygon',source:'a',id:'l'},{type:'Heatmap',source:'b',id:'r'}],nodes:[{id:'t',component:'ChoraTable',config:{},source:'a'}],filterBindings:[{from:'t',scope:'source'}]};
 const data={a:[{id:1},{id:2}],b:[{id:2},{id:1}]};
 const p=linkedPlan(plan,data);
 assert.deepEqual(p.nodes[0].config,{targetLayer:'l',displayColumns:'["id"]'});
 assert.deepEqual(p.filterBindings[0].targets,['l','r','t']);
 assert.equal(linkedPlan(plan,{...data,b:[{id:1},{id:1}]}).relations.length,0);
 assert.equal(linkedPlan(plan,{...data,b:[{id:1},{id:3}]}).relations.length,0);
 assert.equal(plan.nodes[0].config.targetLayer,undefined);
});
import {rankedRows,arcStyle} from './explore-thumbnail.mjs';
test('当前指标排序保留零和并列，缺测不补值，原顺序保持不变',()=>{
 const rows=[{id:1,v:0},{id:2,v:null},{id:3,v:7},{id:4,v:7}];
 const r=rankedRows(rows,'id','v');
 assert.deepEqual(r.ordered.map(x=>x.id),[3,4,1]);
 assert.equal(r.spread,7);assert.equal(r.missing,1);assert.equal(rows[0].v,0);
 assert.ok(arcStyle(1000).opacity<arcStyle(10).opacity);
});
test('坐标来源的附加 GeoJSON 列避免撑高明细，普通 JSON 业务属性与显式列保留',()=>{
 const plan={sources:[{id:'a',key:'id',x:'x',y:'y',display:{labels:{id:'标识',raw:'原始形状',note:'备注'}}}],
   layers:[],nodes:[{source:'a',component:'ChoraTable',config:{}}]};
 const data={a:[{id:1,raw:null,note:'{"a":2}'},{id:2,raw:'{"type":"Point","coordinates":[1,2]}'}]};
 assert.equal(linkedPlan(plan,data).nodes[0].config.displayColumns,'["id","note"]');
 plan.nodes[0].config.displayColumns='["raw"]';
 assert.equal(linkedPlan(plan,data).nodes[0].config.displayColumns,'["raw"]');
});
test('同源矢量与栅格的图例按来源区分，不改变附件或图层类型',()=>{
 const plan={sources:[{id:'a'},{id:'b'}],layers:['b','a'].map(id=>({id,name:'观测',source:id,type:'Point'}))};
 const p=visualPlan(plan,{},['Vector','Raster'].map(kind=>({view:{component:'Chora'+kind+'TileLayer'}})));
 assert.deepEqual(p.layers.map(l=>l.name),['观测 · 栅格瓦片','观测 · 矢量瓦片']);
 assert.equal(plan.layers[0].name,'观测');
});
