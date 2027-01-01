import test from 'node:test';
import assert from 'node:assert/strict';
import {composeWidgets,configureLayer} from '../../geo-agent/map-components.mjs';
import {blank,withLayer} from '../../portable/new-map.mjs';
import {h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {pointScene,ReadingMap} from './reading-map.mjs';
import {counts,grouped,readableNodes,viewGroups} from './reading-widgets.mjs';
import {savedPreview} from './preview-runtime.mjs';
import {overviewZoom} from '../../src/multi/motion.mjs';

function vehicles(){
 const source={id:'mobile',name:'巡检车',kind:'ontology',type:'trucks',key:'number',x:'x',y:'y',
   display:{labels:{number:'车号',x:'经度',y:'纬度',az:'方向',team:'组别',route:'路线',at:'上报时间'}}};
 const rows=[0,1,2].map(i=>({number:'运维'+i,x:115+i*.001,y:38,az:10,team:i?'甲':'乙',route:JSON.stringify([[1000,115+i*.001,38]]),at:new Date(1000).toISOString()}));
 const plan=withLayer(blank('运维'),source,{map:'map',type:'Point'});
 const choice={view:{component:'ChoraPointLayer',nameField:'number',category:'team',bearing:'az',adaptive:true},widgets:[
   {component:'ChoraTextControl',field:'number'},{component:'ChoraBar',field:'team'},
   {component:'ChoraPlayback',config:{track:'number',samples:'route',period:'at'}},
   {component:'ChoraFormula'},{component:'ChoraInfoCard',config:{device:'number'}}]};
 configureLayer(plan,plan.layers[0],choice,rows);
 composeWidgets(plan,choice,source,rows);
 return {plan,data:{mobile:rows}};
}
test('巡检车动态点按通用组件声明分组，选中单车和非聚合层保持独立',()=>{
 const item=vehicles(),scene=pointScene(item);
 assert.equal(scene.nodes.length,5);
 const {points,layer}=scene.layers[0];
 assert.deepEqual(counts(points,'team'),[['甲',2],['乙',1]]);
 assert.equal(grouped(layer,points,2)[0].value,3);
 assert.equal(grouped(layer,points,2,points[0].row).at(-1),points[0]);
 assert.equal(grouped(layer,points,overviewZoom),points);
 assert.equal(grouped({...layer,adaptive:false},points,2),points);
});
test('高级布局、非计数指标、外部轨迹与跨源筛选不丢弃，交回完整工作区',()=>{
 for(const change of [p=>p.panels=[{}],p=>p.layers.push({...p.layers[0],id:'extra'}),p=>p.nodes[1].config.operation='AVG',p=>p.nodes[2].config.history='logs',p=>p.filterBindings[0].scope='global',p=>p.nodes[0].component='ChoraTable']){
   const {plan}=vehicles();change(plan);assert.equal(readableNodes(plan),false);
 }
});
test('未释放的历史轮次不进入图片读取',async()=>{
 const result=await savedPreview({ref:'session.turn.preview',owner:{id:'demo'}},{getRound:assert.fail},Promise.resolve(false));
 assert.equal(result,null);
});

test('同视图平移和瓦片重绘复用聚合，切换选择、级别、来源数据和实例重新计算',()=>{
 const group=viewGroups(),{layer,points}=pointScene(vehicles()).layers[0];
 const initial=group(layer,points,2);
 assert.deepEqual(initial,grouped(layer,points,2));
 assert.equal(group(layer,points,2.9),initial);
 assert.notEqual(viewGroups()(layer,points,2),initial);
 const selected=group(layer,points,2,points[0].row);
 assert.notEqual(selected,initial);
 assert.equal(selected.at(-1),points[0]);
 const next=group(layer,points,3,points[0].row);
 assert.notEqual(next,selected);
 assert.notEqual(group(layer,[...points],3,points[0].row),next);
 assert.equal(group(layer,points,overviewZoom),points);
});

test('恢复巡检车筛选时仅从新授权结果中按来源和主键重选',async()=>{
 const restore={camera:{x:0.4,y:0.5,scale:1024},hidden:[],query:'运维1',filter:'甲',
   selection:{source:'mobile',key:'运维1'},cursor:0};
 const item=vehicles();
 const render=state=>renderToString(h(ReadingMap,{scene:pointScene(item),restore:state}));
 const html=await render(restore);
 assert.match(html,/value="运维1"/);
 assert.match(html,/aria-pressed="true"/);
 assert.match(html,/>关闭详情</);
 assert.match(html,/轨迹时间/);
 assert.match(html,/<strong>1<\/strong>/);
 for(const state of [{...restore,filter:'乙'},{...restore,selection:{source:'other',key:'运维1'}}])
   assert.doesNotMatch(await render(state),/>关闭详情<|轨迹时间/);
 item.data.mobile.splice(1,1);
 const removed=await render(restore);
 assert.doesNotMatch(removed,/>关闭详情<|轨迹时间/);
 assert.match(removed,/<strong>0<\/strong>/);
});
