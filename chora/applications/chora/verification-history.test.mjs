import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {businessContinuation,isolatedOrigin,analysisHistoryView,hiddenVerificationTurn,historyRun} from './result.mjs';
import {historyTurns,sessionPurpose} from './history-reader.mjs';

const evidence=readFileSync(new URL('../../../docs/verification/chora-cleanup-20261222/README.md',import.meta.url),'utf8');
const [id,...excluded]=[...evidence.matchAll(/`([0-9a-f-]{36})`/g)].map(m=>m[1]);
const session={id,agentId:'a'};
const records=runId=>['user','toolResult','assistant'].map(role=>({id:role+runId,runId,message:{role,content:'同文追问'}}));
const history=ids=>({session,messages:ids.flatMap(records),runs:ids.map((id,i)=>({id,createdAt:new Date(i*1000).toISOString(),
 status:'stopped',stopReason:'stop',answerMessageId:'assistant'+id}))});

test('只排除原会话中四轮实测，保留前后同文消息、附件引用和原数据',()=>{
 assert.equal(excluded.length,4);
 const all=history(['first','map',...excluded,'later']);
 const original=structuredClone(all);
 const visible=analysisHistoryView(all);
 assert.deepEqual(visible.messages,['first','map','later'].flatMap(records));
 assert.deepEqual(visible.runs.map(r=>r.id),['first','map','later']);
 assert.equal(historyRun(visible,id,'a'),'later');
 assert.equal(historyRun(analysisHistoryView(history(['first','map',...excluded])),id,'a'),'map');
 assert.deepEqual(all,original);
 for(const run of excluded)assert.equal(hiddenVerificationTurn('other',run),false);
 const other={...all,session:{id:'other'}};
 assert.equal(analysisHistoryView(other),other);
 assert.equal(hiddenVerificationTurn(id,undefined),false);
});
test('跨页按轮次过滤，保留业务问答顺序且不覆盖权限读取',async()=>{
 const api=async p=>p.includes('?')?history(['first','map',excluded[0]]):{...history([...excluded.slice(1),'later']),page:{olderCursor:'older'}};
 const signal=new AbortController().signal;
 const read=async all=>historyTurns(api,'/history',id,'a',signal,false,all);
 assert.deepEqual((await read(false)).map(t=>[t.run,t.turn]),[['later',3],['map',2],['first',1]]);
 assert.equal((await read(true)).length,7);
 assert.equal((await sessionPurpose(api,id,'a',signal,excluded)).analysis,0);
 await assert.rejects(historyTurns(api,'/history',id,'wrong',signal),/归属/);
});
const business=['0ad75680-b532-5c31-ba59-af57b32334a3','e69babba-121a-5086-a06d-f1c42a3a4062'];
test('独立续问只携带两份核验过的业务正文及选中地图，不带工具、链接和验证轮',()=>{
 const h=history([...business,...excluded,'later']);
 for(const m of h.messages)m.message.content=business.includes(m.runId)&&m.message.role!=='toolResult'?
   [{type:'thinking',text:'内部'},{type:'text',text:m.id+' [地图](https://example.com/)'}]:'排除';
 const copy=structuredClone(h),view={title:'地图一'};
 const text=businessContinuation(h,'a','同文追问',view);
 assert.ok(text.startsWith('同文追问\n'));
 assert.doesNotMatch(text,/内部|排除|example/);
 assert.deepEqual(JSON.parse(text.split('\n').at(-2)),{view,dialogue:business.map(r=>({question:'user'+r+' 地图',answer:'assistant'+r+' 地图'}))});
 assert.deepEqual(h,copy);
});
test('异会话、异智能体、缺失或重复业务轮和异常结束均禁止转入',()=>{
 assert.equal(isolatedOrigin(id),true);
 assert.equal(isolatedOrigin(id+'1'),false);
 const h=history(business);
 for(const bad of [history(business.slice(1)),history([...business,business[1]]),{...h,session:{...session,id:'other'}},
   {...h,messages:h.messages.slice(0,-1)},{...h,runs:h.runs.map(r=>({...r,status:'running'}))}])
   assert.throws(()=>businessContinuation(bad,'a','问',null));
 assert.throws(()=>businessContinuation(h,'wrong','问',null));
});
