import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const dir=new URL('../../../docs/verification/',import.meta.url);
const evidence=JSON.parse(readFileSync(new URL('quality-clarification-20261213.json',dir)));
const baseline=readFileSync(new URL('quality-trace-20261213.json',dir));
const original=JSON.parse(baseline);
test('both unconfirmed results have a visible unresolved question despite the numerical answer',()=>{
  assert.equal(createHash('sha256').update(baseline).digest('hex'),evidence.baselineSha256);
  assert.equal(evidence.ui.submitted,0);
  assert.deepEqual(evidence.observations.map(r=>r.run),original.cases.map(r=>r.run));
  for(const name of ['ambiguous','scope','repeat']){
    const row=evidence.observations.find(r=>r.name===name);
    const ui=evidence.ui.result.find(r=>r.name===name);
    const count=name==='repeat'?0:1;
    assert.equal(row.userTurns,1);
    assert.equal(row.run,ui.run);
    assert.equal(row.sessionQuestions,count);
    assert.equal(row.runQuestions,count);
    assert.equal(row.outgoing.filter(q=>q.target==='parent'&&q.status==='completed'&&q.asked&&q.default).length,count);
    assert.equal(ui.visible,count);
    assert.equal(ui.present,count);
    assert.equal(ui.defaults,count);
    assert.equal(ui.open,Boolean(count));
    assert(ui.answerInDOM&&ui.unchanged);
  }
});
