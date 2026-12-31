import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {portable} from './distribution.mjs';

const files={'package.json':strToU8('{"name":"chora-history","version":"1"}'),
 'components.json':strToU8('[]'),'dist/history.mjs':strToU8('export default 1')};
const pack=(data,date=2021)=>portable('history','1',zipSync(data,{mtime:new Date(date,0,1)}));
test('离线分发不受 ZIP 时间和成员顺序影响',()=>{
 assert.deepEqual(pack(files),pack(Object.fromEntries(Object.entries(files).reverse()),2024));
});
test('拒绝私有登记、意外文件、开发路径和不同版本',()=>{
 for(const key of ['binding.json','../file','chora-spatial/ontoplato.json','application.fixture.json'])
   assert.throws(()=>pack({...files,[key]:strToU8('{}')}),/清单/);
 assert.throws(()=>pack({...files,'dist/history.mjs':strToU8('/Users/example/test')}),/异常/);
 assert.throws(()=>portable('history','2',zipSync(files)),/漂移/);
});

test('拒绝带有站点身份或会话直链的组件',()=>{
 for(const value of ['"123456789012345"','?sessionId='+'a'.repeat(36)])
   assert.throws(()=>pack({...files,'dist/history.mjs':strToU8(value)}),/异常/);
});
