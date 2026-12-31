import test from 'node:test';
import assert from 'node:assert/strict';
import {initialDesign,validDesign,graphRows,placeCard} from './panel-design.mjs';
const devices=[{id:'A',status:'NORMAL'},{id:'B',status:'ALARM'}];
const records=[{device:'A',minute:'08'},{device:'B',minute:'09'}];
test('typed graph inputs, field contract and single card placement',()=>{
  const d=structuredClone(initialDesign);
  placeCard(d,'pie','right');assert.deepEqual(d.layout,{left:['time'],right:['pie']});
  assert.equal(validDesign(d),true);d.inputs.filter='map';assert.equal(validDesign(d),false);
  d.inputs.filter='device';d.pieField='unknown';assert.equal(validDesign(d),false)
});
test('time and category intersect; the input and event settings independently control participation',()=>{
  const d=structuredClone(initialDesign);
  const ids=view=>graphRows(d,devices,records,view,'ALARM','08','08').map(r=>r.id);
  assert.deepEqual(ids('map'),[]);assert.deepEqual(ids('pie'),['A']);assert.deepEqual(ids('time'),['B']);
  d.publish.time=false;assert.deepEqual(ids('map'),['B']);
  d.inputs.map='device';assert.deepEqual(ids('map'),['A','B']);
  d.inputs.map='filter';d.inputs.filter=null;assert.deepEqual(ids('map'),[]);
  d.inputs.filter='device';placeCard(d,'pie',null);assert.deepEqual(ids('map'),['A','B']);
  d.match={field:'id',value:'B'};assert.deepEqual(ids('map'),['B']);
});
