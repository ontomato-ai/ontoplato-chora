import test from 'node:test';
import assert from 'node:assert/strict';
import {scoped} from './multi/model.mjs';
const p={maps:[],sources:[{id:'data',key:'id'}],relations:[],
 layers:[{id:'dots',source:'data',type:'Point'}],
 nodes:[{id:'chart',component:'ChoraBar',source:'data',config:{dimension:'storm'}},
 {id:'clock',component:'ChoraPlayback',source:'data',config:{track:'storm',period:'time',targetLayer:'dots'}}],
 filterBindings:[{from:'chart',scope:'targets',targets:['dots']},{from:'clock',scope:'targets',targets:['dots']}]};
const data={data:['甲','甲','乙','乙'].map((storm,id)=>({storm,id,time:'202'+id+'-01-01T00:00:00Z'}))};
const choose={owner:'chart',source:'data',field:'storm',values:['乙']};
const time=Date.parse(data.data[2].time);
const frame={owner:'clock',source:'data',field:'time',time:true,range:[time,time]};
test('轨迹和播放帧候选跟随目标图层的外部筛选，不能被当前帧截断',()=>{
 for(const filters of [[choose],[choose,frame]]){
  const v=scoped(p,data,filters);
  assert.deepEqual(v.clock.rows,data.data.slice(2));
  assert.equal(v.dots.rows.length,filters.length===2?1:2);
 }
 assert.equal(scoped(p,data,[]).clock.rows.length,4);
});
test('无关图层、高亮及未绑定的播放器不跟随轨迹筛选',()=>{
 for(const scope of ['highlight','view']){
  const model={...p,filterBindings:[{from:'chart',scope}]};
  assert.equal(scoped(model,data,[choose]).clock.rows.length,4);
 }
 const unbound={...p,nodes:[p.nodes[0],{...p.nodes[1],config:{period:'time'}}]};
 assert.equal(scoped(unbound,data,[choose]).clock.rows.length,4);
});
