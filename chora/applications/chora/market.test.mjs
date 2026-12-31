import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {promisify} from 'node:util';
import {execFile} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {marketBinding} from '../../portable/market-binding.mjs';
import {preloadMarketAgent,bindMarketAgent,skillFiles} from './market-agent.mjs';

const run=promisify(execFile);
const domainId='audit-east',id='app-test',agentId='22222222-2222-4222-8222-222222222222';
const path='/applications/'+id+'/workbench';
const skill={name:'chora-spatial',namespace:{kind:'domain',domainId}};
const binding={domainId,fileHashes:Object.fromEntries(skillFiles.map(f=>[f,createHash('sha256').update(f).digest('hex')]))};
function fixture(){
 const use={id:'workbench',pageKey:id+':workbench',panelId:id+'-panel-1',path,defaultAgent:{kind:'id',id:agentId}};
 const app={id,managed:true,panelUses:[use],delivery:{skills:[skill]}};
 const navigation=[{id,names:{'zh-CN':'地理 Chora'},entryPaths:[path]}];
 const actor={id:'user',domainId},session={id:'fixture',agentId,applicationId:id};
 const agent={id:agentId,enabled:true,skills:[],systemPrompt:'original'};
 let writes=0;
 async function api(url,{method='GET',body}={}){
   if(url.endsWith('/user/getCur'))return {data:actor};
   if(url.endsWith('/sessions/fixture'))return {session};
   if(url.endsWith('/applications?purpose=navigation'))return {data:navigation};
   if(url.endsWith('/catalogue/'+id))return {data:app};
   if(url.endsWith('agentTarget='+agentId))return {skills:[{skill}]};
   if(url.endsWith('/files'))return {files:skillFiles.map(path=>({path}))};
   if(url.includes('/file?path='))return {content:url.split('=').at(-1)};
   if(url.endsWith('/validate'))return null;
   if(url.endsWith('/'+agentId)){
     if(method==='PUT'){writes++;Object.assign(agent,body)}
     return structuredClone(agent);
   }
   throw Error('unexpected '+url);
 }
 return {api,actor,session,app,navigation,agent,writes:()=>writes};
}

test('运行时检查当前授权、会话、入口唯一性和可见的交付域',async()=>{
 const f=fixture(),resolve=()=>marketBinding(f.api,domainId,'fixture');
 delete f.app.delivery;
 assert.equal((await resolve()).entry.app,id);
 f.session.agentId='unrelated';
 await assert.rejects(resolve,/智能体/);
 f.session.agentId=agentId;
 f.navigation.push(f.navigation[0]);
 await assert.rejects(resolve,/唯一/);
 f.navigation.pop();
 f.app.delivery={skills:[]};
 await assert.rejects(resolve,/业务域/);
 f.navigation.length=0;
 await assert.rejects(resolve,/唯一/);
});

test('维护端只读、完整预载、幂等和摘要拒绝',async()=>{
 const f=fixture(),bind=apply=>bindMarketAgent(f.api,binding,id,agentId,{apply});
 assert.equal((await bind(false)).status,'needs-preload');
 assert.equal(f.writes(),0);
 assert.equal((await bind(true)).changed,true);
 assert.deepEqual(f.agent.skills,[{...skill,preload:true}]);
 assert.equal(f.agent.systemPrompt,'original');
 assert.equal((await bind(true)).changed,false);
 const bad={domainId,fileHashes:{...binding.fileHashes,'tiles.cjs':'stale'}};
 await assert.rejects(bindMarketAgent(f.api,bad,id,agentId,{apply:true}),/摘要/);
 f.agent.skills.push(skill);
 await assert.rejects(bind(true),/业务域/);
 assert.equal(f.writes(),1);
});

test('预检期间配置发生变化则取消写入',async()=>{
 const f=fixture();
 const api=(url,options)=>{
   if(url.endsWith('/validate'))f.agent.systemPrompt='edited';
   return f.api(url,options);
 };
 await assert.rejects(bindMarketAgent(api,binding,id,agentId,{apply:true}),/已变化/);
 assert.equal(f.writes(),0);
});

test('解包执行目标域 Skill，错误域在读取会话前停止',async t=>{
 const cwd=await mkdtemp(join(tmpdir(),'chora-test-'));
 t.after(()=>rm(cwd,{recursive:true,force:true}));
 const {stdout}=await run(process.execPath,['geo-agent/build.mjs','--market',domainId],{timeout:60000});
 const folder=stdout.trim();
 t.after(()=>rm(folder,{recursive:true,force:true}));
 await run('unzip',['-q',join(folder,'chora-spatial.zip')],{cwd});
 const f=fixture(),seen=[];
 const server=createServer(async(req,res)=>{
   seen.push(req.url);
   try{
     const payload=req.url.endsWith('/runs/current')?{run:{sessionId:'fixture',id:'current'},messages:[
       {runId:'current',message:{role:'user',content:'查看地图组件'}}]}:await f.api(req.url);
     res.end(JSON.stringify(payload));
   }catch{res.writeHead(404);res.end('{}')}
 });
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 t.after(()=>server.close());
 const url='http://127.0.0.1:'+server.address().port;
 const invoke=(file,verb)=>run(process.execPath,[join(cwd,'chora-spatial',file),verb],{cwd,timeout:30000,
   env:{PATH:process.env.PATH,ONTOMATO_TK:'fixture',ONTOMATO_WORKBENCH_URL:url,ONTOMATO_ONTOLOGY_URL:url,
     ONTOMATO_SESSION_ID:'fixture',ONTOMATO_RUN_ID:'current'}});
 assert.equal(JSON.parse((await invoke('tiles.cjs','components')).stdout).map,'ChoraMap');
 f.actor.domainId='audit-west';
 seen.length=0;
 await assert.rejects(invoke('tiles.cjs','components'),{code:1});
 await assert.rejects(invoke('geo.cjs','discover'),{code:1});
 assert.deepEqual(seen,['/user/getCur','/user/getCur']);
});

import {acceptsSelectors} from '../../portable/skill.mjs';
import {editorVersion} from '../../portable/editor-version.mjs';
test('市场编辑器支持比较选择器，未知预发布版本仍需核实',async()=>{
 const plan={nodes:[{component:'ChoraCategoryControl',config:{initialValue:'chosen'}}]};
 const accepts=version=>acceptsSelectors(async()=>({name:'chora-editor',version}),plan);
 assert.equal(await accepts(editorVersion),true);
 assert.equal(await accepts('2.18.1-unknown'),false);
 assert.equal(await accepts('1.0.2'),false);
});

test('应用安装前预载，托管目录隐藏交付信息时核对安装实例和业务域',async()=>{
 const f=fixture(),scope=skill.namespace;
 delete f.app.delivery;
 const installed={scope,instanceId:'instance',products:[{kind:'SKILL',id:skill.name}]};
 const inputs={a:{inputType:'AGENT',scope,id:agentId},s:{inputType:'PACKAGE',scope,id:skill.name,installationId:'instance'}};
 const api=url=>url==='/api/market/installations'?{installations:[installed,{scope,inputs,products:[{kind:'APPLICATION',id}]}]}:f.api(url);
 assert.equal((await preloadMarketAgent(f.api,binding,agentId,{apply:true})).changed,true);
 const verify=()=>bindMarketAgent(api,binding,id,agentId);
 assert.equal((await verify()).status,'ready');
 installed.scope={...scope,domainId:'other'};
 await assert.rejects(verify,/技能安装记录/);
 installed.scope=scope;
 inputs.s.installationId='other';
 await assert.rejects(verify,/技能安装记录/);
 inputs.a.id='other';
 await assert.rejects(verify,/智能体安装输入/);
 assert.equal(f.writes(),1);
});
