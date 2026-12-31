// Offline evidence audit. Never submits a question, deploys a package or writes an application.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=new URL('../../',import.meta.url);
const file=path=>readFile(new URL(path,root));
const hash=async path=>createHash('sha256').update(await file(path)).digest('hex');
const evidence='artifacts/chora-focus/';
const get=async name=>JSON.parse(await file(evidence+name+'.json'));
const resolved=await get('resolved');
assert.equal(resolved.length,8);
assert(resolved.every(r=>/^[a-f0-9]{64}$/.test(r.digest)));
assert.equal(new Set(resolved.slice(0,2).map(r=>r.digest)).size,1);
assert.equal(new Set(resolved.slice(2).map(r=>r.digest)).size,1);
assert.notEqual(resolved[0].digest,resolved[2].digest);
const [before,after,installed,old,claims,previousArea,previousObject]=await Promise.all([
 'before','after','installed','../chora-v5/trial','claims','traceold5','traceold8'
].map(get));
assert.deepEqual(before.messages,after.messages);
assert.deepEqual(before.messages.slice(0,2),[old.messages[4],old.messages[7]]);
for(const config of [before,after]){
 assert.equal(config.id,installed.id);
 assert.equal(config.model,before.model);
 assert.equal(config.promptHash,installed.promptHash);
 assert.equal(config.domain,installed.domain);
 assert.equal(config.concurrency,1);
 assert.equal(config.retry,0);
 assert.equal(Object.keys(config.digests).length,7);
 for(const [path,digest] of Object.entries(config.digests))
   assert.equal(await hash(config.build+'/chora-spatial/'+path),digest);
}
assert.deepEqual(installed.digests,after.digests);
const finalCheck=await get('current');
assert.deepEqual(finalCheck.digests,after.digests);
assert(finalCheck.systemMatch&&finalCheck.agentEnabled&&finalCheck.preloaded);
assert.equal(finalCheck.id,after.id);
const changed=Object.keys(before.digests).filter(k=>before.digests[k]!==after.digests[k]).sort();
assert.deepEqual(changed,['SKILL.md','geo.cjs']);
function summarize(rows){
 return {sessions:rows.length,delivered:rows.filter(r=>r.delivered).length,
  firstCreate:rows.filter(r=>r.firstCreate).length,correctScope:rows.filter(r=>r.scope.correct).length,
  browserChecks:rows.filter(r=>r.browser.pass).length,toolCalls:rows.reduce((n,r)=>n+r.tools.length,0),
  totalMs:rows.reduce((n,r)=>n+r.elapsedMs,0),writeReceipts:rows.flatMap(r=>r.tools.filter(t=>t.write)).length};
}
async function inspect(i){
 const config=i<=2?before:after;
 const [q,r,tools,scope,browser]=await Promise.all(['ref','run','trace','audit','browser'].map(k=>get(k+i)));
 const claim=claims.find(c=>c.i===i);
 assert.equal(resolved[i-1].runId,r.run);
 assert.equal(q.id,config.id);assert.equal(q.sid,r.sid);assert.equal(q.digest,config.digests['geo.cjs']);
 assert.equal(q.message,config.messages[i-1]);
 assert.deepEqual(r.models,[config.model]);
 assert.equal(r.cancelled,false);assert.equal(r.stop,'stop');
 assert.equal(r.ops.length,tools.length);
 assert(tools.every(t=>!t.write&&!['save','publish'].includes(t.kind)));
 const creates=tools.filter(t=>t.kind==='create');
 const delivered=claim.link&&r.files.length===1&&r.files[0].linked&&browser.opened&&scope.delivered;
 const firstCreate=delivered&&creates.length===1&&creates[0].created&&!creates[0].error;
 const scene=i%2?'regions':'object';
 assert(Object.values(scope.checks).every(Boolean));
 assert.equal(browser.alerts,0);
 if(scene==='regions'){
   assert.equal(browser.mode,'compare');
   assert.deepEqual(browser.selections,[[true,false],[false,true]]);
   assert.equal(scope.notes.length,2);
   const order=scope.notes.map(a=>q.message.indexOf(a.name.split('（')[0]));
   assert(order[0]>=0&&order[0]<order[1]);
 }else{
   assert.equal(browser.rows,1);
   if(i>2)assert.equal(browser.active,scope.notes[0].id);
 }
 if(i>2)assert(delivered&&browser.pass&&scope.correct);
 const ref='http://127.0.0.1:3000/#/agents/chat?agentId='+q.id+'&sessionId='+q.sid;
 return {i,scene,message:q.message,ref,runId:r.run,model:r.models[0],systemPrompt:q.prompt,
  skillDigest:resolved[i-1].digest,startedAt:resolved[i-1].start,finishedAt:resolved[i-1].end,
  finish:r.stop,elapsedMs:r.elapsed,usage:r.usage,answerHash:r.hash,artifactId:r.files[0].id,
  screenshot:await hash(evidence+'view'+i+'.png'),tools,createArguments:claim.keys,delivered,firstCreate,
  scope,browser};
}
const runs=await Promise.all(before.messages.map((_,i)=>inspect(i+1)));
assert.equal(new Set(runs.map(r=>r.ref)).size,runs.length);
assert.equal(new Set(runs.map(r=>r.systemPrompt)).size,1);
for(const i of [2,3,6,7])assert.equal(runs[i].message,runs[i%2].message);
assert.deepEqual(runs[2].scope.notes,runs[4].scope.notes.toReversed());
assert.notEqual(runs[3].scope.notes[0].id,runs[5].scope.notes[0].id);
const fixed=runs.slice(2);
const summary={baseline:summarize(runs.slice(0,2)),fixed:summarize(fixed),
 regions:summarize(fixed.filter(r=>r.scene==='regions')),object:summarize(fixed.filter(r=>r.scene==='object'))};
const report={date:'2026-12-14',environment:'本机园区泵组演示域',agent:installed.id,model:after.model,
 version:'unknown',cost:'unknown',concurrency:after.concurrency,submissionRetries:after.retry,
 toolCancel:after.cancelAfterTools,timeoutMs:after.timeout,summary,previous:{region:previousArea,object:previousObject},
 baseline:before.build,release:after.build,installed,finalCheck,changed,runs,notes:[
 '同一智能体、同一模型标识及系统提示摘要，每次新建会话。修复前各问一次，修复后每题原问两次和改写一次。没有输入工具参数或手工指定布局配置。',
 '交付以回答中的实际附件可在会话内打开为准。首次创建要求仅一次 create 并成功。失败后在原会话内改正仍可完成自主交付。',
 '数据以同域当前身份读取的设备记录为依据。按演示矩形边界独立核对两侧设备及告警主键集合，交换区域顺序，并分别圈选及清除。单对象核对唯一编号、位置、属性行及页面对象标识。',
 '基线第 2 次的属性卡正文未单列编号，严格浏览器断言失败。页面标题有编号，卡片用设备名称作标题。保留原失败及截图。',
 '第 8 次第一次提交混入 scope，被拒绝后自主去掉该字段。只在测试会话核对写入回执，不代表全平台审计。',
 '样本不能估计跨域、任意问法或长期稳定性。地图聚焦只负责展示，预览附件仍可包含当前身份可读的整份数据。'
]};
const path='docs/verification/chora-focus-20261214.json';
if(process.argv.includes('--write'))await writeFile(new URL(path,root),JSON.stringify(report,null,2)+'\n');
else assert.deepEqual(report,JSON.parse(await file(path)));
console.log(summary);
