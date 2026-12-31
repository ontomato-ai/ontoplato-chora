import test from 'node:test';
import assert from 'node:assert/strict';
import {calculate} from '../geo-agent/spatial.mjs';
import {analysisPlan} from '../geo-agent/result-map.mjs';
import {trails} from './multi/features.mjs';
import {revise} from './multi/revise.mjs';
import {emptyPlan} from './multi/model.mjs';

const source=(id,extra)=>({id,name:id,key:'id',kind:'snapshot',...extra});
const points=source('points',{x:'x',y:'y'}),areas=source('zones',{geometry:'g'}),roads=source('roads',{geometry:'g'});
const rectangle=(id,x1,x2)=>({id,g:{type:'Polygon',coordinates:[[[x1,0],[x2,0],[x2,1],[x1,1],[x1,0]]]}});
const locations={A:[0,0],B:[.001,0],C:[.002,0],D:[.001,.002]};
const edge=(a,b,seconds)=>({id:a+b,a,b,seconds,g:{type:'LineString',coordinates:[locations[a],locations[b]]}});
const loaded={sources:[points,areas,roads],data:{
  points:[0,.001,.002,1].map((x,i)=>({id:i,x,y:0,w:i===3?0:2,group:i%2?'Y':'X'})),
  zones:[rectangle('left',0,1),rectangle('right',.5,1.5),rectangle('full',0,2)],
  roads:[edge('A','B',10),edge('B','C',10),edge('A','D',2),edge('D','C',2)]
}};
const run=(op,args={})=>calculate(loaded,{op,from:'points',...args});
const network={from:'roads',startField:'a',endField:'b',secondsField:'seconds',bidirectional:false,start:'A',end:'C',cost:'meters'};
const coverage={from:'zones',to:'zones',ids:['full'],targetIds:['left','right']};
test('registered geo operations preserve IDs, WGS84 distances, inclusive edges and complete grids',()=>{
  assert.equal(run('distance',{a:[1,1],b:[1,1]}).meters,0);
  assert.throws(()=>run('distance',{a:[0,91],b:[1,1]}));
  assert.deepEqual(run('nearest',{center:[0,0]}),[{id:0,meters:0}]);
  assert.deepEqual(run('nearestEach')[1].ids,[0,2]);
  assert.deepEqual(run('buffer',{center:[0,0],radius:120}).map(r=>r.id),[0,1]);
  assert.equal(run('regions',{to:'zones'})[0].count,4);
  for(const op of ['H3','Quadbin'])assert.equal(run(op).reduce((n,r)=>n+r.count,0),4);
  assert.equal(run('intersects',{geometry:rectangle('a',0,.001).g}).length,2);
});
test('coverage dissolves overlaps and returns actual difference geometry',()=>{
  const all=run('coverage',coverage),blind=run('blindSpots',coverage);
  assert(Math.abs(all.coverage-0.75)<1e-10);
  assert(Math.abs((all.coveredM2+blind.blindM2)/all.areaM2-1)<1e-10);
  assert.equal(blind.geometry.type,'Polygon');
  assert.equal(run('intersection',{...coverage,targetIds:['full']}).areaM2,all.areaM2);
  assert.equal(run('blindSpots',{...coverage,targetIds:['full']}).geometry,null);
  const disk=run('buffers',{ids:[0],radius:100})[0];
  assert.equal(disk.geometry.type,'Polygon');
  assert(Math.abs(disk.areaM2/(Math.PI*100**2)-1)<0.01);
  assert.throws(()=>run('buffers',{radius:-1}));
  assert.throws(()=>run('area',{from:'zones',ids:['absent']}));
});
test('Dijkstra distinguishes time and length; reachability clips partial edges and honors direction',()=>{
  const shortest=run('route',network),quick=run('route',{...network,cost:'seconds'});
  assert.deepEqual(shortest.edges,['AB','BC']);
  assert.deepEqual(quick.edges,['AD','DC']);
  assert.equal(quick.seconds,4);
  assert(quick.meters>shortest.meters);
  const reach=run('isochrone',{...network,seconds:3});
  assert.deepEqual(reach.nodes.map(n=>n.id),['A','D']);
  const partial=reach.segments.find(s=>s.id==='AB');
  assert.equal(partial.fraction,.3);
  assert(Math.abs(partial.geometry.coordinates.at(-1)[0]-.0003)<1e-9);
  assert.throws(()=>run('route',{...network,start:'C',end:'A'}));
  assert.throws(()=>run('isochrone',{...network,seconds:3,secondsField:undefined}));
  assert.throws(()=>run('route',{...network,bidirectional:undefined}));
});
test('route optimization visits mandatory points on the graph and can close a circuit',()=>{
  const open=run('tour',{...network,stops:['C','B'],returnToStart:false});
  assert.deepEqual(open.stops,['A','B','C']);
  const closed=run('tour',{...network,stops:['C','B'],returnToStart:true,bidirectional:true});
  assert.equal(closed.stops.at(-1),'A');
  assert(Math.abs(closed.meters-open.meters*2)<1e-7);
  assert.throws(()=>run('tour',{...network,stops:['B'],returnToStart:true}));
});
test('neighborhood scores, DBSCAN noise and coverage selection are deterministic',()=>{
  const across={sources:[points],data:{points:[179.999,-179.999,0].map((x,id)=>({id,x,y:0}))}};
  assert.deepEqual(calculate(across,{op:'clusters',from:'points',radius:250,minPoints:2})
    .map(r=>r.role),['core','core','noise']);
  assert.deepEqual(run('clusters',{radius:130,minPoints:3}).map(r=>r.role),['border','core','border','noise']);
  const stats=run('hotspots',{radius:250,measure:'w'});
  assert(Math.abs(stats[0].giStar-Math.sqrt(3))<1e-10);
  assert(Math.abs(stats[3].giStar+Math.sqrt(3))<1e-10);
  assert(run('hotspots',{radius:150000,measure:'w'}).every(r=>r.giStar===null));
  assert.throws(()=>run('hotspots',{radius:200,measure:'y'}));
  const pick=run('sites',{to:'points',radius:120,limit:1});
  assert.equal(pick.selected[0].id,1);
  assert.deepEqual(pick.uncovered,[3]);
  assert.throws(()=>run('sites',{to:'points',radius:120,limit:0}));
});
test('analysis results carry selectable geometry and never overwrite the original',()=>{
  for(const [op,args] of [['route',network],['isochrone',{...network,seconds:3}],['blindSpots',coverage],['hotspots',{radius:250,measure:'w'}]]){
    const plan=analysisPlan(loaded,{op,from:'points',...args});
    assert.equal(plan.nodes[0].config.targetLayer,plan.layers[0].id);
    assert(plan.datasets.result.rows.every(r=>r.geometry));
  }
  const original=emptyPlan('Map');
  original.sources=[points];original.layers=[{id:'heat',type:'Heatmap',map:'map',source:'points'}];
  const changed=revise(original,loaded.data,'把热力图改成六边形，再加一个按group统计的饼图',()=> 'extra');
  assert.equal(changed.layers[0].id,'heat');
  assert.equal(changed.layers[0].type,'H3');
  assert.equal(changed.nodes[0].config.dimension,'group');
  const deleted=revise(changed,loaded.data,'删除饼图');
  assert.deepEqual(deleted.filterBindings,[]);
  assert.equal(original.layers[0].type,'Heatmap');
  assert.throws(()=>revise(original,loaded.data,'隐藏热力图，删除不存在的图'));
  assert.equal(original.layers[0].visible,undefined);
});
test('track playback does not connect separate tracks, duplicate observations or missing points',()=>{
  const samples=[['a',2,2],['b',2,8],['a',1,1],['a',3,null],['a',4,4],['b',1,9],['b',2,7]]
    .map(([id,t,x])=>({id,t,x,y:0}));
  assert.deepEqual(trails(samples,points,{track:'id',period:'t'},4),[[[1,0],[2,0]]]);
  assert.deepEqual(trails(samples,points,{track:'id',period:'t'},1),[]);
});
