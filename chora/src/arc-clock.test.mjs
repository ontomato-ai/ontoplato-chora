import test from 'node:test';
import assert from 'node:assert/strict';
import {arcClock} from './multi/arc-clock.mjs';

test('倍率变化不跳帧，暂停和恢复只累计实际播放时长',()=>{
  const clock=arcClock();
  const step=(t,v,play=true)=>clock(new Map([['arc',v]]),t,play).get('arc');
  assert.equal(step(13000,1),0);
  assert.equal(step(13650,2),0.25);
  assert.equal(step(14300,0),0.75);
  assert.equal(step(19500,5),0.75);
  assert.equal(step(19630,5,false),0);
  assert.equal(step(30000,1),0);
  assert.equal(step(30650,1),0.25);
});
test('各飞线独立运行，移除再添加不会继承旧进度',()=>{
  const clock=arcClock();
  const speeds=new Map([['a',0.25],['b',1],['c',2],['d',3],['e',5]]);
  clock(speeds,0,true);
  assert.deepEqual([...clock(speeds,325,true).values()],[0.03125,0.125,0.25,0.375,0.625]);
  clock(new Map(),650,true);
  assert.deepEqual([...clock(speeds,700,true).values()],[0,0,0,0,0]);
});
