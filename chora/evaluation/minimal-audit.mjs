// Validate captured runs offline. A saved draft without a delivered chat link is not a successful response.
import {readFileSync,existsSync} from 'node:fs';
import {choraComponent} from '../package/dist/chora.mjs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=new URL('../../artifacts/chora-minimal/',import.meta.url);
const bytes=name=>readFileSync(new URL(name,root));
const load=name=>JSON.parse(bytes(name+'.json'));
const sha=name=>createHash('sha256').update(bytes(name)).digest('hex');
const cases=load('../../chora/evaluation/spatial-p0-v1');
const baseline=load('../../docs/verification/spatial-stability-20261213');
const packages=['installed-package-IabBGf','installed-package-ZJAIOz','installed-package-TKwxOD','installed'].map(file=>{
 const {domain,build,digests,id,skills}=load(file);
 assert(process.env.CHORA_AUDIT_DOMAIN);
  assert.equal(domain,process.env.CHORA_AUDIT_DOMAIN);
 assert(['chora-spatial','carto-spatial'].includes(skills[0]));
 for(const [key,hash] of Object.entries(digests))assert.equal(sha('../../'+build+'/'+skills[0]+'/'+key),hash);
 return {domain,build,digests,id};
});
const [site,visit,order,defect]=['device','inspection','order','defect'].map(s=>'pump_demo_'+s);
const expected=[[site],[site,order],[site,defect],[site,visit],[site,order],[site,visit,order]];
function actual(n){
 const [q,r,a]=['question','run','audit'].map(k=>load(k+n));
 const version=packages[n<=6?0:n<=12?1:2];
 const test=cases[q.sample-1];
 assert.equal(q.message,test.question);
 assert.equal(q.checked.bundle,version.digests['geo.cjs']);
 assert.equal(q.id,version.id);
 assert.equal(a.run,r.run);
 assert.equal(a.sid,r.sid);
 assert(!a.ops.some(o=>o.op==='publish'));
 const result={n,question:test.id,chat:a.chat,run:r.run,model:r.model,build:version.build,
  elapsedMs:Date.parse(r.finished)-Date.parse(r.created),toolCalls:r.tools.length,usage:r.metrics,
  delivered:!!a.draft,saveReceipt:a.ops.some(o=>o.saved),usedPick:a.ops.some(o=>o.pick),
  errors:load('trace'+n).tools.filter(t=>t.error).map(t=>t.reason??'unknown')};
 if(!a.draft){
  assert.equal(r.outputs.length,0);
  result.failure='达到本次测试工具调用上限，没有交付链接';
  return result;
 }
 assert(a.matching&&a.visibility==='private'&&a.sources.every(s=>s.equal)&&a.total===a.expected);
 assert.deepEqual(a.mismatches,[]);
 const sources=a.sources.map(s=>s.type);
 assert.deepEqual([...sources].sort(),[...expected[q.sample-1]].sort());
 const web=existsSync(new URL('web'+n+'.json',root))?load('web'+n):null;
 if(n>12)assert(web.ok&&web.reset&&web.direct);
 return {...result,draft:a.draft,sources,definitionHash:a.hash,widgets:load('definition'+n).nodes.map(x=>x.component),
  browser:web?.ok?'通过':web?.failure??'未执行',selection:web?.selection,day:web?.date};
}
const runs=Array.from({length:16},(_,i)=>actual(i+1));
assert.equal(new Set(runs.map(r=>r.chat)).size,runs.length);
function replay(test){
 const n=test.id+100;
 const [a,p,w]=['audit','definition','web'].map(k=>load(k+n));
 assert.equal(a.sample,test.id);
 assert.equal(runs[a.original-1].question,test.id);
 assert(a.private&&a.matching&&w.direct&&w.ok&&w.reset);
 assert.equal(w.visibleCandidates,a.picks);
 assert.equal(w.selection.count,w.selection.expected);
 assert.deepEqual(a.ports,expected[test.id-1]);
 assert.deepEqual(p.sources.map(s=>s.type),a.ports);
 assert.deepEqual(Object.keys(a.counts),a.ports);
 assert.equal(p.nodes.length,new Set(p.nodes.map(m=>JSON.stringify([m.component,m.source,m.config.dimension]))).size);
 if(test.id===1){
  assert.deepEqual(a.components.map(choraComponent),['ChoraFormula','ChoraPie','ChoraTable']);
  assert.equal(p.relations.length,0);
  assert(w.layerCounts.some(s=>s.endsWith('\n'+a.alarms)));
 }else assert(w.date.count===w.date.expected&&a.days>0);
 if(test.id===3)assert(w.partOnly.count===w.partOnly.expected&&w.part.count===w.part.expected);
 if(test.id===4)assert(w.empty.count===0&&a.day);
 if(test.id===6)assert(w.inspection.count===w.inspection.expected&&new Set(a.ranks).size===2);
 const screenshot='web'+n+'-map.png';
 const previous=baseline.results.filter(r=>r.n<=18&&r.sample===test.id);
 return {...a,scene:test.scene,previousSourceCounts:previous.map(r=>r.sources.length),
   previousNodeCounts:previous.map(r=>r.components.length),browser:w,screenshot:'artifacts/chora-minimal/'+screenshot,sha256:sha(screenshot)};
}
const replays=cases.map(replay);
const summary={
 attempts:runs.length,delivered:runs.filter(r=>r.delivered).length,
 noLink:runs.filter(r=>!r.delivered).map(r=>r.n),savedWithoutLink:runs.filter(r=>!r.delivered&&r.saveReceipt).map(r=>r.n),
 lastFourBrowser:runs.slice(-4).filter(r=>r.browser==='通过').length,
 replayDevices:replays.reduce((sum,x)=>sum+x.picks,0),replayDays:replays.reduce((sum,x)=>sum+x.days,0),
 replayBrowser:replays.filter(r=>r.browser.ok).length
};
const layouts=load('layout/checks');
assert.deepEqual(layouts.errors,[]);
console.log(JSON.stringify({date:'2026-12-14',summary,
 scope:'园区域现有同一智能体，16 次单轮真实提问。前两组各 6 次，最后一组复测第 1、2、3、5 题。最多 12 次工具执行，到限主动停止。原回答、未交付和旧校验失败保留。模型精确版本和费用 unknown。',
 notes:'第 7 次缺少旧验证要求的图层数量控件，第 12 次缺少旧验证要求的双排行，两次不计为浏览器通过。最终包只改精简详情展示，回放原问句并用选择清单全部候选生成另存的私有草稿，不计入模型成功数。比较组件数按 nodes 数量，不含图层、布局及地图控件。旧样本和本次数据量不同。',
 verification:'真实会话核对所引用的附件、本体行、投影定义及每台设备的目标明细。最终回放由本机 replay.mjs、replay-ui.mjs 核对所有使用来源的投影读取端口、逐设备计数与明细主键、按日筛选和 Edge 实点。纯地图、双图与移动回归使用项目合成数据。',
 cases,packages,runs,replays,layoutTests:layouts},null,2));
