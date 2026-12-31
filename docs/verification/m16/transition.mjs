import {exercise} from '../m15/access.mjs';
import {higher,archiveName,rollbackSource,compatible,verifySkill} from './guards.mjs';
import assert from 'node:assert/strict';
import {join,dirname} from 'node:path';
import {readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs';
import {inventory,install,readMarketPackage,dependency} from '../m15/install.mjs';
import {hash,read,application,candidate} from './releases.mjs';
import {snapshot} from './snapshot.mjs';
export {snapshot};
import {bindMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';

const fileHashes=files=>Object.fromEntries([...files].map(([path,data])=>[path,hash(data)]));
async function original(ctx,kind){
 if(kind==='application')return application(ctx,false);
 return dependency(ctx.kit,'chora-spatial');
}
async function bindingFor(ctx){
 const binding=JSON.parse(read(ctx.kit,'binding.json'));
 assert.equal(binding.domainId,ctx.domainId);
 const rows=(await inventory(ctx.api)).filter(r=>r.id==='local15:skill:chora-spatial');
 assert.equal(rows.length,1);
 const [skill]=rows;
 const path=join(ctx.kit,archiveName('skill',skill.checksum));
 const bytes=existsSync(path)?readFileSync(path):dependency(ctx.kit,'chora-spatial');
 const {manifest,files}=readMarketPackage(bytes);
 assert.equal(manifest.checksum,skill.checksum);
 assert.equal(manifest.version,skill.version);
 return {...binding,fileHashes:fileHashes(files)};
}
async function remember(ctx,kind,bytes){

 assert(['application','skill'].includes(kind));
 const {kit,api,domainId}=ctx;
 const {manifest,files}=readMarketPackage(bytes);
 const id=kind==='application'?'local15:application:chora':'local15:skill:chora-spatial';
 assert.equal(manifest.id,id);
 assert.equal(manifest.kind,kind);
 const rows=(await inventory(api)).filter(r=>r.id===id);
 assert.equal(rows.length,1);
 const [from]=rows;
 assert.equal(from.scope.domainId,domainId);
 const backup=join(kit,archiveName(kind,from.checksum));
 const prior=existsSync(backup)?readFileSync(backup):await original(ctx,kind);
 const old=readMarketPackage(prior);
 assert.equal(old.manifest.id,id);
 assert.equal(old.manifest.version,from.version);
 assert.equal(old.manifest.checksum,from.checksum);
 compatible(old,{manifest,files});
 if(!existsSync(backup))writeFileSync(backup,prior,{flag:'wx',mode:0o600});
 const target=join(kit,archiveName(kind,manifest.checksum));
 if(!existsSync(target))writeFileSync(target,bytes,{flag:'wx',mode:0o600});
 assert.equal(hash(readFileSync(target)),hash(bytes),'同摘要归档信息已变化');
 return {from,prior,manifest};
}
export async function change(ctx,kind,bytes,grants){
 const {kit,api,domainId,appId,agentId}=ctx;
 const {from,prior,manifest}=await remember(ctx,kind,bytes);
 const before=await snapshot(ctx,grants);
 const receipt=join(kit,kind+'-before.json');
 const pending=receipt+'.pending';
 writeFileSync(pending,JSON.stringify({before,kind,domainId,instanceId:from.instanceId,
   previousVersion:from.version,version:manifest.version,priorHash:hash(prior),from:from.checksum,to:manifest.checksum}),{mode:0o600});
 await install(api,bytes,domainId,undefined,{from});
 renameSync(pending,receipt);
 const after=await snapshot(ctx,grants);
 assert.deepEqual(after,before,'操作后状态发生变化，停止并核对，不覆盖当前数据');
 const binding=await bindingFor(ctx);
 assert.deepEqual(await bindMarketAgent(api,binding,appId,agentId),{status:'ready',changed:false});
 console.log(kind,manifest.version,'verified',Object.keys(after));
 return prior;
}
export async function cycle(ctx,kind,grants){
 const next=kind==='application'?await application(ctx,true):candidate(ctx.kit,'chora-spatial');
 const prior=await change(ctx,kind,next,grants);
 await change(ctx,kind,prior,grants);
}

export async function operate(ctx,action,[kind,path,...extra]){
 assert(['application','skill'].includes(kind)&&!extra.length,'只允许应用或 Skill 原位操作');
 if(action==='verify'&&!path){

   const run=grants=>cycle(ctx,kind,grants);
   return ctx.side==='east'?exercise(run):run();
 }
 let bytes;
 if(action==='upgrade'&&path){
   bytes=readFileSync(path);
   const {manifest,files}=readMarketPackage(bytes);
   if(kind==='skill')verifySkill(JSON.parse(read(dirname(path),'binding.json')),ctx.domainId,fileHashes(files));
   const current=(await inventory(ctx.api)).find(r=>r.id===manifest.id);
   assert(current&&current.checksum!==manifest.checksum,'当前实例不存在或内容未变');
   higher(current.version,manifest.version);
 }else if(action==='rollback'&&!path){
   const receipt=JSON.parse(read(ctx.kit,kind+'-before.json'));
   assert.equal(receipt.kind,kind);
   const current=(await inventory(ctx.api)).find(r=>r.id===(kind==='application'?'local15:application:chora':'local15:skill:chora-spatial'));
   bytes=readFileSync(join(ctx.kit,rollbackSource(current,receipt)));
   assert.equal(hash(bytes),receipt.priorHash,'备份文件已变化');
   assert.equal(readMarketPackage(bytes).manifest.checksum,receipt.from);
 }else throw Error('请核对命令和参数');
 await change(ctx,kind,bytes);
}
