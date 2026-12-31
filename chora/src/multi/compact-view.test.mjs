import test from 'node:test';
import assert from 'node:assert/strict';
import {compactView} from './compact-view.mjs';
test('预览按可用高度压缩对齐列，不写回已有画布或移动锁定项',()=>{
 const items=[{id:1},{id:2,component:'ChoraNumericControl'},{id:3,component:'ChoraFormula'},{id:4,component:'ChoraTable'}];
 const frames=new Map([[1,{x:0,y:0,w:700,h:650}],[2,{x:712,y:0,w:288,h:319}],[3,{x:712,y:331,w:288,h:319}],[4,{x:0,y:662,w:1000,h:290}]]);
 const original=structuredClone(frames);
 const view=compactView(items,frames,580);
 assert.equal(view.get(4).y+view.get(4).h+12,580);
 assert.equal(view.get(3).h+view.get(3).y,view.get(1).h);
 assert.deepEqual(frames,original);
 assert.equal(compactView(items,frames,1200),frames);
 frames.get(1).locked=true;
 assert.equal(compactView(items,frames,480),frames);
});
test('图表区保留坐标轴高度，允许整页滚动',()=>{
 const items=[{id:1,component:'ChoraBar'},{id:2,component:'ChoraFormula'}];
 const boxes=new Map([[1,{x:0,y:0,w:1000,h:300}],[2,{x:0,y:312,w:1000,h:140}]]);
 const view=compactView(items,boxes,350);
 assert.equal(view.get(1).h,300);
 assert.equal(view.get(2).h,100);
});
