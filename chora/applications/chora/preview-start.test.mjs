import test from 'node:test';
import assert from 'node:assert/strict';
import {previewStart,latestMap} from './preview-start.mjs';

const message={sessionId:'session',runId:'run'};
test('首图只接受所属会话、智能体和成功轮次，普通消息不会提前查询',()=>{
 const h={session:{id:'session',agentId:'agent',latestRun:{id:'run',status:'stopped'}},
   messages:[{runId:'run',message:{role:'toolResult',content:[{text:'ExploreReady'}]}}]};
 assert.equal(latestMap(h,'session','agent').runId,'run');
 assert.equal(latestMap(h,'other','agent'),undefined);
 assert.equal(latestMap(h,'session','other'),undefined);
 h.session.latestRun.status='running';
 assert.equal(latestMap(h,'session','agent'),undefined);
 h.session.latestRun.status='stopped';
 h.messages[0].message.role='user';
 assert.equal(latestMap(h,'session','agent'),undefined);
});
test('只有同一可见轮次能释放一次图片读取',async()=>{
 const start=previewStart(),signal=new AbortController().signal;
 let seen=0;
 start.prepare(message,signal,async(_,active,visible)=>{
   assert(!active.aborted);
   if(await visible)seen++;
   return seen;
 });
 assert.equal(start.take({...message,sessionId:'other'},signal),undefined);
 assert.equal(start.take({...message,runId:'other'},signal),undefined);
 assert.equal(seen,0);
 assert.equal(await start.take(message,signal),1);
 assert.equal(start.take(message,signal),undefined);
});
test('切换会话后撤销尚未释放的首图',async()=>{
 const start=previewStart(),controller=new AbortController();
 let released;
 start.prepare(message,controller.signal,async(_,signal,visible)=>{released=visible});
 controller.abort();
 assert.equal(await released,false);
 assert.equal(start.take(message,new AbortController().signal),undefined);
});

test('最新轮次的唯一附件仅作并行下载提示，拒绝跨会话、跨轮次、歧义和非法路径',()=>{
 const run={id:'r',sessionId:'s',status:'stopped'};
 const file={id:'f',sessionId:'s',runId:'r',path:'outputs/chora-explore-'+'a'.repeat(36)+'.json'};
 const hint=(artifacts,record=run)=>latestMap({
   session:{id:'s',agentId:'agent',latestRun:run},latestRun:{run:record,artifacts},
   messages:[{runId:'r',message:{role:'toolResult',content:[{text:'ExploreReady'}]}}]
 },'s','agent').artifact;
 assert.equal(hint([file]),'f');
 for(const change of [{sessionId:'external'},{runId:'other'},{id:'../x'},{path:'outputs/text'}])
   assert.equal(hint([{...file,...change}]),undefined);
 for(const invalid of [null,[file,file],{},[null]])assert.equal(hint(invalid),undefined);
 assert.equal(hint([file],{...run,id:'different'}),undefined);
 assert.equal(hint([file],{...run,sessionId:'different'}),undefined);
});
