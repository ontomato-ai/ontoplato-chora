// Verify the captured boundary and UI results separately from the model's answer quality.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';

const dir=new URL('../../../docs/verification/',import.meta.url);
const proof=JSON.parse(readFileSync(new URL('quality-guard-20261213.json',dir)));
const raw=readFileSync(new URL('quality-trace-20261213.json',dir));
const original=JSON.parse(raw);
test('the replay is bound to the original four dataset-producing runs',()=>{
  assert.equal(proof.baselineSha256,createHash('sha256').update(raw).digest('hex'));
  assert.equal(proof.modelRequests,0);
  for(const list of [proof.before,proof.after,proof.browser.results]){
    assert.deepEqual(list.map(c=>c.name).sort(),original.cases.filter(r=>r.inputs.length).map(r=>r.case).sort());
  }
  for(const before of proof.before){
    const current=proof.after.find(c=>c.name===before.name);
    const historical=original.cases.find(c=>c.case===before.name);
    assert.equal(historical.run,before.run);
    assert.equal(current.run,before.run);
    assert.equal(historical.review.http,before.http);
    const actual=proof.browser.results.find(c=>c.name===before.name);
    assert.equal(actual.status,current.http);
    assert.equal(actual.unchanged,true);
    if(['trace','repeat'].includes(before.name)){
      assert.deepEqual(current,before);
      assert.equal(actual.alert,false);
    }else{
      assert.equal(actual.alert,true);
      assert.equal(current.http,422);
      assert.equal(current.code,'SPATIAL_BINDING_UNAVAILABLE');
      assert.match(current.message,before.name==='ambiguous'?/尚未确认的指标口径/:/其他域的授权取数依据/);
    }
  }
});
test('neither refused source reached settlement, and the verified draft still reopens',()=>{
  assert.equal(proof.browser.projectWrites,0);
  assert.equal(proof.creation.metricsUnchanged,true);
  assert.equal(proof.creation.appPublished,false);
  assert.deepEqual(proof.creation.proof.map(c=>c.name).sort(),['ambiguous','scope']);
  for(const c of proof.creation.proof){
    assert.equal(c.http,422);
    assert(c.matchesReview);
    assert.equal(c.code,'SPATIAL_BINDING_UNAVAILABLE');
  }
  assert.equal(proof.draft.appId,original.draft.appId);
  assert.equal(proof.draft.originalCommit,original.draft.commit);
  assert(proof.draft.metricRevisionsUnchanged);
  assert.deepEqual(proof.draft.current,original.draft.ui);
});
