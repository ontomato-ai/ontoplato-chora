import test from 'node:test';
import assert from 'node:assert/strict';
import {searchMaps} from './map-search.mjs';
test('地图标题多词检索保留原顺序和可见范围',()=>{
 const rows=Object.freeze([{title:'水位 A区 2026'},{title:'A区'},{title:'A区水位'}]);
 assert.deepEqual(searchMaps(rows,' a区　水位 '),[rows[0],rows[2]]);
 assert.deepEqual(searchMaps(rows,'水位 2025'),[]);
 assert.deepEqual(searchMaps(rows,' .* '),[]);
 assert.deepEqual(searchMaps(rows,'  '),rows);
 assert.deepEqual(searchMaps([],'A区'),[]);
});
