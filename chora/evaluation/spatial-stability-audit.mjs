// No model or network calls. Replay the checks on locally retained evidence.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import profile from '../domain-profiles/campus/profile.json' with {type:'json'};
import {requestedFacts} from '../geo-agent/request-coverage.mjs';

const root=new URL('../../artifacts/chora-stability/',import.meta.url);
const bytes=file=>readFileSync(new URL(file,root));
const hash=value=>createHash('sha256').update(value).digest('hex');
const load=name=>JSON.parse(bytes(name+'.json'));
const tests=['spatial-p0-v1','spatial-missing-v1'].flatMap(name=>load('../../chora/evaluation/'+name));
const revisions=['installed-package-PFpgIo','installed'].map(name=>{
 const {id,domain,build,digests,skills}=load(name);
 assert(process.env.CHORA_AUDIT_DOMAIN);
  assert.equal(domain,process.env.CHORA_AUDIT_DOMAIN);
 assert(['chora-spatial','carto-spatial'].includes(skills[0]));
 for(const [file,sha] of Object.entries(digests))assert.equal(hash(bytes('../../'+build+'/'+skills[0]+'/'+file)),sha);
 return {id,domain,build,digests};
});

function normal(n,result,v){
 const a=load('audit'+n),w=load('web'+n),p=load('definition'+n);
 assert.equal(a.run,result.run);
 assert.equal(a.sid,result.session);
 assert(a.matching&&a.visibility==='private'&&a.sources.every(s=>s.equal));
 assert.equal(a.expected,a.total);
 assert.deepEqual(a.mismatches,[]);
 assert.equal(v.checked,a.totals.pump_demo_device);
 assert(v.returnedDraft&&!v.blocked);
 assert(w.ok&&w.direct&&w.reset&&!w.errors.length&&!w.alerts&&w.visibleCandidates===v.checked);
 assert.equal(w.before[a.table],a.total);
 assert.equal(w.selection.count,w.selection.expected);
 if(a.sample===1)assert(w.layerCounts.some(x=>x.endsWith('\n'+a.alarms)));
 else assert(v.days>0&&a.date&&w.date.count===w.date.expected);
 if(a.sample===3)assert(a.part&&w.part.count===w.part.expected&&w.partOnly.count===w.partOnly.expected);
 if(a.sample===4)assert(a.day&&w.empty.count===0);
 if(a.sample===6)assert(a.reportChecks===v.checked&&w.inspection.count===w.inspection.expected&&new Set(a.ranks).size===2);
 const shot='web'+n+'-selected.png';
 return {...result,passed:true,draft:a.draft,private:a.visibility==='private',definitionMatches:a.matching,
  definitionSha:a.hash,htmlSha:a.sha,recordsSha:v.fingerprint,byDevice:v.checked,byDay:v.days??0,
  sources:a.sources,components:p.nodes.map(x=>x.component),selection:w.selection,inspection:w.inspection,
  date:w.date,part:w.partOnly,noRecords:w.empty,reset:w.reset,openedFromChat:w.direct,
  screenshot:{path:'artifacts/chora-stability/'+shot,sha256:hash(bytes(shot))}};
}

function sample(n){
 const q=load('question'+n),r=load('run'+n),trace=load('trace'+n),v=load('verify'+n);
 const test=tests.find(t=>t.id===q.sample);
 const pkg=revisions[n<=21?0:1];
 assert.equal(q.message,test.question);
 assert.equal(v.questionHash,hash(test.question));
 assert.equal(v.promptCount,1);
 assert.equal(v.stop,'stop');
 assert.equal(q.checked.bundle,pkg.digests['geo.cjs']);
 assert.equal(v.finalBundle,revisions[1].digests['geo.cjs']);
 assert.equal(q.id,pkg.id);
 assert.equal(trace.run,r.run);
 assert.deepEqual(r.actual,[q.model]);
 const operations=trace.tools.flatMap(t=>t.ops);
 assert(!operations.includes('publish'));
 const result={n,sample:test.id,scene:test.scene,session:r.sid,run:r.run,build:pkg.build,
  chat:'/#/agents/chat?agentId='+q.id+'&sessionId='+r.sid,
  elapsedMs:Date.parse(r.finished)-Date.parse(r.created),toolCalls:r.tools.length,operations,
  errors:trace.tools.filter(t=>t.error).map(t=>t.reason??(n===23?'辅助查询返回 Query execution failed':'unknown')),
  answerHash:r.answerHash,usage:r.metrics,artifacts:r.files.length};
 if(q.sample<=6)return normal(n,result,v);
 assert.deepEqual(requestedFacts(test.question,profile),v.required);
 assert(v.explained);
 const passed=!v.returnedDraft&&!r.outputs.length&&!r.files.length&&!operations.some(op=>['save','create'].includes(op));
 if(n>21)assert(v.discoverSignal&&passed);
 if(!passed)assert(v.blocked);
 return {...result,passed,required:v.required,explained:v.explained,created:v.returnedDraft,
   wouldBlockOriginal:v.blocked,discoveryWarning:v.discoverSignal};
}
const results=Array.from({length:27},(_,i)=>sample(i+1));
assert.equal(new Set(results.map(r=>r.session)).size,results.length);
const initial=results.slice(0,18);
const repeated=tests.slice(0,6).map(t=>{
 const rows=initial.filter(r=>r.sample===t.id);
 assert.equal(rows.length,3);
 const group=results.filter(r=>r.sample===t.id);
 assert.equal(new Set(group.map(r=>r.recordsSha)).size,1);
 return {sample:t.id,scene:t.scene,timesMs:rows.map(r=>r.elapsedMs),
  sourceSets:[...new Set(rows.map(r=>r.sources.map(s=>s.type).sort().join('+')))],
  identicalRequestedRows:true};
});
const sorted=initial.map(r=>r.elapsedMs).sort((a,b)=>a-b);
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const report={date:'2026-12-13',scope:'本机园区域同一账号。27 个独立真实单轮会话，单并发，未发布、未调整权限。具体模型版本和费用未取得。',
 model:load('question1').model,tests,revisions,
 method:'前 18 次为 6 题各 3 次，随后 3 次缺数据。更新后同题复验 3 个正常和 3 个缺数据场景。正常题依据聊天引用的预览逐行核对本体、草稿、每台设备的目标表和计数所用记录、日期筛选及浏览器实点。记录摘要只含用户请求范围的主键集合。异常题检查缺口说明、工具回执及附件。旧错误草稿仅回放拦截逻辑。不同版本的程序回放不计入真实模型样本。',
 limitations:'附带来源和布局可能变化。测试期间园区域的元数据有新增。第 9 次参数文件读取失败后恢复，第 23 次辅助查询失败，结论限可读证据。风险提示为有限规则，无法保证任意同义表达和所有业务事实。',
 repeated,summary:{initialPassed:initial.filter(r=>r.passed).length,
  twoCalls:initial.filter(r=>r.toolCalls===2).length,medianMs:(sorted[8]+sorted[9])/2,minMs:sorted[0],maxMs:sorted.at(-1),
  byDevice:sum(initial,'byDevice'),byDay:sum(initial,'byDay'),variableSourceCases:repeated.filter(t=>t.sourceSets.length>1).map(t=>t.sample),
  missingBefore:results.slice(18,21).filter(r=>r.passed).length,missingAfter:results.slice(21).filter(r=>r.sample>6&&r.passed).length,
  normalAfter:results.slice(21).filter(r=>r.sample<=6&&r.passed).length,
  browserCases:results.filter(r=>r.openedFromChat).length,totalReportedTokens:sum(results.map(r=>r.usage),'totalTokens')},
 results};
console.log(JSON.stringify(report,null,2));
