import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readRows} from './read-rows.mjs';
const rows=Array.from({length:198},(_,primaryKey)=>({primaryKey}));
test('read all primary keys when total is the only continuation hint',async()=>{
  const sizes=[];
  const all=await readRows(async({size})=>{
    sizes.push(size);
    return {rows:rows.slice(0,size),total:rows.length};
  });
  assert.deepEqual(sizes,[100,198]);
  assert.deepEqual(all,rows);
});
test('cursor paging and empty result',async()=>{
  assert.deepEqual(await readRows(async({cursor})=>cursor?{rows:rows.slice(100)}:{rows:rows.slice(0,100),hasMore:true,nextCursor:'next'}),rows);
  assert.deepEqual(await readRows(async()=>({rows:[],total:0})),[]);
});
test('never return repeated or truncated reads',async()=>{
  await assert.rejects(readRows(async()=>({rows:rows.slice(0,100),total:198})),/不完整/);
  await assert.rejects(readRows(async()=>({rows:[rows[0],rows[0]],total:2})),/重复/);
  await assert.rejects(readRows(async()=>({rows:[],total:198})),/未能继续/);
});
