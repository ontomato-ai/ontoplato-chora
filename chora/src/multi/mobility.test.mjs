import test from 'node:test';
import assert from 'node:assert/strict';
import {mobileProfile} from './globe/mobility.mjs';
import {transportMesh} from './globe/transport-mesh.mjs';
import {mobileFrames} from './globe/voyage.mjs';
import {indexFrames,track,routes} from './globe/ais-clock.mjs';

const source={x:'x',y:'y',key:'id'};
const row=(id,points)=>({id,s:JSON.stringify(points)});
test('交错观测只在本对象相邻有效采样间插值，高度变化独立于水平位移',()=>{
 const rows=[row('a',[[0,4,5,0,null,80],[20,4,5,0,null,120]]),row('b',[[10,1,1],[100,2,2]])];
 const frames=indexFrames(mobileFrames(rows,source,'s',30),source,30);
 assert.deepEqual(frames[1].byKey.get('a'),[4,5,100]);
 assert.deepEqual(track(frames,1,'a',.5).at(-1),[4,5,110]);
 assert.equal(frames[2].byKey.has('b'),false);
 assert.equal(frames[3].byKey.has('a'),false);
 assert.equal(routes(frames).length,1);
 assert.equal(rows[0].x,undefined);
 assert.throws(()=>mobileFrames([row(3,[[0,0,0],[1,0,0,null,null,1]])],source,'s',100),/高度/);
});
test('移动对象识别仅用可读字段，拒绝冲突标识和空值',()=>{
 const rows=[{tag:'x',car:'y'}];
 assert.equal(mobileProfile({tag:'车辆编号'},rows).model,'car');
 assert.equal(mobileProfile({tag:'货车编号'},rows).model,'truck');
 assert.equal(mobileProfile({tag:'航班呼号'},rows).model,'aircraft');
 assert.equal(mobileProfile({tag:'callsign'},rows),undefined);
 assert.equal(mobileProfile({tag:'航班呼号',car:'车辆编号'},rows),undefined);
 assert.equal(mobileProfile({tag:'货车编号'},[{tag:null}]),undefined);
});
test('程序化车辆和飞机网格包含有效索引与法线',()=>{
 for(const kind of ['car','aircraft','truck']){
   const {attributes,indices}=transportMesh(kind);
   assert.ok(indices.length>0&&indices.length%3===0);
   for(const a of Object.values(attributes)){
     assert.ok(a.value.every(Number.isFinite));
     assert.ok(Math.max(...indices)<a.value.length/3);
   }
 }
});
