import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {append,openArchive,iso,status} from './archive.mjs';
import {frameOf,profiles} from './ais.mjs';
import {vessel,position,track} from './ontology/model.mjs';
import {snapshot,history,assertRows,previewPoints} from './ontology/rows.mjs';
import {definition,parameters} from './ontology/action.mjs';
import {differences,verifyAction} from './ontology/deliver.mjs';

const start=Date.parse('2026-12-29T09:23:53Z'),mmsi=276859000;
const profile=profiles([{mmsi,name:'MYSTAR',shipType:60,timestamp:start-90000}]);
function frame(i,reported=start+i*60000,lon=24.822285+i/1000){
  const point={type:'Feature',mmsi,geometry:{type:'Point',coordinates:[lon,59.802443]},
    properties:{mmsi,sog:22.2,cog:11.7,navStat:0,heading:10,timestampExternal:reported}};
  return frameOf({type:'FeatureCollection',dataUpdatedTime:iso(start+i*60000),features:[point]},profile);
}
function archive(t){
  const db=openArchive(':memory:');
  t.after(()=>db.close());
  return db;
}
test('重放同批、跨快照重复及乱序入库不重复计数，坐标冲突整批回滚',t=>{
  const db=archive(t);
  append(db,frame(1),start);
  assert(append(db,frame(1),start).duplicate);
  append(db,frame(0),start);
  assert.equal(append(db,frame(2,start+60000,frame(1).rows[0].lon),start).added,0);
  assert.throws(()=>append(db,frame(3,start,23),start),/conflicting-position/);
  assert.throws(()=>append(db,frame(0,start,25),start),/conflicting-snapshot/);
  assert.equal(status(db).frames,3);
  assert.equal(status(db).fixes,2);
  assert.equal(snapshot(db)[position][0].snapshot,iso(start+120000));
  assert.equal(history(db,0,start+120000,0,10).length,2);
});
test('本体历史保留完整观测，回放只装入最近采样，船舶与当前船位同键',t=>{
  const db=archive(t);
  for(let i=0;i<previewPoints+3;i++)append(db,frame(i),start+i*60000);
  const s=snapshot(db),raw=history(db,0,s.stamp,0,100);
  assert.equal(s[vessel][0].id,s[position][0].id);
  assert.equal(JSON.parse(s[position][0].samples).length,previewPoints);
  assert.equal(assertRows(track,raw).length,previewPoints+3);
  assert.throws(()=>assertRows(track,[{...raw[0],id:'malformed'}]),/observation-key/);
  assert.throws(()=>assertRows(track,[raw[0],raw[0]]),/invalid-key/);
  const {batch}=parameters('history',raw);
  assert.deepEqual(JSON.parse(inflateSync(Buffer.from(batch,'base64'))),{type:'history',rows:raw});
  assert.deepEqual(differences(track,raw,raw.slice(1)),[raw[0]]);
  assert.throws(()=>differences(track,raw,[{...raw[0],lon:0}]),/conflict-lon/);
  assert.throws(()=>differences(position,[],s[position]),/unexpected-rows/);
});
test('平台动作只接受既有三类写入范围，历史分支没有删除，未发布或作用域漂移即停止',async()=>{
  const action={...definition(),status:'PUBLISHED',frozenWriteClasses:[track,position,vessel]};
  assert(!action.function.files[0].content.includes('delete("'+track+'"'));
  await verifyAction(async()=>action,'test');
  await assert.rejects(verifyAction(async()=>({...action,status:'UNUSED'}),'test'),/action-changed/);
  await assert.rejects(verifyAction(async()=>({...action,frozenWriteClasses:[vessel,'other',track]}),'test'),/action-changed/);
});
