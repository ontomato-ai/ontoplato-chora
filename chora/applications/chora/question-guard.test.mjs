import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveQuestion} from './session-sync.mjs';

function pair(){
 const session={id:'test',agentId:'agent'};
 let file,n=0,clock=0;
 function check(ok,status){if(!ok)throw Object.assign(Error(),{status})}
 const files={
  async writeFile(path,text,options){
   check(!file?options.ifNoneMatch==='*':file.metadata.revision===options.ifMatch,412);
   file={metadata:{path,revision:String(++n)},data:new Blob([text])};
   return file.metadata;
  },
  async readFile(){check(file,404);return file},
  async remove(_,options){check(file,404);check(file.metadata.revision===options.ifMatch,412);file=null}
 };
 const reserve=(owner,runs=[],target=session)=>reserveQuestion(files,session.id,session.agentId,owner,()=>clock,async()=>({session:target,runs}));
 return {reserve,files,advance:()=>{clock+=61000}};
}
test('同一会话同时申请只允许一端，结束后另一端可主动重发',async()=>{
 const {reserve,files}=pair();
 const both=await Promise.all([reserve('Chrome'),reserve('Edge')]);
 assert.equal(both.filter(Boolean).length,1);
 assert.equal(await reserve('again'),undefined);
 await both.find(Boolean)();
 await (await reserve('retry'))();
 await assert.rejects(files.readFile(),{status:404});
});
test('过期恢复前检查实际运行，旧端迟到释放不能删新端凭据',async()=>{
 const {reserve,advance}=pair();
 const old=await reserve('old');
 advance();
 assert.equal(await reserve('new',[{status:'running'}]),undefined);
 const current=await reserve('new',[{status:'stopped'}]);
 await old();
 assert.equal(await reserve('other'),undefined);
 await current();
});
test('历史不属于本会话、文件服务拒绝时均不允许发送',async()=>{
 const {reserve,files}=pair();
 await assert.rejects(reserve('a',[],{id:'other',agentId:'agent'}),/会话不匹配/);
 await assert.rejects(files.readFile(),{status:404});
 files.writeFile=async()=>{throw Object.assign(Error(),{status:403})};
 await assert.rejects(reserve('b'),{status:403});
});
test('失联后只有新增运行已结束才提前接管，探测只读，竞争者仅一端成功',async()=>{
 const {reserve,files}=pair();
 const past=[{status:'stopped'}];
 const first=await reserve('gone',past);
 const probe=runs=>reserveQuestion(files,'test','agent',null,()=>1,async()=>({session:{id:'test',agentId:'agent'},runs}),true);
 const before=await files.readFile();
 assert.equal(await probe(past),false);
 assert.equal(await probe([...past,{status:'running'}]),false);
 assert.equal(await reserve('other',past),undefined);
 const done=[...past,{status:'stopped'}];
 assert.equal(await probe(done),true);
 assert.equal(await files.readFile(),before);
 const both=await Promise.all([reserve('a',done),reserve('b',done)]);
 assert.equal(both.filter(Boolean).length,1);
 await first();
 assert.equal(await probe(done),false);
 await both.find(Boolean)();
 assert.equal(await probe(done),true);
});
test('长回答超过一分钟仍拒绝抢占，完成后立即恢复',async()=>{
 const {reserve,files,advance}=pair();
 await reserve('gone');
 const file=await files.readFile();
 advance();
 assert.equal(await reserve('other',[{status:'running'}]),undefined);
 assert.equal(await files.readFile(),file);
 await (await reserve('other',[{status:'stopped'}]))();
});
test('旧版无基线时不提前接管，探测遇到历史身份不符不得覆盖原占用',async()=>{
 const {files,reserve,advance}=pair();
 const row={session:'test',agent:'agent',owner:'legacy',until:60000};
 const original=await files.writeFile('chora-question-v1/test.json',JSON.stringify(row),{ifNoneMatch:'*'});
 const done=[{status:'stopped'}];
 assert.equal(await reserve('next',done),undefined);
 await assert.rejects(reserve('next',done,{id:'test',agentId:'other'}),/会话不匹配/);
 assert.equal((await files.readFile()).metadata.revision,original.revision);
 advance();
 await (await reserve('next',done))();
});
