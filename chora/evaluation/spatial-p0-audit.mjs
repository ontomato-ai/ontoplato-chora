// Offline verification of the recorded P0 run. No login or model requests.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=new URL('../../artifacts/chora-p0/',import.meta.url);
const read=file=>readFileSync(new URL(file,root));
const load=file=>JSON.parse(read(file+'.json'));
const sha=file=>createHash('sha256').update(read(file)).digest('hex');
const cases=load('../../chora/evaluation/spatial-p0-v1');
const packages=['installed-package-miGcZL','installed-package-QoUaSo','installed'].map(key=>{
  const {domain,id,build,digests}=load(key);
  assert(process.env.CHORA_AUDIT_DOMAIN);
  assert.equal(domain,process.env.CHORA_AUDIT_DOMAIN);
  for(const [file,hash] of Object.entries(digests))assert.equal(sha('../../'+build+'/chora-spatial/'+file),hash);
  return {domain,id,build,digests};
});
function interaction(n,audit){
  const web=load('web'+n),replay=load('replay'+n);
  assert(web.direct&&web.ok&&web.reset&&!web.alerts&&!web.errors.length);
  assert.equal(web.visibleCandidates,audit.totals.pump_demo_device);
  assert.equal(web.selection.count,web.selection.expected);
  assert.equal(web.before[audit.table],audit.expected);
  if(audit.sample===1)assert(web.layerCounts.some(x=>x.endsWith('\n'+audit.alarms)));
  else assert(web.date&&web.date.count===web.date.expected);
  if(audit.sample===3)assert(web.part.count===web.part.expected&&web.partOnly.count===web.partOnly.expected);
  if(audit.sample===4)assert(audit.day&&web.empty.count===0);
  if(audit.sample===6){
    assert.equal(audit.reportChecks,web.visibleCandidates);
    assert.equal(web.inspection.count,web.inspection.expected);
    assert.equal(new Set(audit.ranks).size,2);
  }
  assert.equal(replay.bundle,packages.at(-1).digests['geo.cjs']);
  assert(replay.sameExceptRankTitles&&replay.allTableCountMismatches===0);
  const screenshot='web'+n+'-selected.png';
  return {web,replay,screenshot:{file:'artifacts/chora-p0/'+screenshot,sha256:sha(screenshot)}};
}
function evidence(n){
  const [q,r,a]=['question','run','audit'].map(k=>load(k+n));
  const pkg=packages[n<=4?0:n<10?1:2];
  assert.equal(q.checked.bundle,pkg.digests['geo.cjs']);
  assert.equal(q.id,pkg.id);
  assert.equal(q.message,cases[q.sample-1].question);
  assert.equal(q.sample,a.sample);
  assert.equal(r.sid,a.sid);
  assert.equal(r.run,a.run);
  assert(!a.ops.some(o=>o.op==='publish'));
  const dataVerified=Boolean(a.draft&&a.visibility==='private'&&a.matching&&a.sources.every(s=>s.equal)
    &&a.total===a.expected&&a.mismatches?.length===0);
  const result={n,sample:q.sample,scene:cases[q.sample-1].scene,question:q.message,build:pkg.build,
    chat:a.chat,run:r.run,model:r.model,modelVersion:r.version,cost:r.cost,usage:r.metrics,answerHash:r.answerHash,
    elapsedMs:Date.parse(r.finished)-Date.parse(r.created),toolCalls:r.tools.length,artifacts:r.files.length,
    dataVerified,draft:a.draft??null,projection:a.pid,visibility:a.visibility,matching:a.matching,
    definitionHash:a.hash,htmlHash:a.sha,sources:a.sources,expected:a.expected,observed:a.total,mismatches:a.mismatches};
  if(n===2)result.issue='预览和草稿声明不同，点选只沿巡检关联，漏独立工单';
  if(n===3)result.issue='缺陷与设备无已登记关系，等待超时后取消，未交付链接。用量缺失。';
  if(n<=4)return result;
  assert(dataVerified);
  assert.deepEqual(a.ops.map(o=>o.op),['discover','create']);
  assert(!a.ops.some(o=>o.err)&&a.ops[1].draft&&a.ops[1].saved);
  assert.equal(r.files.length,1);
  return {...result,...interaction(n,a)};
}
const runs=Array.from({length:10},(_,i)=>evidence(i+1));
assert.equal(new Set(runs.map(r=>r.chat)).size,runs.length);
const before=runs.slice(0,4),after=runs.slice(4);
assert.deepEqual(before.map(r=>r.question),after.slice(0,4).map(r=>r.question));
assert.deepEqual(before.map(r=>r.dataVerified),[true,false,false,true]);
const times=after.map(r=>r.elapsedMs).sort((a,b)=>a-b);
const summary={date:'2026-12-13',scope:'仅园区域现有智能体，同一 admin1，单并发，10 个独立会话。未发布或授权。首轮仅核对数据和草稿。后六轮另做浏览器交互与最终版本回放。',
  method:'核对答复实际引用的 HTML、对应草稿和本体来源行，按设备逐台比较目标表的完整记录。浏览器实点样本设备。回放为原参数运行新编排代码，核对全部设备各表行数，不计作新的真实会话。',
  beforePassed:before.filter(r=>r.dataVerified).length,pairedAfterPassed:after.slice(0,4).filter(r=>r.dataVerified).length,
  afterPassed:after.filter(r=>r.web.ok).length,afterToolCalls:after.map(r=>r.toolCalls),
  generationMs:{min:times[0],median:(times[2]+times[3])/2,max:times.at(-1)},
  replayDeviceCases:after.reduce((sum,r)=>sum+r.replay.deviceCount,0),packages,runs};
console.log(JSON.stringify(summary,null,2));
