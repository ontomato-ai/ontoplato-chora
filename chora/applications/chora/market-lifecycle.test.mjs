import test from 'node:test';
import assert from 'node:assert/strict';
import {higher,compatible,rollbackSource,verifySkill} from '../../../docs/verification/m16/guards.mjs';

test('仅向前升级，版本分量按整数比较',()=>{
 higher('1.9.0','1.10.0');
 for(const v of ['1.8.9','1.9.0','01.10.0','1.10','1.10.0-rc'])assert.throws(()=>higher('1.9.0',v));
});
test('拒绝错误域、重装、版本漂移和不合法回退路径',()=>{
 const from='sha256:'+'a'.repeat(64),to='sha256:'+'b'.repeat(64);
 const receipt={from,to,previousVersion:"1.0.0",domainId:'a',kind:'skill',version:'1.0.1',instanceId:'i'};
 const current={scope:{domainId:'a'},version:'1.0.1',checksum:to,instanceId:'i'};
 assert.equal(rollbackSource(current,receipt),'skill-'+from+'.zip');
 for(const patch of [{scope:{domainId:'b'}},{instanceId:'j'},{version:'1.1.0'},{checksum:from}])
   assert.throws(()=>rollbackSource({...current,...patch},receipt));
 assert.throws(()=>rollbackSource(current,{...receipt,from:'../unsafe'}));
});
test('升级不得移除投影、改动入口、成员或依赖绑定',()=>{
 const packet=version=>({
   manifest:{id:'a',kind:'application',version,checksum:version,inputs:['a'],provides:['p'],sourceLevel:'private'},
   files:new Map([['application.json','{"entry":1,"declaration":{"names":{}}}'],['projections/p.json','{}']])
 });
 const old=packet('1.0.0'),next=()=>packet('1.0.1');
 compatible(old,next());
 for(const patch of [p=>p.files.delete('projections/p.json'),p=>p.files.set('projections/p.json','{"componentId":"b"}'),
   p=>p.files.set('application.json','{"entry":2,"declaration":{"names":{}}}'),p=>p.manifest.inputs.push('b')]){
   const target=next();
   patch(target);
   assert.throws(()=>compatible(old,target));
 }
});
test('技能升级保留页面控制回调和文件集合',()=>{
 const packet=version=>({manifest:{kind:'skill',version,checksum:version,sourceLevel:'private'},
   files:new Map([['ontoplato.json','{"callbacks":["page-control"]}'],['tiles.cjs','']])});
 const old=packet('1'),next=packet('2');
 compatible(old,next);
 next.files.set('ontoplato.json','{}');
 assert.throws(()=>compatible(old,next));
});

test('拒绝跨域 Skill、交付摘要不一致及将回退当作升版',()=>{
 const binding={domainId:'east',fileHashes:{tiles:'old'}};
 verifySkill(binding,'east',binding.fileHashes);
 assert.throws(()=>verifySkill(binding,'west',binding.fileHashes));
 assert.throws(()=>verifySkill(binding,'east',{tiles:'different'}));
 assert.throws(()=>higher('2.0.0','1.0.0'));
});
