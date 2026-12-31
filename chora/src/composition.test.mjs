import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {graphFor} from '../workbench/src/composition-data.mjs';
import {ordered,placement} from '../workbench/src/composition-layout.mjs';

const root=new URL('../../',import.meta.url);
const renderer=fileURLToPath(new URL('dist/catalog/render.py',root));
const time=['2026-01-01T00:00:00Z','2026-01-01T01:00:00Z','2026-01-01T02:00:00Z'];
function fixture(){
  const node=(id,name,dataset,config)=>({id,component:'chora:'+name,dataset,config});
  const metric=rows=>({columns:Object.keys(rows[0]).map(key=>({key})),rows,truncation:null});
  const events=metric(time.map((at,i)=>({at,key:i===1?'B':'A',lon:i,lat:i})));
  const counts=metric(time.map(at=>({at,count:1})));
  const nodes=[node('time','ChoraTimeSeries','hours',{dimension:'at',measure:'count'}),
    node('map','ChoraFeatureSelection','events',{device:'key',longitude:'lon',latitude:'lat',replayTime:'at'}),
    node('table','ChoraTable','events',{period:'at',category:'key'}),
    node('other','ChoraTable','events',{period:'at',category:'key'})];
  const links=[{from:'time.selection',to:'map.selectedTimes'},{from:'time.selection',to:'table.selectedTimes'},
    {from:'map.selection',to:'table.selectedIds'},{from:'map.picked',to:'table.selectedCategories'}];
  return {title:'测试',nodes,links,datasets:{hours:counts,events}};
}

test('time, spatial and object scopes never affect an unlinked view of the same data',()=>{
  const plan=fixture(),graph=graphFor(plan);
  const [chart,,table,other]=plan.nodes;
  const state=new Map([['time.range',time.slice(0,2).map(Date.parse)],['map.selection','["A"]'],['map.activeId','A']]);
  assert.deepEqual(graph.metric(table,state).rows.map(r=>r.at),[time[0]]);
  assert.equal(graph.inputs(table,state).selectedCategories,'["A"]');
  assert.deepEqual(graph.metric(chart,state).rows.map(r=>r.count),[1,0,1]);
  assert.equal(graph.metric(other,state).rows.length,3);
  state.set('map.selection','[]');
  assert.equal(graph.metric(table,state).rows.length,0);
  state.clear();
  assert.equal(graph.metric(table,state).rows.length,3);
});
test('never recalculate an unrelated measure or a truncated count series',()=>{
  for(const partial of [false,true]){
    const plan=fixture(),chart=plan.nodes[0];
    if(partial)plan.datasets.events.truncation={reason:'partial'};
    else plan.datasets.hours.rows[0].count=22;
    const graph=graphFor(plan);
    assert.equal(graph.metric(chart,new Map([['map.selection','[]']])),plan.datasets.hours);
  }
});
test('grid uses authored order and zero-based column spans without changing nodes',()=>{
  const plan=fixture();plan.layout={type:'grid',columns:12};
  plan.nodes[1].layout={x:0,y:0,w:7,h:2};
  plan.nodes[0].layout={x:7,y:0,w:5,h:1};
  assert.equal(ordered(plan)[0].id,'map');
  assert.equal(plan.nodes[0].id,'time');
  assert.deepEqual(placement(plan.nodes[0],plan.layout),{gridColumn:'8 / span 5',gridRow:'1 / span 1'});
});
test('render.py rejects overlaps, bad dimensions, invalid floats and unknown layouts',()=>{
  const program=`
import json,sys,runpy
validate=runpy.run_path(sys.argv[1])['validate_layout']
plan=json.load(sys.stdin)
for mode in ('split','stack','auto','fullscreen','grid'):
    validate(dict(plan,layout={'type':mode}))
for layout,pos in [({'type':'bogus'},None),({'type':'grid','columns':False},None),
                   ({'type':'grid'},{'w':13,'x':0,'y':1,'h':1}),
                   ({'type':'grid'},{'w':1,'x':0,'y':1,'h':1}),
                   ({'type':'auto'},{'float':'missing'})]:
    nodes=[dict(n,layout=pos) for n in plan['nodes']]
    try: validate(dict(plan,layout=layout,nodes=nodes))
    except ValueError: continue
    raise AssertionError((layout,pos))`;
  execFileSync('python3',['-c',program,renderer],{input:JSON.stringify(fixture())});
});
test('host accepts every metric member contract and rejects unregistered or extra configuration',()=>{
  const js=readFileSync(new URL('chora/evaluation/host-contract.js',root),'utf8');
  const code=js.slice(js.indexOf('  const identifier='),js.indexOf('  async function artifactReference'));
  const compat=js.slice(js.indexOf('  function choraComponent('),js.indexOf('  function linkedSnapshot('));
  const {graphCatalog,generic}=Function(compat+code+';return {graphCatalog,generic}')();
  const expected=['../package/components.json','../workbench/compatibility.json'].flatMap(file=>JSON.parse(readFileSync(new URL(file,import.meta.url)))).filter(c=>c.module!=='chora/multi'&&(c.exportName==='ChoraStyleControl'||c.data?.metric?.results.includes('platform:MetricView/Output')));
  for(const c of expected)assert.deepEqual(graphCatalog[c.exportName],[c.config.map(f=>f.name),Object.keys(c.inputs??{}),Object.keys(c.outputs??{})]);
  const plan=fixture();plan.layout={type:'stack'};
  const saved=generic(JSON.stringify(plan));
  assert.deepEqual(saved.nodes,plan.nodes);assert.equal(saved.datasets,undefined);assert.deepEqual(saved.layout,plan.layout);
  plan.nodes[0].config.script='invalid';assert.equal(generic(JSON.stringify(plan)),undefined);
  plan.nodes[0].component='external:TimeDistribution';assert.equal(generic(JSON.stringify(plan)),undefined);
});
