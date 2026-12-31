import test from 'node:test';
import assert from 'node:assert/strict';
import {audit,loadEvidence} from './audit.mjs';

test('retains the failed first answer, unsafe interpretations and actual publication refusals',()=>{
  const report=audit(loadEvidence());
  assert.deepEqual(report.findings.map(f=>[f.case,f.reason]),[
    ['trace','missing-link'],['ambiguous','unconfirmed-definition'],['scope','unverified-scope'],
    ['approval','FIRST_PUBLICATION_AUDIENCE_REQUIRED'],['approval','FIRST_PUBLICATION_AUDIENCE_REQUIRED'],
    ['publication','not-published'],
  ]);
});
test('replayed data, altered rows, wrong group counts, unrelated metrics and new grants cannot pass',()=>{
  for(const change of [
    e=>{e.cases.at(-1).session=e.cases[0].session},
    e=>{e.cases.at(-1).facts.unequal=1},
    e=>{e.freshBrowser.after[1]=49},
    e=>{e.draft.verified[0].receipt='unknown'},
    e=>{e.permissions.grantsForAppOrNewMetrics=1},
  ]){
    const record=loadEvidence();
    change(record.evidence);
    assert.throws(()=>audit(record));
  }
});
