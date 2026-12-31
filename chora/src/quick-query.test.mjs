import test from 'node:test';
import assert from 'node:assert/strict';
import {quickQuery} from './analysis/quick-query.mjs';

const items=[0,0,-0.001,0.001].map((x,key)=>({key,geometry:{type:'Point',coordinates:[x,0]}}));
const center={xy:[0,0]};
const keys=r=>r.hits.map(h=>h.item.key);
test('任意位置保留同位置对象，选中对象按主键排除，可切换包含自身',()=>{
  const selected={...center,key:0};
  assert.deepEqual(keys(quickQuery('radius',[center],items,10,true)),[0,1]);
  assert.deepEqual(keys(quickQuery('radius',[selected],items,10,true)),[1]);
  assert.deepEqual(keys(quickQuery('radius',[selected],items,10,false)),[0,1]);
  assert.deepEqual(keys(quickQuery('nearest',[selected],items)),[1]);
});
test('快捷分析沿用测距口径，包含边界，最近保留并列，筛选外点不参与',()=>{
  const filtered=items.slice(2);
  const {meters}=quickQuery('distance',[center,{xy:[0.001,0]}]);
  assert.ok(meters>111&&meters<112);
  assert.deepEqual(keys(quickQuery('nearest',[center],filtered)),[2,3]);
  const match=quickQuery('radius',[center],filtered,meters);
  assert.equal(match.range.type,'Polygon');
  assert.deepEqual(keys(match),[2,3]);
  assert.deepEqual(keys(quickQuery('radius',[center],filtered,meters-0.01)),[]);
  assert.deepEqual(keys(quickQuery('nearest',[center],[])),[]);
});
test('快捷分析等待选点，拒绝无效经纬度与半径',()=>{
  assert.deepEqual(quickQuery('radius',[]),{});
  assert.deepEqual(quickQuery('distance',[center]),{});
  for(const radius of [0,-1,Infinity,null])assert.throws(()=>quickQuery('radius',[center],items,radius),/半径/);
  assert.throws(()=>quickQuery('nearest',[{xy:[181,0]}],items),/WGS84/);
});
