import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyPlan,scoped} from './multi/model.mjs';
import {liveInventory} from '../workbench/publish-inventory.mjs';

function sample(){
  const rows=[{ref:'A',east:0,north:1,group:'X'},{ref:'B',east:2,north:3,group:'Y'}];
  const fields={code:'ref',x:'east',y:'north',category:'group'};
  const nodes=[{id:'c',kind:'class',className:'shops'}],edges=[];
  const columns=Object.entries(fields).map(([key,attrName])=>{
    nodes.push({id:'f'+key,kind:'field',attrName},{id:key,kind:'output',key});
    edges.push({source:'c',kind:'contains',target:'f'+key},{source:'f'+key,kind:'dependency',role:'value',target:key});
    return {key,label:key};
  });
  const data={columns,rows:rows.map(r=>Object.fromEntries(columns.map(({key})=>[key,r[fields[key]]]))),
    sourceAnalysis:{nodes,edges,filters:[]}};
  const bindings={sources:[{type:'shops',key:'ref',x:'east',y:'north'}],
    predicates:[{type:'shops',field:'group',title:'X',equals:'X',values:['X','Y']}]};
  const p=emptyPlan('门店分布');
  p.sources=[{id:'main',kind:'snapshot',key:'code',x:'x',y:'y'},{id:'group',name:'X',kind:'snapshot',key:'ref'}];
  p.datasets={main:{columns,rows:data.rows},group:{rows:[{ref:'A'}]}};
  p.layers=[{id:'places',source:'main',type:'Point',map:'map',name:'位置',category:'category',infoTitle:'code'}];
  p.nodes=[{id:'cat',source:'main',component:'ChoraCategory',config:{dimension:'category',operation:'COUNT'}},
    {id:'details',source:'main',component:'ChoraTable',config:{targetLayer:'places'}},
    {id:'total',source:'group',component:'ChoraFormula',config:{operation:'COUNT'}}];
  p.relations=[{from:'main',to:'group',kind:'key',left:'code',right:'ref',direction:'both'}];
  return {rows,data,bindings,p};
}
test('verified source survives renaming, navigation and subset filtering without embedding query rows',()=>{
  const {p,data,rows,bindings}=sample();
  const release=liveInventory(p,data,rows,bindings);
  const plan=JSON.parse(release.config.definition);
  assert(!plan.datasets);
  assert.equal(plan.sources.length,1);
  assert.equal(plan.layers[0].category,'group');
  assert.equal(plan.nodes[1].config.targetLayer,'places');
  assert.equal(plan.nodes[0].config.dimension,'group');
  assert.equal(plan.nodes[2].where,'group');
  assert.equal(p.sources[0].kind,'snapshot');
  for(const values of [['X'],['Y'],[]]){
    const filter={owner:'cat',source:'main',values};
    const old=scoped(p,{main:data.rows,group:p.datasets.group.rows},[{...filter,field:'category'}]);
    const next=scoped(plan,{main:rows},[{...filter,field:'group'}]);
    for(const key of Object.keys(old))assert.equal(old[key].rows.length,next[key].rows.length);
  }
});
test('rejects incomplete, derived, changed, ambiguous, duplicated or misbound releases',()=>{
  for(const change of [x=>x.data.truncation={truncated:true},x=>x.data.sourceAnalysis.filters.push({}),
    x=>x.data.sourceAnalysis.nodes.push({id:'op',kind:'operation'}),x=>x.rows.pop(),
    x=>x.rows[0].group='Y',x=>x.rows[1].ref='A',x=>x.data.sourceAnalysis.edges.pop(),
    x=>x.data.sourceAnalysis.nodes.push({...x.data.sourceAnalysis.nodes[1]}),
    x=>x.p.datasets.group.rows[0].ref='B',x=>x.p.nodes[1].config.displayColumns='[]',
    x=>x.bindings.sources[0].x='north',x=>x.bindings.predicates[0].equals='Y']){
    const x=sample();change(x);
    assert.throws(()=>liveInventory(x.p,x.data,x.rows,x.bindings));
  }
});
