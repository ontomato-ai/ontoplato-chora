import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {writeSnapshotBatch} from './snapshot-output.mjs';
test('写入后撤权时整批撤回，已有同名文件永不删除或覆盖',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'chora-check-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const entries=['first','second'].map(name=>({path:join(dir,name),bytes:'private'}));
 await assert.rejects(writeSnapshotBatch(entries,async()=>{
   if((await readdir(dir)).length===2)throw Error('denied');
 }),/denied/);
 assert.deepEqual(await readdir(dir),[]);
 await writeFile(entries[1].path,'existing');
 await assert.rejects(writeSnapshotBatch(entries,async()=>{}),{code:'EEXIST'});
 assert.deepEqual(await readdir(dir),['second']);
 assert.equal(await readFile(entries[1].path,'utf8'),'existing');
});
test('写入期间撤权时正式路径从未暴露',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'chora-stage-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 let revoked=false;
 async function* chunks(){
   yield 'first';
   assert.deepEqual(await readdir(dir),[]);
   revoked=true;
   yield 'second';
 }
 await assert.rejects(writeSnapshotBatch([{path:join(dir,'data'),bytes:chunks()}],async()=>{
   if(revoked)throw Error('denied');
 }),/denied/);
 assert.deepEqual(await readdir(dir),[]);
});
