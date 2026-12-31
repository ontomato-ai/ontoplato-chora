import {test} from 'node:test';
import assert from 'node:assert/strict';
import {indexFrames,track} from '../../src/multi/globe/ais-clock.mjs';
import {createState} from '../../src/multi/state.mjs';
import {choraPlan,dataset} from './plan.mjs';

const source=choraPlan().sources[0];
const frame=(time,lon)=>({time,rows:lon===null?[]:[{lon,lat:60,sog:null,category:"客船",mmsi:'123',reported:time}]});
test('AIS 按可见时间截断、插值，缺帧断开，跨日期线不做平面插值',()=>{
  const frames=indexFrames([frame(0,23),frame(10,24),frame(30,null),frame(60,179),frame(90,-179)],source);
  assert.deepEqual(track(frames,0,'123',0.5),[[23,60],[23.5,60]]);
  assert.deepEqual(track(frames,1,'123',0.5),[[23,60],[24,60]]);
  assert.deepEqual(track(frames,2,'123',0.5),[]);
  assert.deepEqual(track(frames,3,'123',0.5),[[179,60]]);
  assert.deepEqual(track(frames,0,'123',0),[[23,60]]);
});
test('AIS 拒绝乱序、重复主键和越界船位',()=>{
  const f=frame(1,22);
  assert.throws(()=>indexFrames([f,f],source),/递增/);
  assert.throws(()=>indexFrames([{...f,rows:[...f.rows,...f.rows]}],source),/主键/);
  assert.throws(()=>indexFrames([frame(1,181)],source),/越界/);
});
test('回放和编辑器共用快照行与图层，重读不回退游标，不改写计划',async()=>{
  const a=frame(0,22),b=frame(250,24),plan=choraPlan();
  const state=createState(plan,dataset(a.rows),{aisReplay:{source:source.id,frames:[a,b]}});
  await state.reload();
  const original=JSON.stringify(state.p);
  state.ais.seek(125);
  assert.equal(state.ais.fraction.value,0.5);
  assert.deepEqual(state.rendered.value.ships.data[0].position,[22,60]);
  state.ais.seek(500);
  await state.reload();
  assert.deepEqual(state.rendered.value.ships.data[0].position,[24,60]);
  state.ais.seek(-10);
  assert.equal(state.ais.time.value,0);
  assert.equal(JSON.stringify(state.p),original);
  state.dispose();
});
