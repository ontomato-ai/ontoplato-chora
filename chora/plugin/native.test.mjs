import {skillFiles} from '../applications/chora/market-agent.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {zipSync,strToU8} from 'fflate';
import {payloadHash} from './archive.mjs';
import {openNative,label} from './native.mjs';
import {sha256,steps} from './plan.mjs';

const ids=['application:chora','component-package:chora-history','component-package:chora-editor',
 'component-package:chora-workspace','skill:chora-spatial'];

async function pack(folder,release,previous){
 const payload={'agent.md':strToU8('sample')};
 const json=v=>strToU8(JSON.stringify(v));
 for(const [i,p] of release.products.entries()){
   const {kind,id,version}=p;
   const files=kind==='skill'?Object.fromEntries(skillFiles.map(k=>[k,strToU8(k)])):
     {'package.json':json({name:id.split(':').pop(),version})};
   p.checksum=payloadHash(files);
   const inputs=i?[]:[{inputType:'AGENT'},...release.products.slice(1).map((item,j)=>({
     type:'package',id:item.id,versionRange:[previous?.products[j+1].version,item.version].filter(Boolean).join(' || ')
   }))];
   files['ontoplato-market.json']=json({kind,id,version,checksum:p.checksum,platformRange:release.platformRange,inputs});
   payload[p.file]=zipSync(kind==='skill'?Object.fromEntries(Object.entries(files).map(([k,v])=>['chora-spatial/'+k,v])):files);
   p.sha256=await sha256(payload[p.file]);
 }
 const {file,sha256:old,...manifest}=release;
 const bytes=zipSync({...payload,'plugin.json':json(manifest)});
 writeFileSync(join(folder,file),bytes);
 release.sha256=await sha256(bytes);
}

async function fixture(t){
 const folder=mkdtempSync(join(tmpdir(),'chora-native-'));
 t.after(()=>rmSync(folder,{recursive:true,force:true}));
 const version='1.2.2',domain='test',publisher='ontomato-ai';
 const products=ids.map(id=>({file:id.split(':')[1].slice(6)+'.zip',id:publisher+':'+id,kind:id.split(':')[0],version}));
 products[0].file='application.zip';
 const fileHashes=Object.fromEntries(await Promise.all(skillFiles.map(async f=>[f,await sha256(f)])));
 const release={id:'chora',format:1,domainId:domain,publisher,previous:null,version,products,
   platformRange:'~5.1.0',fileHashes,file:'chora-'+version+'.zip'};
 await pack(folder,release);
 writeFileSync(join(folder,'catalog.json'),JSON.stringify([release]));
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
 const target={...next,file:'chora-1.2.90.zip'};
 await pack(folder,release);
 await pack(folder,target,release);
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
 const report=await store.preview(store.choices[0]);
 assert.deepEqual(report.map(p=>p.blocked),[false,true,false,false,false]);
 assert.equal(report[1].status,'平台拒绝 403');
 assert.deepEqual(requests.map(p=>p.split('/').pop()),['inspect','preflight','inspect','preflight']);
 requests.length=0;
 await assert.rejects(store.change(store.choices[0],()=>{}),/组件升级预检被拒绝/);
 assert.deepEqual(requests.map(p=>p.split('/').pop()),['inspect','preflight','inspect','preflight']);
 assert.deepEqual(readdirSync(join(folder,'.chora-state')),[]);
 const again=await open();
 assert.equal(label(again,again.choices[1]),'一键回退 1.2.1');
});

test('新装预检四项依赖，仅识别应用归档，不创建智能体',async t=>{
 const {release,options}=await fixture(t);
 const names=[];
 const store=await openNative({...options,api:async(path,opts)=>{
   if(opts.method!=='POST')return options.api(path);
   if(path==='/api/market/preflight'){
     const request=JSON.parse(opts.body.get('request'));
     assert.equal(request.operation,'install');
     assert.equal(request.artifact.id,names.at(-1));
     return [{artifact:request.artifact,scope:{kind:'domain',domainId:options.domain},issues:[]}];
   }
   assert.equal(path,'/api/market/inspect');
   const p=release.products[[1,2,3,4,0][names.length]];
   names.push(p.id);
   return {root:{id:p.id,version:p.version}};
 }});
 const rows=await store.preview(store.choices[0]);
 assert.equal(names.length,5);
 assert(rows.every(p=>!p.blocked));
 assert.equal(rows[0].status,'绑定后预检');
 assert(rows.slice(1).every(p=>p.status==='预检通过'));
 assert.deepEqual(readdirSync(join(options.folder,'.chora-state')),[]);
});

test('替换归档后重新读取，不复用上一次核验结果',async t=>{
 const {release,options}=await fixture(t);
 const store=await openNative(options);
 release.products[4].version='2.0.0';
 await pack(options.folder,release);
 await assert.rejects(store.preview(store.choices[0]),/摘要不符/);
});
