// Offline verification only. Run after capturing the real requests, audits and browser results.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=new URL('../../artifacts/chora-p0-final/',import.meta.url);
const bytes=file=>readFileSync(new URL(file,root));
const read=file=>JSON.parse(bytes(file+'.json'));
const hash=file=>createHash('sha256').update(bytes(file)).digest('hex');
const samplePath='../../chora/evaluation/minimal-p0-v53';
const samples=read(samplePath);
const baseline=read('v53'),fixed=read('v55');
const ids=new Set(),runs=new Set(),versions=new Map();
const records=Array.from({length:33},(_,i)=>{
 const n=i+1;
 const a=read('audit'+n),q=read('question'+n),run=read('run'+n);
 const batch=n<=12?'original':n===13?'extra':n<=17?'informal':n<=29?'repeat':'variants';
 const sample=n<=12?i%4+1:n<=17?n-9:n<=29?(n-18)%4+1:n-25;
 const pkg=n<=17?baseline:fixed;
 assert.equal(q.message,samples[sample-1].question);
 assert.equal(a.sample,sample);
 assert.equal(q.id,baseline.id);
 assert.equal(q.checked.model,'deepseek-flash');
 assert.equal(a.bundle,pkg.digests['geo.cjs']);
 assert.equal(a.run,run.run);
 assert.equal(a.sid,run.sid);
 assert(!ids.has(run.sid)&&!runs.has(run.run));
 ids.add(run.sid);runs.add(run.run);
 if(!versions.has(a.bundle))versions.set(a.bundle,a.skill);
 assert.equal(versions.get(a.bundle),a.skill);
 const view=n>17||n===14?read('view'+n):undefined;
 if(view){
  assert(!view.error);
  assert.equal(view.alerts,0);
  assert.deepEqual(view.errors,[]);
  assert(view.selected);
 }
 if(n>17){
  assert.deepEqual(a.model,['deepseek-flash']);
  assert.equal(a.creates,1);
  assert.equal(a.failedTools,0);
  assert.deepEqual(a.issues,[]);
  const kind=(sample-1)%4;
  assert.equal(a.picks,a.totals.pump_demo_device*(kind===3?2:1));
  assert.equal(a.badPicks,0);
  assert.equal(a.badFilters,0);
  if(kind===1||kind===2)assert(a.filterChecks>0&&Number.isInteger(view.filtered));
  if(kind===3)assert.equal(a.tables.filter(t=>t.rank).length,2);
  assert.equal(view.reset,true);
  assert.equal(!!a.draft,sample===2||sample===4);
 }
 return {n,sample,batch,run:a.run,session:a.sid,tools:a.tools,creates:a.creates,failedTools:a.failedTools,
   ms:a.ms,tokens:a.tokens,html:a.sha,answer:run.answerHash,draft:a.draft,issues:a.issues,
   nodeCount:a.nodes?.length,tables:a.tables,control:a.control,picks:a.picks,badPicks:a.badPicks,
   filterChecks:a.filterChecks,badFilters:a.badFilters,view:view&&{selected:view.selected,counts:view.counts,
     filtered:view.filtered,reset:view.reset,screenshot:hash('picked-'+n+'.png')}};
});
assert.equal(new Set(versions.values()).size,2);
const summaries=Object.fromEntries(['original','informal','extra','repeat','variants'].map(key=>{
 const subset=records.filter(r=>r.batch===key);
 const sum=k=>subset.reduce((a,r)=>a+r[k],0);
 return [key,{runs:subset.length,html:subset.filter(r=>r.html).length,
  strict:subset.filter(r=>!r.issues.length).length,ms:sum('ms'),tools:sum('tools'),
  tokens:subset.every(r=>r.tokens!=null)?sum('tokens'):null}];
}));
const post=records.filter(r=>r.n>17);
const replay=read('replay'),previous=read('previous-replay');
assert.equal(previous.results.length,8);
assert(previous.results.every(item=>!item.issues.length));
assert.equal(replay.build,'artifacts/geo-agent/'+read('current').match[0]);
assert(read('current').results.every(item=>item.ok));
assert.equal(replay.results.length,8);
assert(replay.results.every(item=>!item.issues.length));
const report={date:'2026-12-14',domain:baseline.domain,agent:baseline.id,model:'deepseek-flash',
 modelVersion:'unknown',cost:'unknown',limits:{concurrent:1,automaticResubmissions:0,seconds:120,
 cancelAtTools:12,observedMax:Math.max(...records.map(r=>r.tools))},
 questions:samples,questionsHash:hash(samplePath+'.json'),versions:[baseline,fixed].map(p=>({
   build:p.build,files:p.digests,resolved:versions.get(p.digests['geo.cjs'])})),
 current:read('current'),deterministicReplay:replay,earlierReplay:previous,summaries,
 data:{...read('audit18').totals,alarms:read('audit18').alarms,independentOrders:read('audit18').unlinked},
 verified:{browser:post.length,draft:post.filter(a=>a.draft).length,
  picks:post.reduce((s,a)=>s+a.picks,0),filters:post.reduce((s,a)=>s+a.filterChecks,0)},
 notes:['原题三轮和口语四题均为独立单轮。编号 13 是测试脚本索引偏移多发的交班题，单列。',
 '严格校验要求预览链接、正确来源、明细、指定筛选和设备联动。明确做应用的两题还需回读私有草稿。交班两类工作量各按设备直连。',
 '14 使用详情卡，未通过表格检查。另行实点证明能查看告警泵的详情。15、17 到工具上限取消，轮询时第 17 次已执行 13 次。',
 '修复后每次都通过一条 create 生成，选用的可选组件有变化。遍历每台设备和每张业务明细，日期及部位同时核对无设备筛选与逐台筛选。',
 '首次浏览器批跑脚本的坐标变量覆盖来源标识，切换会话也发生路由竞争。保留 web*.json，修正脚本后从空白页逐个打开同一附件，结果见 view*.json，未重新提问。',
 '保存应用按钮单独实测，跳转到应用构建。模型返回的原工作区链接单独统计。403 为浏览器模拟的目录拒绝和提交拒绝。未发布或授权。'],
 projects:[1,18,21].map(n=>({n,...read('project'+n),image:hash('project-'+n+'.png')})),records};
console.log(JSON.stringify(report,null,2));
