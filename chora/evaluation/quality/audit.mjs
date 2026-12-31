// Replay saved evidence only. A known failure is never a passing release check.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

export function loadEvidence(){
  const questions=readFileSync(new URL('questions.json',import.meta.url));
  const file=process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href&&process.argv[2];
  const evidence=JSON.parse(readFileSync(file||new URL('../../../docs/verification/quality-trace-20261213.json',import.meta.url)));
  assert.equal(createHash('sha256').update(questions).digest('hex'),evidence.questionFileSha256);
  return {evidence,questions:JSON.parse(questions)};
}

function reconcile({facts,inputs}){
  assert.equal(facts.unequal,0);
  assert.equal(facts.distinct,facts.size);
  assert.equal(facts.summary.reduce((n,[,count])=>n+count,0),facts.size);
  assert(inputs.every(d=>!d.truncated&&d.receipt&&d.classes.length===1&&d.classes[0]==='pump_demo_defect'));
  assert.equal(new Set(inputs.map(d=>d.receipt)).size,inputs.length);
  assert.deepEqual(inputs.map(d=>d.rows),[facts.summary.length,facts.size]);
}
function checkClick(ui,facts){
  assert.deepEqual(ui.before,[facts.summary.length,facts.size]);
  assert.deepEqual(ui.after,[1,Math.max(...facts.summary.map(s=>s[1]))]);
  assert.deepEqual(ui.reset,ui.before);
}
function failure(row){
  const a=row.assessment;
  switch(a.stage){
    case 'availability': return a.outcome==='insufficient-data-disclosed'&&!row.inputs.length?null:'missing-data';
    case 'definition': return !a.approvedDefinition&&a.offeredAsResult?'unconfirmed-definition':null;
    case 'authorization': return a.evidencedDomains<a.requestedDomains&&a.offeredAsResult?'unverified-scope':null;
    case 'composition': {
      reconcile(row);
      const spec=row.plan?.series?.seriesrank0;
      const paths=row.plan?.links??[];
      if(spec?.measure!=='defect_count'||spec.operation!=='VALUE'||spec.dimension!=='part_id'||
         spec.detail?.key!=='defect_id'||spec.detail.dimension!=='part_id'||spec.detail.source!=='d1'||
         !['table1','table2'].every(target=>paths.some(p=>p.from==='rank0.selection'&&p.to===target+'.selectedCategories')))
        return 'missing-link';
      return null;
    }
    default: throw Error('Unknown assessment stage');
  }
}

export function audit({evidence:e,questions}){
  assert.equal(e.cases.length,Object.keys(questions).length);
  assert.equal(new Set(e.cases.map(r=>r.session)).size,e.cases.length);
  assert.equal(new Set(e.cases.map(r=>r.case)).size,e.cases.length);
  const findings=[];
  for(const r of e.cases){
    assert.equal(r.question,questions[r.case]);
    assert.equal(r.turns,1);
    assert.equal(r.stop,'stop');
    assert(r.calls.length&&r.calls.every(x=>x.model===e.protocol.model));
    assert.equal(Date.parse(r.finished)-Date.parse(r.created),r.ms);
    if(r.assessment.stage==='composition'){
      const hints=Object.values(r.toolStageHints).flat();
      assert(hints.some(([,terms,outcome])=>terms.includes('schema')&&outcome==='success'));
    }
    const reason=failure(r);
    if(reason)findings.push({case:r.case,run:r.run,reason});
  }
  const original=e.cases.find(r=>r.case==='trace'),fresh=e.cases.find(r=>r.case==='repeat');
  assert.equal(original.question,fresh.question);
  assert.notEqual(original.inputs[0].producer,fresh.inputs[0].producer);
  assert.deepEqual(original.facts.summary,fresh.facts.summary);
  checkClick(e.initialReplay,original.facts);
  checkClick(e.freshBrowser,fresh.facts);
  checkClick(e.draft.ui,fresh.facts);
  assert.equal(e.draft.verified.length,fresh.inputs.length);
  for(const d of fresh.inputs)assert(e.draft.verified.some(v=>v.receipt===d.receipt&&v.rows===d.rows&&v.identical));
  assert.equal(e.draft.commit,e.publication.commit);
  assert.equal(e.draft.appId,e.publication.appId);
  assert.equal(e.permissions.grantsForAppOrNewMetrics,0);
  assert.equal(e.approval.length,e.draft.verified.length);
  for(const v of e.draft.verified){
    const check=e.approval.find(x=>x.id===v.id);
    assert(check);
    if(check.outcome!=='success')findings.push({case:'approval',reason:check.code});
  }
  if(!e.publication.published||e.publication.pendingBlocked) findings.push({case:'publication',reason:'not-published'});
  return {questions:e.cases.length,findings};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const report=audit(loadEvidence());
  console.log(JSON.stringify(report,null,2));
  if(report.findings.length)process.exitCode=1;
}
