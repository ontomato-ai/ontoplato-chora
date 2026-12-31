import test from 'node:test';
import assert from 'node:assert/strict';
import {pointScene,fit} from './reading-map.mjs';
import {blank,withLayer} from '../../portable/new-map.mjs';
import {libraryRows} from '../../portable/library.mjs';

const source={id:'locations',kind:'ontology',name:'公园',type:'parks',x:'lng',y:'lat',key:'id',display:{labels:{id:'编号'}}};
function park(){
 const plan=withLayer(blank('公园分布'),source,{map:'map',type:'Point'});
 return {plan,data:{locations:[{id:'north',lng:116,lat:40},{id:'south',lng:115,lat:37}]}};
}
test('普通点图使用源字段和墨卡托坐标，自适应范围且不更改原方案',()=>{
 const item=park(),before=structuredClone(item);
 const scene=pointScene(item);
 assert.equal(scene.title,'公园分布');
 const [n,s]=scene.layers[0].points;
 assert(n.x>s.x&&n.y<s.y);
 const view=fit(scene.layers,400,300);
 assert(Math.abs(n.x-view.x)*view.scale<=156);
 assert(Math.abs(s.y-view.y)*view.scale<=106.001);
 assert.deepEqual(item,before);
 item.data.locations.pop();
 assert(Number.isFinite(fit(pointScene(item).layers,800,600).scale));
});
test('独立点源可叠加，复杂布局、特殊渲染、无效几何和自定义底图回完整工作区',()=>{
 const item=park();
 item.plan=withLayer(item.plan,{...source,id:'other',name:'餐厅'},{map:'map',type:'Point'});
 item.data.other=[{id:'east',lng:118,lat:38}];
 assert.equal(pointScene(item).layers.length,2);
 for(const change of [
   i=>i.plan.maps[0].provider='custom',i=>i.plan.nodes.push({}),i=>i.plan.maps.push({}),
   i=>i.plan.layers[0].adaptive=true,i=>i.plan.layers[0].type='Heatmap',
   i=>i.plan.layers[0].measure='value',i=>i.plan.layers[0].bearing='direction',
   i=>i.data.locations[0].lat=90,i=>i.data.locations=[],i=>i.plan.maps[0].center=[40,40]
 ]){
   const data=park();change(data);assert.equal(pointScene(data),undefined);
 }
});
test('目录可与身份并行发起，拒绝身份时绝不返回目录结果',async()=>{
 let started=false,deny;
 const actor=new Promise((_,reject)=>{deny=reject});
 const task=libraryRows(async()=>{started=true;return {items:[]} },actor,{path:'/app'});
 assert(started);deny(Error('身份失效'));
 await assert.rejects(task,/身份失效/);
});
