import {skillFiles} from '../applications/chora/market-agent.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {zipSync,strToU8} from 'fflate';
import {openNative,label} from './native.mjs';
import {sha256,steps} from './plan.mjs';

const ids=['application:chora','component-package:chora-history','component-package:chora-editor',
 'component-package:chora-workspace','skill:chora-spatial'];

async function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),'chora-native-'));
 t.after(()=>rmSync(folder,{recursive:true,force:true}));
 const version='1.2.2',domain='test',publisher='ontomato-ai';
 const payload={};
 const products=[];
 for(const id of ids){
   const file=id.split(':')[1]+'.zip';
   payload[file]=strToU8('invalid test bytes');
   products.push({file,id:publisher+':'+id,kind:id.split(':')[0],version,
     checksum:'sha256:'+'a'.repeat(64),sha256:await sha256(payload[file])});
 }
 const manifest={id:'chora',format:1,domainId:domain,publisher,previous:null,version,products};
 payload['plugin.json']=strToU8(JSON.stringify(manifest));
 const bytes=zipSync(payload);
 const release={...manifest,file:'chora-'+version+'.zip',sha256:await sha256(bytes)};
 writeFileSync(join(folder,'catalog.json'),JSON.stringify([release]));
 writeFileSync(join(folder,release.file),bytes);
 const access={canChange:true,scope:{kind:'domain',domainId:domain},installations:[]};
 const api=async path=>{
   if(path==='/api/data-query/user/getCur')return {data:{id:'owner',domainId:domain}};
   if(path==='/api/market/installations')return structuredClone(access);
   assert.fail('unexpected host request');
 };
 return {options:{api,domain,folder,origin:'http://127.0.0.1'},release,access};
}

test('原版入口拒绝异域、无权限及清单外的写入',async t=>{
 const {options,access}=await fixture(t);
 await assert.rejects(openNative({...options,domain:'other'}),/目标域/);
 access.canChange=false;
 await assert.rejects(openNative(options),/市场变更权限/);
 access.canChange=true;
 const store=await openNative(options);
 assert.equal(label(store,store.choices[0]),'一键安装 1.2.2');
 await assert.rejects(store.change({...store.choices[0]},()=>{}),/目标版本无效/);
});

test('共享目录锁、归档变化及库存变化均在写入和记录意图之前停止',async t=>{
 const {options,release,access}=await fixture(t);
 const store=await openNative(options);
 const change=()=>store.change(store.choices[0],()=>{});
 const dir=join(options.folder,'.chora-state'),lock=join(dir,'change.lock');
 writeFileSync(lock,'another installer');
 await assert.rejects(change(),{code:'EEXIST'});
 rmSync(lock);
 writeFileSync(join(options.folder,release.file),'changed');
 await assert.rejects(change(),/摘要不符/);
 access.installations.push({...release.products[0],scope:access.scope,instanceId:'other'});
 await assert.rejects(change(),/清单已变化/);
 assert.deepEqual(readdirSync(dir),[]);
});

test('保留三个组件实例时只升级应用和技能，反向按依赖顺序回退',async t=>{
 const {release:base,access}=await fixture(t);
 const next=structuredClone(base);
 next.previous=base.version;
 next.version='1.2.90';
 for(const i of [0,4])Object.assign(next.products[i],{version:next.version,checksum:'sha256:'+'b'.repeat(64)});
 const rows=r=>r.products.map((p,i)=>({...p,instanceId:String(i),scope:access.scope}));
 assert.deepEqual(steps(base,next,rows(base),rows(base)),[0,4]);
 assert.deepEqual(steps(next,base,rows(next),rows(next)),[4,0]);
 assert.equal(label({current:next},base),'一键回退 1.2.2');
 assert.equal(label({current:base,pending:true},next),'继续完成 1.2.90');
});

test('托管组件 403 时不提交应用、不留下待恢复目标，保留回退选择',async t=>{
 const {release,options,access}=await fixture(t);
 const {domain:domainId,folder}=options,agentId='22222222-2222-4222-8222-222222222222',id='app-test';
 const scope=access.scope,skill={name:'chora-spatial',namespace:scope,preload:true};
 const panel={id:'workbench',pageKey:id+':workbench',panelId:id+'-panel-1',path:'/applications/'+id+'/workbench',
   defaultAgent:{kind:'id',id:agentId}};
 release.fileHashes=Object.fromEntries(await Promise.all(skillFiles.map(async f=>[f,await sha256(f)])));
 access.installations=release.products.map((p,i)=>({...p,instanceId:String(i),scope}));
 Object.assign(access.installations[0],{products:[{kind:'APPLICATION',id}],inputs:{agent:{inputType:'AGENT',scope,id:agentId}}});
 const prior={...release,version:'1.2.1',file:'chora-1.2.1.zip',products:structuredClone(release.products)};
 prior.products[0].version=prior.version;
 release.previous=prior.version;
 const {file,sha256:digest,...next}=structuredClone(release);
 next.previous=release.version;
 next.version='1.2.90';
 for(const i of [0,1])Object.assign(next.products[i],{version:next.version,checksum:'sha256:'+'b'.repeat(64)});
 const bytes=zipSync({'plugin.json':strToU8(JSON.stringify(next)),
   ...Object.fromEntries(next.products.map(p=>[p.file,strToU8('invalid test bytes')]))});
 const target={...next,file:'chora-1.2.90.zip',sha256:await sha256(bytes)};
 writeFileSync(join(folder,target.file),bytes);
 writeFileSync(join(folder,'catalog.json'),JSON.stringify([prior,release,target]));
 const requests=[];
 async function api(path,opts){
   if(path.startsWith('/api/product-projections?'))return {items:[]};
   if(path.startsWith('/api/assistant/sessions?'))return {sessions:[]};
   if(path.endsWith('/getPostInfoPage'))return {data:{data:[],totalPages:0}};
   if(path.endsWith('/catalogue/'+id))return {data:{id,managed:true,panelUses:[panel],delivery:{skills:[skill]}}};
   if(path.endsWith('agentTarget='+agentId))return {skills:[{skill}]};
   if(path.endsWith('/files'))return {files:skillFiles.map(path=>({path}))};
   if(path.includes('/file?path='))return {content:path.split('=').at(-1)};
   if(path.endsWith('/'+agentId))return {id:agentId,enabled:true,skills:[skill]};
   if(opts.method==='POST'){
     requests.push(path);
     const i=Math.floor((requests.length-1)/2);
     const artifact={id:target.products[i].id,version:target.products[i].version};
     if(path.endsWith('/inspect'))return {root:artifact};
     assert.equal(path,'/api/market/preflight');
     if(i===1)throw Object.assign(Error('forbidden'),{status:403});
     return [{artifact,scope,issues:[]}];
   }
   return options.api(path);
 }
 const open=()=>openNative({...options,api});
 const store=await open();
 await assert.rejects(store.change(store.choices[0],()=>{}),/组件升级预检被拒绝/);
 assert.deepEqual(requests.map(p=>p.split('/').pop()),['inspect','preflight','inspect','preflight']);
 assert.deepEqual(readdirSync(join(folder,'.chora-state')),[]);
 const again=await open();
 assert.equal(label(again,again.choices[1]),'一键回退 1.2.1');
});
