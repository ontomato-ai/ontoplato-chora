import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openFeed} from './store.mjs';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('one snapshot per source minute, no rollback after restart or synthetic gaps',t=>{
  const dir=mkdtempSync(join(tmpdir(),'feed-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'batch.sqlite');
  const put=(store,time)=>store.commit({time,rows:[{value:time}]},300000);
  const first=openFeed(file,60000);
  try{
    assert.equal(put(first,61000).archived,1);
    assert.equal(put(first,71000).archived,0);
    assert.equal(put(first,71000).state,'unchanged');
    assert.throws(()=>put(first,300001),/invalid/);
  }finally{first.close()}
  const second=openFeed(file,60000);
  try{
    assert.equal(put(second,70000).state,'older');
    assert.equal(put(second,181000).missed,1);
  }finally{second.close()}
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    assert.deepEqual(db.prepare('SELECT stamp FROM history ORDER BY stamp').all().map(x=>x.stamp),[61000,181000]);
    assert.equal(db.prepare('SELECT stamp FROM latest').get().stamp,181000);
  }finally{db.close()}
  assert.throws(()=>openFeed(file,10000),/period-changed/);
});
