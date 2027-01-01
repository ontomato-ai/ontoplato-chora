import test from 'node:test';
import assert from 'node:assert/strict';
import {modelKind,renderProfile} from './globe/mobile-profile.mjs';

test('仅使用已知字段语义和明确类别，不依赖来源名称或样例 ID',()=>{
 const row={code:'A',kind:'客船',other:'飞机'};
 const profile=labels=>renderProfile({display:{labels}},[row]);
 assert.equal(profile({code:'车牌号'}).model,'car');
 assert.equal(profile({code:'航班号'}).model,'aircraft');
 assert.equal(profile({code:'货车编号'}).model,'truck');
 assert.equal(profile({code:'编号'}),undefined);
 assert.equal(profile({code:'船名',other:'车牌号'}),undefined);
 const p=profile({code:'船名',kind:'船型'});
 assert.equal(modelKind({row},p),'ferry');
 assert.equal(modelKind({row:{kind:'不详'}},p),'generic');
 assert.equal(modelKind({row},profile({code:'船名',kind:'船型',other:'船型'})),'generic');
});

import {checkNext} from './observations.mjs';
test('倒退和无效批次不能替代已验收的数据，时间追平后可正常复核',()=>{
 const a='2026-12-01T01:00:00.000Z',b='2026-12-01T01:01:00.000Z';
 assert.throws(()=>checkNext(b,a),{code:'CHORA_SNAPSHOT_BEHIND'});
 assert.throws(()=>checkNext(a,'invalid'),/无效/);
 assert.equal(checkNext(b,b),false);
 assert.equal(checkNext(a,b),true);
});
