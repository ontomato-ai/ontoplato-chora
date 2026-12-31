// Only the five local private fixtures. Market apply is atomic per product.
import {matches,transitions,previewSteps} from './plan.mjs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {lab} from '../m15/local.mjs';
import {exercise} from '../m15/access.mjs';
import {install,inventory,readMarketPackage,createMarketPackage,dependency} from '../m15/install.mjs';
import {application,candidate,hash} from '../m16/releases.mjs';
import {snapshot} from '../m16/transition.mjs';
import {compatible} from '../m16/guards.mjs';
import {bindMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';

const names=['chora-history','chora-editor','chora-workspace','chora-spatial'];
const archive=(bytes)=>({bytes,...readMarketPackage(bytes)});
function pair(oldBytes,newBytes){
 const old=archive(oldBytes),next=archive(newBytes);
 const {kind,id}=old.manifest;
 assert.equal(next.manifest.id,id);
 assert.equal(next.manifest.kind,kind);
 assert.notEqual(next.manifest.checksum,old.manifest.checksum);
 if(kind==='component-package'){
   assert.deepEqual(next.manifest.provides,old.manifest.provides);
   const pkg=JSON.parse(next.files.get('package.json'));
   assert.equal(pkg.version,next.manifest.version);
   assert.deepEqual({...pkg,version:old.manifest.version},JSON.parse(old.files.get('package.json')));
   assert.deepEqual([...old.files.keys()].sort(),[...next.files.keys()].sort());
   for(const [path,bytes] of old.files)if(path!=='package.json')assert.equal(hash(next.files.get(path)),hash(bytes));
 }else compatible(old,next);
 return {id,old,next};
}
async function fixtures(ctx){
 const deps=names.map(name=>pair(dependency(ctx.kit,name),candidate(ctx.kit,name)));
 const app=pair(await application(ctx,false),await application(ctx,true));
 // Keep the application compatible with both ends of every transition.
 const {manifest,files}=app.next;
 const inputs=manifest.inputs.map(i=>{
   if(i.type!=='package')return i;
   const dep=deps.find(p=>p.id===i.id);
   assert(dep);
   return {...i,versionRange:dep.old.manifest.version+' || '+dep.next.manifest.version};
 });
 assert.deepEqual(inputs.filter(i=>i.type==='package').map(i=>i.id).sort(),deps.map(p=>p.id).sort());
 const declaration={...manifest,version:'0.0.3',inputs};
 app.next=archive(createMarketPackage(files,declaration,'private'));
 return [app,...deps];
}
function save(dir,record){
 const target=join(dir,'journal.json');
 writeFileSync(target+'.tmp',JSON.stringify(record,null,2),{mode:0o600});
 renameSync(target+'.tmp',target);
}
async function start(ctx,dir,grants){
 const items=await fixtures(ctx);
 const rows=await inventory(ctx.api);
 const before=await snapshot(ctx,grants);
 const products=[];
 for(const [i,item] of items.entries()){
   const selected=rows.filter(r=>r.id===item.id);
   assert.equal(selected.length,1);
   const [from]=selected;
   assert(matches(from,item.old)&&from.scope.domainId===ctx.domainId,'基准包或域不匹配');
   const product={id:item.id,instanceId:from.instanceId};
   for(const phase of ['old','next']){
     const bytes=item[phase].bytes;
     product[phase]=hash(bytes);
     writeFileSync(join(dir,i+'-'+phase+'.zip'),bytes,{mode:0o600});
   }
   products.push(product);
 }
 const journal={domainId:ctx.domainId,appId:ctx.appId,before,products,phase:'prepared',steps:[]};
 save(dir,journal);
 return {items,journal};
}
function load(ctx,dir){
 const journal=JSON.parse(readFileSync(join(dir,'journal.json')));
 assert.equal(journal.domainId,ctx.domainId);
 assert.equal(journal.appId,ctx.appId);
 assert.equal(journal.products.length,5);
 const expected=['local15:application:chora',...names.map(name=>
   'local15:'+(name==='chora-spatial'?'skill':'component-package')+':'+name)];
 assert.deepEqual(journal.products.map(p=>p.id),expected);
 const items=journal.products.map((product,i)=>{
   const result={id:product.id};
   for(const phase of ['old','next']){
     const bytes=readFileSync(join(dir,i+'-'+phase+'.zip'));
     assert.equal(hash(bytes),product[phase]);
     result[phase]=archive(bytes);
     assert.equal(result[phase].manifest.id,product.id);
   }
   return result;
 });
 return {items,journal};
}
async function plan(ctx,group,phase){
 return transitions(await inventory(ctx.api),ctx.domainId,group,phase);
}
async function check(ctx,group,phase,grants){
 const {api,appId,agentId,domainId}=ctx;
 assert.equal((await plan(ctx,group,phase)).length,0);
 assert.deepEqual(await snapshot(ctx,grants),group.journal.before,'地图、授权、会话或安装身份变化');
 const files=group.items.find(p=>p[phase].manifest.kind==='skill')[phase].files;
 const fileHashes=Object.fromEntries([...files].map(([path,data])=>[path,hash(data)]));
 const result=await bindMarketAgent(api,{domainId,fileHashes},appId,agentId);
 assert.deepEqual(result,{status:'ready',changed:false});
 console.log('verified',phase,'five products, content and binding');
}
async function apply(ctx,dir,group,phase,grants){
 const {journal}=group;
 const steps=await plan(ctx,group,phase);
 for(const {from,bytes} of previewSteps(steps,phase,group.items[0].id)){
   await install(ctx.api,bytes,ctx.domainId,undefined,{from,preview:true});
 }
 assert.deepEqual(await snapshot(ctx,grants),journal.before,'操作前状态已变化');
 for(const {from,bytes} of steps){
   const row=await install(ctx.api,bytes,ctx.domainId,undefined,{from});
   journal.steps.push({id:row.id,version:row.version,checksum:row.checksum});
   save(dir,journal);
 }
 await check(ctx,group,phase,grants);
 journal.phase=phase;
 save(dir,journal);
}
export async function joint(ctx,action){
 assert(['cycle','upgrade','rollback'].includes(action));
 const dir=join(lab,'m17',ctx.side);
 mkdirSync(dir,{recursive:true,mode:0o700});
 const run=async grants=>{
   const prior=existsSync(join(dir,'journal.json'))?load(ctx,dir):null;
   if(action==='rollback'){
     assert(prior,'无升级记录');
     return apply(ctx,dir,prior,'old',grants);
   }
   if(prior)assert.equal((await plan(ctx,prior,'old')).length,0,'请先回退上次升级');
   const group=await start(ctx,dir,grants);
   try{await apply(ctx,dir,group,'next',grants)}
   catch(error){
     try{await apply(ctx,dir,group,'old',grants)}
     catch(recovery){throw new AggregateError([error,recovery],'升级失败，回退未确认，请检查记录')}
     throw error;
   }
   if(action==='cycle')await apply(ctx,dir,group,'old',grants);
 };
 if(ctx.side==='east'){
   const file=join(dir,'journal.json');
   const resume=action==='rollback'&&existsSync(file)&&JSON.parse(readFileSync(file)).before.grants;
   if(action==='cycle'||resume)return exercise(run);
 }
 return run();
}
