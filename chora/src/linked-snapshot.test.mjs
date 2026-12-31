import test from 'node:test';
import assert from 'node:assert/strict';
import {checkPlan,scoped} from './multi/model.mjs';
import {linkedSnapshot} from './linked-snapshot.mjs';

function fixture(){
  const dataset=rows=>({columns:Object.keys(rows[0]).map(key=>({key})),rows});
  const node=(id,name,dataset,config)=>({id,component:'chora:'+name,dataset,config});
  return {title:'站点与客流',datasets:{
    sites:dataset([{station:'a',x:113,y:21},{station:'b',x:112,y:22}]),
    counts:dataset([{site:'a',num:2},{site:'b',num:1}]),
    events:dataset([{ref:'a'},{ref:'b'},{ref:'a'}])},
    nodes:[node('points','ChoraFeatureSelection','sites',{device:'station',longitude:'x',latitude:'y'}),
      node('bars','ChoraCategory','counts',{dimension:'site',measure:'num'}),
      node('rowsView','ChoraTable','events',{category:'ref'})],
    links:[{from:'bars.selection',to:'points.selectedCategories'},{from:'bars.selection',to:'rowsView.selectedCategories'},
      {from:'points.selection',to:'rowsView.selectedIds'}]};
}

test('linked snapshots convert explicit fields and joins, without storing rows or changing source',()=>{
  const raw=fixture(),original=structuredClone(raw),p=checkPlan(linkedSnapshot(raw));
  assert.deepEqual(raw,original);
  assert.equal(p.version,'chora-map-v1');
  assert(!JSON.stringify(p).includes('"rows":'));
  const data=Object.fromEntries(Object.entries(raw.datasets).map(([k,d])=>[k,d.rows]));
  const selected=scoped(p,data,[{owner:'bars',source:'counts',field:'site',values:['a']}]);
  assert.equal(selected.points.rows.length,1);
  assert.equal(selected.rowsView.rows.length,2);
  const picked=scoped(p,data,[{owner:'points',source:'sites',field:'station',values:['b'],kind:'pick'}]);
  assert.equal(picked.rowsView.rows.length,1);
  assert.equal(picked.bars.rows.length,2);
});
test('incomplete links, mismatched keys, unbound fields and unsupported layouts stay read-only',()=>{
  for(const change of [p=>p.links.pop(),p=>p.links.push(p.links[0]),p=>p.datasets.events.rows[0].ref='missing',
    p=>p.datasets.sites.rows[0].x=null,p=>p.datasets.sites.rows[1].station='a',p=>p.datasets.events.truncation=true,
    p=>p.nodes[0].config.longitude='missing',p=>p.nodes[1].config.period='at',p=>p.layout={type:'split'}]){
    const raw=fixture();change(raw);
    assert.equal(linkedSnapshot(raw),undefined);
  }
});
