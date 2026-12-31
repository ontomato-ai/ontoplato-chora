import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {dashboardExample} from './multi/dashboard-example.mjs';
import {checkPlan,scoped,emptyPlan,instant,widgetKinds} from './multi/model.mjs';
import {bucket,groups,hourlyCountLine,pressureSeries} from './multi/series.mjs';
import {fieldsFor} from './multi/contract.mjs';

const skill='../dist/catalog';
test('catalog has executable placement metadata, Python and JS agree on every node candidate',()=>{
  const catalog=JSON.parse(readFileSync(skill+'/catalog.json'));
  const cases=catalog.map(c=>{
    const p=emptyPlan(),component=c.exportName;
    p.sources=[{id:'z',kind:'zones'}];
    p.nodes=[{id:'widget',component,source:'z',config:Object.fromEntries(fieldsFor(component).map(k=>[k,'id']))}];
    const ok=Object.hasOwn(widgetKinds,component);
    assert.equal(c.choraMapV1.section==='nodes',ok);
    if(ok)checkPlan(p);else assert.throws(()=>checkPlan(p));
    return {p,ok};
  });
  for(const mutate of [()=>{},p=>p.controls[0].owners=['absent'],p=>p.panels[1].columns=0,p=>p.panels[2].map='absent',
    p=>p.controls[1].tools=['unknown'],p=>p.nodes[0].panel='absent',p=>p.controls[0].id=p.nodes[0].id,p=>p.controls[0].script='unsafe']){
    const p=dashboardExample();p.sources=p.sources.map(s=>({...s,kind:'zones'}));
    p.layers=[];p.nodes=[{id:'widget',component:'ChoraTextControl',config:{dimension:'name'},source:'zones'}];
    p.filterBindings=[];p.relations=[];mutate(p);
    let ok=true;
    try{checkPlan(p)}catch{ok=false}
    cases.push({p,ok});
  }
  assert.equal(cases.slice(-8).filter(t=>t.ok).length,1);
  execFileSync('python3',['-B','-c',`
import json,sys,render
catalog={i['componentId']:i for i in json.load(open('catalog.json'))}
for item in json.load(sys.stdin):
    ok=True
    try: render.validate_map(item['p'],catalog)
    except ValueError: ok=False
    assert ok==item['ok'], item['p']
`],{cwd:skill,input:JSON.stringify(cases)});
});
test('scoped text, category and date conditions preserve independent options and cross source results',()=>{
  const p=checkPlan(dashboardExample());
  const data={pumps:[{id:'a1',alarm_state:'A'},{id:'a2',alarm_state:'B'}],reports:[{pump_id:'a1',created_at:'2026-01-31T16:01:00Z'}],zones:[],orders:[]};
  const conditions=[{source:'pumps',owner:'query',field:'id',text:'A'},{source:'pumps',owner:'status',field:'alarm_state',values:['A']}];
  const v=scoped(p,data,conditions);
  assert.equal(v.details.rows.length,1);assert.equal(v.status.rows.length,2);
  conditions.push({source:'reports',owner:'period',field:'created_at',time:true,range:[0,instant('2026-01-31T15:59:59Z')]});
  assert.equal(scoped(p,data,conditions).equipment.rows.length,0);
  p.filterBindings.find(b=>b.from==='period').scope='view';
  assert.equal(scoped(p,data,conditions).equipment.rows.length,1);
});
test('calendar buckets use Beijing civil boundaries and supported aggregations',()=>{
  const t=instant('2024-02-28T16:11:00Z');
  assert.equal(bucket(t,'month',true),Date.parse('2024-03-01T00:00:00+08:00'));
  assert.equal(bucket(t,'week'),Date.parse('2024-02-26T00:00:00+08:00'));
  const rows=[2,4,4,6].map(n=>({n,t}));
  for(const [operation,value] of Object.entries({COUNT:4,AVG:4,MIN:2,MAX:6,SUM:16,DISTINCT:3})){
    assert.equal(groups(rows,{operation,dimension:'t',measure:'n',stepSize:'week'},true)[0].value,value);
  }
});

test('agent can add, edit, reconnect and remove by stable ID without rewriting other members or sources',()=>{
  execFileSync('python3',['-B','-c',`
import render,json
catalog={c['componentId']:c for c in json.load(open('catalog.json'))}
plan=dict(version='chora-map-v1',title='Map',datasets={},sources=[dict(id='z',kind='zones')],
          maps=[dict(id='m')],layers=[],nodes=[],links=[],relations=[],filterBindings=[])
for section in ('nodes','controls','panels'):
    for item in catalog.values():
        spec=item['choraMapV1']
        if spec['section']!=section:
            continue
        value={'component':item['exportName']}
        if section=='nodes':
            value.update(source='z',config={k:'id' for k in spec['requiredConfig']})
        if section=='controls' and item['exportName']=='ChoraMapControls':
            value.update(map='m')
        if item['exportName']=='ChoraFloatingPanel':
            value.update(map='m',corner='top-left')
        new=render.edit_map(plan,[dict(section=section,op='add',id='component',value=value)])
        render.validate_map(new,catalog)
        changed=render.edit_map(new,[dict(section=section,op='update',id='component',value=dict(name='updated'))])
        render.validate_map(changed,catalog)
        assert 'name' not in new[section][0] and changed[section][0]['name']=='updated'
        assert changed['sources']==plan['sources'] and changed['datasets']==plan['datasets']
        removed=render.edit_map(changed,[dict(section=section,op='remove',id='component')])
        assert not removed[section]
        render.validate_map(removed,catalog)
bound=render.edit_map(plan,[
    dict(section='nodes',op='add',id='q',value=dict(component='ChoraTextControl',config=dict(dimension='id'),source='z')),
    dict(section='nodes',op='add',id='t',value=dict(component='ChoraTable',config={},source='z')),
    dict(section='filterBindings',op='add',id='q',value=dict(scope='global'))])
linked=render.edit_map(bound,[dict(section='filterBindings',op='update',id='q',value=dict(scope='targets',targets=['t']))])
render.validate_map(linked,catalog)
assert linked['filterBindings']==[{'from':'q','scope':'targets','targets':['t']}]
assert bound['filterBindings']==[{'from':'q','scope':'global'}]
for section in ('sources','datasets','script'):
    try:
        render.edit_map(plan,[dict(section=section,id='x',op='add',value={})])
    except ValueError:
        continue
    raise AssertionError(section)
`],{cwd:skill});
});

test('author catalogue is canonical, classified, complete and disjoint from historical IDs',()=>{
  const catalog=JSON.parse(readFileSync(skill+'/catalog.json'));
  const old=JSON.parse(readFileSync(skill+'/compatibility.json'));
  const ids=catalog.map(c=>c.exportName);
  const policy=JSON.parse(readFileSync('evaluation/chora-members.json'));
  assert.deepEqual(policy,Object.fromEntries(catalog.map(c=>[c.exportName,c.choraMapV1.section])));
  const manifest=JSON.parse(readFileSync('package/components.json'));
  assert.deepEqual(manifest.map(c=>c.componentId),catalog.map(c=>c.componentId));
  assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(catalog.filter(c=>c.choraMapV1.section==='maps').map(c=>c.exportName),['ChoraMap']);
  assert(catalog.every(c=>c.category==='general'));
  assert(old.some(c=>c.exportName==='InspectionReports'));
  assert.doesNotMatch(JSON.stringify(catalog)+readFileSync(skill+'/multi-map.json','utf8'),/InspectionReports|pump_demo_|pump_id|巡检|工单/);
  assert.deepEqual(catalog.filter(c=>c.choraMapV1.section==='nodes').map(c=>c.exportName).sort(),Object.keys(widgetKinds).sort());
  for(const c of catalog){
    assert.equal(c.category,'general');
    assert.notEqual(c.choraMapV1.section,'legacy');
    assert.equal(c.choraMapV1.kind??c.exportName,c.exportName);
  }
  for(const id of ['OntologyMap','ChoraLab','SpatialMap',...old.map(c=>c.exportName)])assert(!ids.includes(id));
  execFileSync('python3',['-B','-c',`
import render,json
for c in json.load(open("compatibility.json")):
    plan=dict(title="History",nodes=[dict(id="old",component=c["componentId"],config={},dataset="s")],links=[],datasets={})
    try: render.document(plan)
    except ValueError as e: assert "unavailable for authoring" in str(e)
    else: raise AssertionError(c["exportName"])
`],{cwd:skill});
});

test('hourly count lines show gaps without adding observations or expanding long spans',()=>{
  const hour=3600000;
  const raw=[0,1,3,100000].map(n=>({name:n*hour,value:2}));
  const line=hourlyCountLine(raw);
  assert.deepEqual(line.map(d=>d.name/hour),[0,1,2,3,4,99999,100000]);
  assert.deepEqual(line.map(d=>d.value),[2,2,0,2,0,0,2]);
  assert.deepEqual(line.filter(d=>d.value),raw);
  assert.deepEqual(hourlyCountLine([]),[]);
});

test('SDK rewrites local module URLs without introducing raw closing quotes',()=>{
  const entries=JSON.parse(readFileSync('package/package.json')).ontomato.entries;
  for(const path of ['src/device-tools.mjs',...Object.values(entries).map(file=>'package/'+file)]){
    checkRewritten(path);
  }
});
function checkRewritten(path){
  const entry=readFileSync(path,'utf8');
  const load=entry.replace(/\bfrom\s*(['"])(\.\.?\/[^'"]+)\1/g,(_,quote,file)=>{
    const source=readFileSync(path.slice(0,path.lastIndexOf('/')+1)+file,'utf8');
    const url='data:text/javascript;charset=utf-8,'+encodeURIComponent(source);
    return 'from '+quote+url+quote;
  });
  execFileSync(process.execPath,['--input-type=module','--check'],{input:load,stdio:['pipe','ignore','ignore']});
}

import {deviceDesk} from './multi/campus.mjs';
test('new device desk retains only the two original SDK bindings and minute buckets',()=>{
  const p=checkPlan(deviceDesk());
  assert.deepEqual(p.sources.map(s=>s.id),['devices','inspections']);
  assert.equal(p.nodes.find(n=>n.id==='trend').config.stepSize,'minute');
  assert.deepEqual(p.layers.map(l=>l.type),['Point']);
  assert.equal(p.layers[0].map,p.maps[0].id);
});

test('气压曲线分开独立天气过程，同一时段混合时保留整体最小值',()=>{
 const cfg={dimension:'t',measure:'p',operation:'MIN',stepSize:'hour'};
 const rows=[{t:'2023-07-25T02:00:00+08:00',p:925,name:'杜苏芮'},{t:'2024-09-05T08:00:00+08:00',p:915,name:'摩羯'}];
 const values=groups(rows,cfg,true);
 assert.deepEqual(pressureSeries(values,rows,cfg,'name').map(r=>[r.category,r.value]),[['杜苏芮（百帕）',925],['摩羯（百帕）',915]]);
 for(const name of ['摩羯','<img>','']){
   assert.equal(pressureSeries(values,[...rows,{...rows[0],name}],cfg,'name'),values);
 }
});
