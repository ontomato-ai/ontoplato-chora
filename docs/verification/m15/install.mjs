// Offline file source via the actual local market management endpoints.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {domain,post,lab} from './local.mjs';
import {exportApplication} from '../m14/export.mjs';
import {bindMarketAgent,preloadMarketAgent} from '../../../chora/applications/chora/market-agent.mjs';
import {definitions} from '../../../chora/geo-agent/identity.mjs';
const root=resolve(process.env.OP);
export const {readMarketArchive,createMarketPackage,readMarketPackage}=await import(pathToFileURL(join(root,'packages/workbench-server/src/services/market/manifest.ts')));
const base=resolve(import.meta.dirname,'../../../chora');
export const meta={platformRange:'~5.1.0',description:'Chora M1.5 local test only',sourceLevel:'private',
 maintainer:{name:'Chora local',contact:'https://example.org'}};
const packages=['chora-history','chora-editor','chora-workspace','chora-spatial'];
export function dependency(kit,name){
 const skill=name==='chora-spatial',kind=skill?'skill':'component-package';
 const files=readMarketArchive(readFileSync(join(kit,name+'.zip')));
 const provides=skill?[name]:JSON.parse(files.get('components.json')).map(c=>c.componentId);
 const version=skill?'0.0.2':JSON.parse(files.get('package.json')).version;
 const payload=skill?new Map([...files].map(([path,data])=>{
   assert(path.startsWith(name+'/'));
   return [path.slice(name.length+1),data];
 })):files;
 return createMarketPackage(payload,{...meta,id:'local15:'+kind+':'+name,kind,title:name,version,provides,inputs:[]},'private',skill?name+'/':'');
}
export const inventory=async api=>(await api('/api/market/installations')).installations;
export async function install(api,bytes,domainId,agentId,{preview=false,from}={}){
 const {manifest}=readMarketPackage(bytes);
 const {id,kind,version,checksum}=manifest;
 const matches=(await inventory(api)).filter(row=>row.id===id);
 assert(matches.length<=1,'安装记录不唯一');
 const [previous]=matches;
 if(from)assert.deepEqual(previous,from,'安装状态已变化');
 if(previous)assert.equal(previous.scope.domainId,domainId);
 if(previous?.version===version){
   assert.equal(previous.checksum,checksum);
   assert.equal(previous.scope.domainId,domainId);
   return previous;
 }
 const target={id,version};
 const options=kind==='skill'?{}:{publicationAccess:{kind:'self'}};
 if(agentId){
   const slot=manifest.inputs.find(i=>i.inputType==='AGENT');
   options.inputs={[slot.key]:{id:agentId,scope:{kind:'domain',domainId}}};
 }
 if(previous)assert(from,'已有其他版本，请使用升级流程');
 const request=previous?{operation:'upgrade',instanceId:previous.instanceId,artifact:target}:
   {operation:'install',artifact:target,choices:{[id]:options}};
 const submit=route=>{
   const form=new FormData();
   form.append('packages',new Blob([bytes],{type:'application/zip'}),'package.zip');
   if(route!=='inspect')form.append('request',JSON.stringify(request));
   return api('/api/market/'+route,post(form));
 };
 console.log('inspect',id);
 assert.deepEqual((await submit('inspect')).root,target);
 const plan=await submit('preflight');
 assert(plan.some(step=>step.artifact.id===id&&step.scope.domainId===domainId));
 assert.equal(plan.length,1);
 for(const step of plan){
   if(step.issues.length||step.impacts?.length)throw Error('预检存在冲突或影响 '+[...step.issues,...step.impacts??[]].map(i=>i.code));
 }
 if(preview)return plan;
 assert.deepEqual((await inventory(api)).filter(r=>r.id===id),matches,'预检期间安装状态变化');
 await submit('apply');
 const installed=(await inventory(api)).filter(row=>row.id===id);
 assert.equal(installed.length,1);
 assert.equal(installed[0].scope.domainId,domainId);
 assert.equal(installed[0].checksum,checksum);
 assert.equal(installed[0].version,version);
 if(previous)assert.equal(installed[0].instanceId,previous.instanceId);
 console.log('installed',id,version);
 return installed[0];
}
async function createAgent(api,dir){
 const path=join(dir,'agent.id');
 if(existsSync(path))return readFileSync(path,'utf8');
 const form=values=>api(definitions+'/form',post({target:{kind:'draft'},changedField:null,...values?{values}:{}}));
 const {values}=await form();
 assert.equal(values.publicationAccess.kind,'self');
 const input={...values,name:'地理 Chora',description:'M1.5 local',enabled:true,engine:'pi',
   systemPrompt:readFileSync(join(base,'geo-agent/prompt-v16.md'),'utf8'),modelSelection:{modelId:null},skills:[],
   classNames:[],executionUserId:null,enabledMcpServiceIds:[],delegationTargets:[]};
 const checked=await form(input);
 if(checked.errors?.length)throw Error('智能体表单校验失败 '+checked.errors.map(e=>e.path));
 const key=join(dir,'create-agent.id');
 if(!existsSync(key))writeFileSync(key,randomUUID(),{flag:'wx'});
 const {id}=await api(definitions,{...post(input),idempotencyKey:readFileSync(key,'utf8')});
 writeFileSync(path,id,{flag:'wx'});
 return id;
}
export async function main(side){
 const {domainId,api}=await domain(side,true);
 console.log('domain',side,domainId);
 const path=join(lab,side+'.kit');
 if(!existsSync(path)){
   const out=execFileSync(process.execPath,['applications/chora/market.mjs',domainId],{cwd:base,encoding:'utf8',timeout:120000});
   writeFileSync(path,out.trim(),{flag:'wx'});
 }
 const kit=readFileSync(path,'utf8');
 const binding=JSON.parse(readFileSync(join(kit,'binding.json')));
 assert.equal(binding.domainId,domainId);
 const existing=await inventory(api);
 const appRecords=existing.filter(r=>r.id==='local15:application:chora');
 assert(appRecords.length<=1,'同名应用不唯一');
 if(appRecords.length){
   assert(existsSync(join(kit,'agent.id')),'缺少原智能体记录，拒绝重复创建');
   assert.equal(appRecords[0].version,'0.0.1','请使用升级回退命令');
 }
 const artifacts=packages.map(name=>dependency(kit,name));
 for(const bytes of artifacts){
   const {manifest}=readMarketPackage(bytes);
   const matches=existing.filter(r=>r.id===manifest.id);
   if(!matches.length){
     assert(!appRecords.length,'已有应用缺少依赖，停止安装');
     continue;
   }
   assert(matches.length===1&&matches[0].scope.domainId===domainId&&matches[0].version===manifest.version&&
     matches[0].checksum===manifest.checksum,'现有依赖与交付目录不符，停止安装');
 }
 const records=[];
 for(const bytes of artifacts)records.push(await install(api,bytes,domainId));
 const agentId=await createAgent(api,kit);
 if(appRecords.length){
   const agents=Object.values(appRecords[0].inputs).filter(input=>input.inputType==='AGENT');
   assert(agents.length===1&&agents[0].id===agentId&&agents[0].scope.domainId===domainId,'智能体安装记录已变化');
 }else console.log('preload',await preloadMarketAgent(api,binding,agentId,{apply:true}));
 const bytes=await exportApplication(root,kit,records,{...meta,id:'local15:application:chora',title:'地理 Chora',version:'0.0.1'});
 const app=await install(api,bytes,domainId,agentId);
 const appId=app.products.find(p=>p.kind==='APPLICATION')?.id;
 assert(appId);
 const verified=await bindMarketAgent(api,binding,appId,agentId);
 assert.deepEqual(verified,{status:'ready',changed:false});
 console.log('binding',verified);
 writeFileSync(join(kit,'installed.json'),JSON.stringify({domainId,appId,agentId}));
 console.log('ready',side);
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]==='pack'){
   for(const name of packages)console.log(readMarketPackage(dependency(process.argv[3],name)).manifest.id);
 }else await main(process.argv[2]);
}
