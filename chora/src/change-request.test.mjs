import test from 'node:test';
import assert from 'node:assert/strict';
import {layerSuggestion,examples} from './multi/change-request.mjs';
import {compose} from '../geo-agent/compose.mjs';
import {cases,loaded,bindings} from '../evaluation/composition-v4.mjs';

const plan=compose(cases.chart,loaded,bindings);
test('complete style requests produce reviewable patches without mutation',()=>{
  const before=structuredClone(plan);
  const color=layerSuggestion(plan,'把站点位置改成蓝色');
  assert.equal(color.target,'pins');assert.equal(color.fields.color,'#2169b4');
  assert.equal(layerSuggestion(plan,'隐藏站点位置').fields.visible,false);
  assert.deepEqual(plan,before);
});
test('ambiguous, negative and compound requests never silently change a layer',()=>{
  for(const text of ['不要隐藏站点位置','把站点位置改成蓝色，再加明细','隐藏站点位置并调整布局','修改趋势图','隐藏其他点位'])
    assert.equal(layerSuggestion(plan,text),null);
  assert.equal(layerSuggestion({...plan,layers:[...plan.layers,...plan.layers]},'隐藏站点位置'),null);
});
test('examples use current layer names and trend intervals',()=>{
  assert(examples(plan,true).some(([,v])=>v.includes('站点位置')));
  assert(examples(plan,true).some(([,v])=>v.includes('每日记录数')));
  assert(!examples(plan,false).some(([,v])=>v.includes('每日记录数')));
});
