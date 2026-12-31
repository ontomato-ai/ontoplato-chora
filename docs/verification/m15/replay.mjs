import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {lab,post,dq,domain} from './local.mjs';
import {marketBinding} from '../../../chora/portable/market-binding.mjs';
const side=process.argv[2];
const {domainId,api}=await domain(side);
const kit=readFileSync(join(lab,side+'.kit'),'utf8');
const {agentId,appId}=JSON.parse(readFileSync(join(kit,'installed.json')));
const settings=dq+'/model-settings';
const current=(await api(settings)).data;
const send=process.argv[3]==='send';
if(send&&!current.defaultModel){
 assert.equal(Object.keys(current.models??{}).length,0);
 assert.equal(Object.keys(current.connections??{}).length,0);
 await api(settings+'/save',post({connections:{fixture:{provider:'custom_openai',apiBase:'http://chora15-driver:8191/v1',apiKey:randomUUID()}},
   models:{fixture:{connection:'fixture',model:'chora15-fixture',type:'chat',maxRetries:0,timeoutSeconds:30,
    overrides:{capabilities:['toolUse']}}},defaultModel:'fixture',embeddingModel:null}));
}
const config=(await api(settings)).data;
assert.equal(config.defaultModel,'fixture');
assert.equal(config.models.fixture.connection,'fixture');
assert.equal(config.models.fixture.model,'chora15-fixture');
assert.equal(Object.keys(config.connections).length,1);
assert.equal(Object.keys(config.models).length,1);
assert.equal(config.connections.fixture.apiBase,'http://chora15-driver:8191/v1');
const sessions='/api/assistant/sessions';
const record=join(kit,'session.id');
if(!existsSync(record)&&send){
 const {session}=await api(sessions,{...post({agentId}),idempotencyKey:randomUUID()});
 writeFileSync(record,session.id,{flag:'wx'});
}
const {session}=await api(sessions+'/'+readFileSync(record,'utf8'));
const binding=await marketBinding(api,domainId,session.id);
assert.equal(binding.entry.app,appId);
const path=sessions+'/'+session.id;
console.log('session',session.id);
const previous=(await api(path)).session.latestRun?.id;
if(send){
 const message='M15验收，请在地图上展示模拟监测站的空间分布。';
 await api(path+'/runs',{...post({message}),idempotencyKey:randomUUID()});
}
for(let i=0;i<90;i++){
 const history=await api(path);
 const run=history.runs?.at(-1)??history.session.latestRun;

 const result=history.messages?.findLast(m=>m.message.role==='assistant'&&JSON.stringify(m.message.content).includes('地图已生成'));
 if(result&&result.runId===run?.id&&(!send||previous!==run.id)&&run.status==='stopped'){
   const snapshot=await api(path+'/runs/'+result.runId);
   assert(snapshot.messages.some(m=>m.message.role==='toolResult'&&!m.message.isError&&JSON.stringify(m.message.content).includes('ExploreReady')));
   const files=history.artifacts??snapshot.artifacts??[];
   assert(files.some(f=>/^outputs\/chora-explore-[a-f0-9-]+\.json$/.test(f.path)));
   console.log('replay',history.messages.length,result.runId,files.map(f=>f.path));
   break;
 }
 if(i===89||['failed','cancelled','completed'].includes(run?.status)||process.argv[3]!=='send'){
   console.log('run',run?.status,history.messages?.map(m=>[m.message.role,m.message.toolName,m.message.isError]));
   throw Error('未取得工具回执，请核对会话');
 }
 await delay(1000);
}
