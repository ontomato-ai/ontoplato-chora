import test from 'node:test';
import assert from 'node:assert/strict';
import {draftsChanged} from './library.mjs';
test('草稿目录按所有权、编号和版本比较，覆盖空目录和同数量替换',()=>{
 const a={ref:'draft-a',kind:'草稿',mine:true,revision:1},b={...a,ref:'draft-b'};
 assert.ok(draftsChanged([], [a]));
 assert.ok(draftsChanged([a], []));
 assert.ok(draftsChanged([a], [b]));
 assert.ok(draftsChanged([a], [{...a,revision:2}]));
 assert.equal(draftsChanged([a,b],[b,a]),false);
 assert.equal(draftsChanged([],[{...a,mine:false},{...b,kind:'已发布'}]),false);
});
