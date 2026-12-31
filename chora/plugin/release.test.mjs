import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8');
test('正式发布者、五个产品版本与构建入口一致',()=>{
 const {publisher,releases}=JSON.parse(read('versions.json'));
 assert.equal(publisher,'ontomato-ai');
 const release=releases.at(-1);
 assert.equal(release.version,JSON.parse(read('../package.json')).version);
 for(const v of Object.values(release))assert.match(v,/^\d+\.\d+\.\d+$/);
 for(const [key,file] of [['history','applications/chora/history-package.mjs'],['workspace','applications/chora/package.mjs'],['editor','portable/editor-version.mjs']]){
   assert(read('../'+file).includes("'"+release[key]+"'"));
 }
});
test('公开入口与新构建资源使用 Chora 命名',()=>{
 for(const path of ['../../README.md','../../.github/workflows/ci.yml','../geo-agent/README.md','../examples/ais/README.md','card.mjs']){
   assert.doesNotMatch(read(path),/carto/i);
 }
 for(const path of ['../build.mjs','../portable/build.mjs','../applications/chora/package.mjs']){
   assert.match(read(path),/chora-react\.mjs/);
   assert(!read(path).includes('carto-react.mjs'));
 }
});
