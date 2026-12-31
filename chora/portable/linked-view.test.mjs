import test from 'node:test';
import assert from 'node:assert/strict';
import {requestStats} from './statistics.mjs';
import {selectionKeys} from './linked-view.mjs';

const ids={draft:'chora-edit-'+'a'.repeat(32)};
const draft={revision:2,plan:{nodes:['one','two'].map(id=>({id,component:'ChoraCategoryControl',
 config:{dimension:'key',initialValue:id,labelField:'name'}}))}};
const pick=new Map([['one',{values:['x']}],['two',{values:['y']}]]);
test('左右选择作为一组解析，隔离草稿和修订版本',async()=>{
 const params=await requestStats(ids.draft,draft,pick);
 const current=await selectionKeys({draft,ids},params);
 assert.equal(current.length,2);
 const initial=await selectionKeys({draft,ids},null);
 assert.notDeepEqual(current,initial);
 assert.deepEqual(await selectionKeys({draft,ids},await requestStats(ids.draft,{...draft,revision:1},pick)),initial);
 await assert.rejects(selectionKeys({draft,ids},params.replace('a'.repeat(32),'b'.repeat(32))));
 await assert.rejects(selectionKeys({draft,ids},params.replace(' 2 ',' 3 ')));
 await assert.rejects(selectionKeys({draft,ids},params.slice(0,-1)));
});
