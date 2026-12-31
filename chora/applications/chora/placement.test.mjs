import test from 'node:test';
import assert from 'node:assert/strict';
import {placeNode,adjacent,group} from './placement.mjs';
const plan=()=>({maps:[],layers:[],nodes:[{id:'a',panel:'summary'},{id:'b',panel:'summary'},{id:'c',side:'left'}],
 panels:[{id:'summary',side:'top',component:'ChoraControlBar'}]});

test('移动同组指标保持声明、数据绑定及原始列表',()=>{
 const p=plan();
 const [one,two]=p.nodes;
 assert.equal(adjacent(p,one,-1),null);
 assert.equal(adjacent(p,two,-1),'a');
 const moved=placeNode(p,'b',group(one),adjacent(p,two,-1));
 assert.deepEqual(moved.map(n=>n.id),['b','a','c']);
 assert.deepEqual(p,plan());
 assert.equal(moved[1],one);
});
test('跨区域摆放消除冲突的面板和位置属性，支持移回',()=>{
 const p=plan();
 p.nodes=placeNode(p,'a','side:right');
 assert.deepEqual(p.nodes.at(-1),{id:'a',side:'right'});
 p.nodes=placeNode(p,'a','panel:summary','b');
 assert.deepEqual(p,plan());
});
test('布局无效时保留原图及主视图约束',()=>{
 const p=plan();
 p.nodes[2].layout='split';
 const original=structuredClone(p);
 for(const to of ['side:top','side:wrong','panel:summary','panel:missing'])
   assert.throws(()=>placeNode(p,'c',to));
 assert.throws(()=>placeNode(p,'a','side:left','b'));
 assert.throws(()=>placeNode(p,'a','side:left','a'));
 assert.deepEqual(p,original);
});

import {neighbours,exchange} from './placement.mjs';
test('根据实际换行识别上下左右，交换只改同组顺序',()=>{
 const cards=['a','b','c','d','e','f'].map((id,i)=>({id,x:i%3*200,y:Math.floor(i/3)*110}));
 const near=neighbours(cards,'b');
 assert.deepEqual([near.左.id,near.右.id,near.下.id,near.上],['a','c','e',undefined]);
 const p=plan();
 assert.deepEqual(exchange(p,'a','b').map(n=>n.id),['b','a','c']);
 assert.throws(()=>exchange(p,'a','c'));
 assert.deepEqual(p,plan());
});
