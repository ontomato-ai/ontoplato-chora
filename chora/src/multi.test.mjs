import {test} from 'node:test';
import assert from 'node:assert/strict';
import {campus} from './multi/campus.mjs';
import {normalize,checkPlan,kinds,shape,scoped,spatialIndex,instant} from './multi/model.mjs';
import {describe} from './multi/features.mjs';

const polygon=ring=>({type:'Polygon',coordinates:[ring]});
const concave=polygon([[0,0],[4,0],[4,1],[1,1],[1,4],[0,4],[0,0]]);
const rows={
  pumps:[{id:1,longitude:0,latitude:2,alarm_state:'ALARM'},{id:2,longitude:2,latitude:2}],
  reports:[{id:'a',pump_id:1,created_at:'2026-12-11 01:22:00',order_id:'x'},
    {id:'b',pump_id:1,created_at:'2026-12-11T10:22:00+08:00',order_id:'x'},
    {id:'c',pump_id:2,created_at:'2026-12-11T10:22:00+08:00',order_id:''}],
  orders:[{id:'x'},{id:'y'}],zones:[{id:'z',geometry:concave}]
};
const pick={kind:'pick',owner:'equipment',source:'pumps',values:[1]};
const t=Date.parse('2026-12-11T09:00:00+08:00');
const hour={owner:'trend',source:'reports',time:true,field:'created_at',range:[t,t+3599999]};
test('12 types, repeated layers, backward adapter and separate maps',()=>{
  const p=checkPlan(campus());assert.equal(Object.keys(kinds).length,12);
  p.maps.push({id:'other'});
  for(let i=0;i<70;i++)p.layers.push({...p.layers.at(-1),map:'other',id:'extra'+i});
  checkPlan(p);p.layers.at(-1).color='#aaaaaa';
  assert.equal(p.layers.at(-2).color,'#e35232');
  assert.equal(checkPlan(normalize({mapKind:'grid',source:p.sources[0]})).layers[0].type,'Quadbin');
});
test('reject duplicate IDs, out-of-range styles, untrusted configuration and invalid bindings',()=>{
  for(const mutate of [p=>p.layers.push(p.layers[0]),p=>p.maps[0].rows=[],p=>p.layers[0].token='x',
    p=>p.layers[0].source='absent',p=>p.layers[0].opacity=2,p=>p.layers[3].resolution=16,
    p=>p.layers[0].infoTheme='unknown',p=>p.filterBindings.push(p.filterBindings[0]),p=>p.relations[0].direction='guess']){
    const p=campus();mutate(p);assert.throws(()=>checkPlan(p));
  }
});
test('pick highlights, keys are typed, one to many, deduped associated orders and reverse links',()=>{
  const p=campus(),a=scoped(p,rows,[pick]);
  assert.equal(a.equipment.rows.length,2);assert.equal(a.equipment.highlight.size,1);
  assert.equal(a.details.rows.length,2);assert.deepEqual(a.work.rows,[rows.orders[0]]);
  assert.equal(scoped(p,rows,[{...pick,values:['1']}]).details.rows.length,0);
  const order={owner:'work',source:'orders',values:['x']};
  assert.equal(scoped(p,rows,[order]).equipment.rows.length,1);
  p.relations[0].direction='forward';assert.equal(scoped(p,rows,[order]).equipment.rows.length,2);
});
test('Beijing hour, OR within a selection, AND across selections, retain own axis, reset',()=>{
  assert.equal(instant(rows.reports[0].created_at),t+22*60000);
  const view=scoped(campus(),rows,[{...pick,values:[1,2]},hour]);
  assert.equal(view.details.rows.length,1);assert.equal(view.trend.rows.length,3);
  assert.equal(scoped(campus(),rows,[{...pick,values:[2]},hour]).details.rows.length,0);
  assert.equal(scoped(campus(),rows,[]).details.rows.length,3);
});
test('target, same-source, self, highlight, view and global opt out',()=>{
  const p=campus();
  for(const [scope,counts] of [['targets',[2,2,3]],['self',[1,3,3]],['source',[2,3,3]],['highlight',[2,3,3]],['view',[2,3,3]],['global',[2,2,3]]]){
    p.filterBindings=[{from:'equipment',scope,targets:['details']}];p.nodes[1].global=false;
    const v=scoped(p,rows,[pick]);
    assert.deepEqual([v.equipment.rows.length,v.details.rows.length,v.rank.rows.length],counts);
    if(scope==='highlight')assert.equal(v.details.highlight.size,2);
  }
});
test('indexed concave area includes boundary, crossing lines, overlapping polygons and excludes notch',()=>{
  const data=[{type:'Point',coordinates:[0,2]},{type:'LineString',coordinates:[[-1,0.5],[5,0.5]]},
    polygon([[3,0],[4,0],[4,4],[3,0]]),{type:'Point',coordinates:[2,2]}].map((geometry,id)=>({geometry,id}));
  assert.deepEqual(spatialIndex(data,{geometry:'geometry'})(concave).map(r=>r.id).sort(),[0,1,2]);
  assert.equal(shape({g:polygon([[0,0],[4,1],[1,0]])},{geometry:'g'}),null);
  const f={owner:'map',source:'pumps',kind:'draw',geometry:concave};
  assert.equal(scoped(campus(),rows,[f]).details.rows.length,2);
  assert.equal(scoped(campus(),rows,[{...f,geometry:polygon([[10,10],[11,10],[11,11],[10,10]])}]).details.rows.length,0);
  assert.equal(scoped(campus(),rows,[{owner:'outline',source:'zones',values:['z']}]).details.rows.length,2);
});
test('cell and cluster membership is traceable and no fake arc destinations',()=>{
  const p=campus(),views=scoped(p,rows,[]);
  for(const l of p.layers.filter(l=>['H3','Quadbin','Cluster'].includes(l.type))){
    const result=describe(p,l,views,{},1);
    assert.deepEqual(result.data.flatMap(d=>d.ids).sort(),[1,2]);
  }
  assert.equal(describe(p,{...p.layers.at(-1),type:'Arc'},views,{},1).data.length,0);
});

test('聚合半径和缩放改变后，自动定位仍使用筛选内的原始点位',()=>{
  const p=campus(),views=scoped(p,rows,[]);
  const layer=p.layers.find(l=>l.type==='Cluster');
  for(const [radius,zoom] of [[100,1],[20,16]]){
    const result=describe(p,{...layer,radius},views,{},zoom);
    assert.deepEqual(result.fitPoints.map(item=>item.position),[[0,2],[2,2]]);
    assert.equal(result.data.length,zoom===1?1:2);
  }
});

test('relation schema flags missing and mixed-type keys without numeric coercion',async()=>{
  const {relationErrors}=await import('./multi/model.mjs');
  assert.deepEqual(relationErrors(campus(),rows),[]);
  for(const pump_id of ['2',undefined]){
    const reports=[...rows.reports,{pump_id:'2'}];
    if(pump_id===undefined)reports.forEach((_,i)=>reports[i]={id:i});
    assert.match(relationErrors(campus(),{...rows,reports})[0],/类型不一致/);
  }
});
test('trusted layer registration requires an independent descriptor, renderer and validator',async()=>{
  const {registerLayer,extensions}=await import('./multi/model.mjs');
  const p=campus(),l=p.layers.at(-1);
  assert.throws(()=>registerLayer('Point',{}));
  const spec={title:'新点图',fields:['x','y'],styles:['size'],pick:true,
    validate:layer=>assert.equal(layer.size,9),render:()=>null,describe:()=>({data:[]})};
  registerLayer('ExamplePoint',spec);
  try{
    l.type='ExamplePoint';checkPlan(p);
    assert.deepEqual(describe(p,l,{}, {},12).data,[]);
    assert.throws(()=>registerLayer('ExamplePoint',spec));
    l.size=0;assert.throws(()=>checkPlan(p));
  }finally{extensions.delete('ExamplePoint');delete kinds.ExamplePoint}
});
test('saved view recovers display columns via the declared relation and respects unreadable fields',async()=>{
  const {projectColumns}=await import('./multi/source-columns.mjs');
  const p=campus(),input={...rows,pumps:[{id:1,name:'B',alarm_state:'ALARM'}]};
  const first=projectColumns(p,input);
  assert.equal(first.pumps[0].alarm_label,'告警中');
  assert.equal(first.reports[0].device_name,'B');
  assert.equal(first.reports[0].period,'2026-12-11T09:00:00+08:00');
  assert.equal(first.reports[2].device_name,null);
  assert.equal(input.reports[0].device_name,undefined);
  assert.equal(projectColumns(p,rows).reports[0].device_name,undefined);
  assert.equal(projectColumns(p,{...input,pumps:[]}).reports[0].device_name,undefined);
  p.relations.shift();
  assert.equal(projectColumns(p,input).reports[0].device_name,undefined);
});
