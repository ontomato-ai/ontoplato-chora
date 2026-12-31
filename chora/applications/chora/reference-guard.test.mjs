import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonReceipts} from './reference-guard.mjs';

const prefix='chora-comparison-app-v1/';
const key='a'.repeat(32);
const receipt={type:'file',path:prefix+key+'.json'};
test('独立应用引用按完整地图编号匹配，包括下一页',async()=>{
  const refs=await comparisonReceipts({listFiles:async query=>{
    assert.equal(query.prefix,prefix);
    return query.cursor?{entries:[receipt]}:{entries:[],nextCursor:'next'};
  }});
  assert.deepEqual([...refs],[[key,null]]);
  assert.equal(refs.has('b'.repeat(32)),false);
});
test('目录不可读、分页异常或路径异常不能视作无引用',async()=>{
  for(const value of [null,{}, {entries:[],nextCursor:'loop'},{entries:[{...receipt,path:prefix+'x.json'}]}])
    await assert.rejects(comparisonReceipts({listFiles:async()=>value}));
  await assert.rejects(comparisonReceipts({listFiles:async()=>{throw Error('offline')}}));
  assert.equal((await comparisonReceipts({listFiles:async()=>({entries:[]})})).size,0);
});
