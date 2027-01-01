import {test} from 'node:test';
import assert from 'node:assert/strict';
import {frameAt,formation} from './replay.mjs';

const scene={duration:40,cues:[
  {at:0,view:[110,21,6,30,-20]},
  {at:8,view:[112,23,8,50,20]}
]};
test('editorial clock clamps seeks, interpolates view, and selects exact boundaries',()=>{
  assert.equal(frameAt(scene,-5).t,0);
  assert.deepEqual(frameAt(scene,4).camera,{center:[111,22],zoom:7,pitch:40,bearing:0});
  assert.equal(frameAt(scene,7.99).index,0);
  assert.equal(frameAt(scene,8).index,1);
  assert.equal(frameAt(scene,90).t,40);
  assert.deepEqual(frameAt(scene,40).camera,frameAt(scene,8).camera);
});
test('seeking reconstructs the same illustrative objects and path endpoints',()=>{
  const g={center:[110,21],radius:[1,1],phase:1,air:true,count:3};
  const a=formation(g,12);
  assert.notDeepEqual(a,formation(g,2));
  assert.deepEqual(a,formation(g,12));
  for(const item of a){
    assert.deepEqual(item.position,item.path.at(-1));
    assert.ok(Number.isFinite(item.yaw));
    assert.ok(item.position[2]>0);
  }
  assert.equal(formation({...g,air:false},12)[0].position[2],0);
});
