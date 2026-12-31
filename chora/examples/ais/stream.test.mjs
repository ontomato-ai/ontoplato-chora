import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decode,combine} from './stream/locations.mjs';
const topic='vessels-v2/273618730/location';
const msg={cog:74.6,heading:75,lat:59.9716,lon:26.521102,navStat:0,sog:14.2,time:1798543673};
const sample=decode(topic,JSON.stringify(msg));
test('真实推送秒时间与字段规范化，拒绝非船台、异常位置和畸形载荷',()=>{
  assert.equal(sample.reported,1798543673000);
  assert.equal(sample.lon,26.521102);assert.equal(sample.sog,14.2);
  for(const b of ['{','null',JSON.stringify({...msg,lat:91}),JSON.stringify({...msg,time:0})])assert.equal(decode(topic,b),undefined);
  assert.equal(decode('vessels-v2/111123456/location',JSON.stringify(msg)),undefined);
});
test('合并只接收更晚的报告，静态资料不丢失，不用未来位置',()=>{
  const frame={time:sample.reported-1,rows:[{...sample,name:'one',reported:sample.reported-15}]};
  const v=combine(frame,[sample,sample,{...sample,reported:sample.reported+1}],sample.reported);
  assert.equal(v.received,1);assert.equal(v.rows[0].name,'one');
  assert.equal(v.time,sample.reported);assert.equal(combine(v,[sample],v.time).received,0);
  assert.equal(frame.rows[0].reported,sample.reported-15);
});

import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openArchive,append} from './archive.mjs';
import {unknownProfile} from './ais.mjs';
import {addStream} from './stream/merge.mjs';

test('REST 失败时只用新推送和已核实的上一批，重放或断流不推进时间',t=>{
  const folder=mkdtempSync(join(tmpdir(),'motion-check-'));
  const archive=openArchive(':memory:');
  t.after(()=>{archive.close();rmSync(folder,{recursive:true})});
  const last=sample.reported-60000;
  const snapshot={time:last,rows:[{...unknownProfile,...sample,name:'sample',reported:last}]};
  assert.equal(addStream(folder,archive,snapshot,last),snapshot);
  const db=new DatabaseSync(join(folder,'stream.sqlite'));
  try{
    db.exec('CREATE TABLE live(t INTEGER,data TEXT)');
    db.prepare('INSERT INTO live VALUES (?,?)').run(sample.reported,JSON.stringify(sample));
  }finally{db.close()}
  assert.equal(addStream(folder,archive,undefined,sample.reported),undefined);
  append(archive,snapshot,last);
  const recent=addStream(folder,archive,undefined,sample.reported);
  assert.equal(recent.time,sample.reported);
  assert.equal(recent.rows[0].name,'sample');
  assert.equal(append(archive,recent,sample.reported).added,1);
  assert.equal(addStream(folder,archive,undefined,sample.reported+60000),undefined);
});
