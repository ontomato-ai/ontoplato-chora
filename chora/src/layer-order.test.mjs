import test from 'node:test';
import assert from 'node:assert/strict';
import {previewOrder,reorder,neighbor} from './multi/layer-order.mjs';
const col={type:'Column',id:'bars',map:'left',source:'grid',measure:'amount'};
const point={type:'Point',id:'pin',map:'left',source:'grid'};
const right={...point,id:'right-pin',map:'right'};
const plan={maps:[{id:'left'},{id:'right'}],layers:[col,right,point]};
test('首开同源辅助点置于柱下，原声明不变，左右地图隔离',()=>{
 const order=previewOrder(plan);
 assert.deepEqual(order.layers,[point,right,col]);
 assert.equal(previewOrder(order),order);
 assert.equal(plan.layers[0],col);
 assert.equal(neighbor(order.layers,right,1),-1);
 assert.equal(neighbor(order.layers,right,-1),-1);
 assert.equal(reorder(order.layers,col,1),order.layers);
 assert.deepEqual(reorder(order.layers,point,1),plan.layers);
});
test('保留带业务信息的点、异源和多图层配置',()=>{
 for(const patch of [{source:'store'},{visible:false},{label:'name'},{category:'kind'},{measure:'n'},{palette:'Prism'}]){
  const p={...plan,layers:[col,{...point,...patch}]};
  assert.equal(previewOrder(p),p);
 }
 const p={...plan,layers:[...plan.layers,{...point,id:'more'}]};
 assert.equal(previewOrder(p),p);
});
