import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ownerDigest,displayKey} from '../geo-agent/display-layout.mjs';
import {createDisplayRoute} from '../geo-agent/display-route.mjs';
const user={loginCode:'demo',domainId:'a',id:'x'};
const turn={kind:'user',firstTurn:true,hasContext:false,attachments:[],user,agentId:'agent',sessionId:'session',runId:'run',text:'画出服务站。'};
const plan={title:'服务站',sources:[{kind:'ontology',type:'sites'}]};
const digest=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
const item={aliases:[displayKey(turn.text)],plan,digest};
const options={domainId:'a',agentId:'agent',manifest:{version:1,owner:ownerDigest(user),entries:[item]}};
const route=createDisplayRoute(options);
const ref='session.run.12345678-123.'+digest;
const output={layout:true,direct:true,delivery:'[打开地图 ↗](/applications/app-test/map?sourceRef='+ref+')'};
test('仅允许按域、用户、智能体和纯文本首问匹配，带上下文、补充条件不执行',async()=>{
 for(const change of [{agentId:'other'},{user:{...user,id:'other'}},{user:{...user,domainId:'other'}},
    {text:turn.text+'发布'},{kind:'steer'},{firstTurn:false},{attachments:[{}]},{hasContext:true}]){
   assert.equal(await route({...turn,...change},()=>assert.fail('不得调用工具')),null);
 }
});
test('首问仅运行一次，拒绝跨轮引用、失效布局、缺少链接和未完成的读取',async()=>{
 let calls=0;
 const r=await route(turn,async cmd=>{calls++;assert.equal(cmd.command,'visual');return output});
 assert.equal(calls,1);
 assert.equal(r.reference,ref);
 for(const result of [{...output,delivery:output.delivery.replace('session.','old.')},{...output,warnings:['数据不足']},{...output,delivery:''}])
    await assert.rejects(route(turn,async()=>result));
 assert.throws(()=>createDisplayRoute({...options,manifest:{...options.manifest,entries:[item,item]}}));
 const c=new AbortController();
 c.abort();
 await assert.rejects(route({...turn,signal:c.signal},()=>assert.fail('已取消')),/abort/i);
});

import {serviceRoute} from '../geo-agent/display-bridge.mjs';
test('私有服务入口只接受当前身份的独立展示首问，取消和非法轮次不会发往服务',async()=>{
 const scoped=serviceRoute({...options,appId:'app-local',socketPath:'/unconnected/map.sock'});
 for(const change of [{firstTurn:false},{attachments:[{}]},{hasContext:true},{user:{...user,id:'y'}},
    {user:{...user,domainId:'z'}},{agentId:'different'},{text:'画出服务站并保存。'}])
   assert.equal(await scoped({...turn,...change}),null);
 await assert.rejects(scoped({...turn,runId:'a/b'}),/运行标识/);
 await assert.rejects(scoped({...turn,signal:AbortSignal.abort()}),{name:'AbortError'});
 assert.throws(()=>serviceRoute({...options,socketPath:'/test',appId:'app-a/other'}));
});
