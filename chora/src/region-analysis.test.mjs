import test from 'node:test';
import assert from 'node:assert/strict';
import {readBoundaries,regionCounts} from './region-analysis.mjs';
import {executeFlow,newFlow} from './workflow.mjs';
import {exportProject,importProject} from './workflow-project.mjs';
import {initialDesign} from './panel-design.mjs';
const box=(x,y,w)=>[[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]];
const region=(id,type,coordinates)=>({type:'Feature',id,properties:{name:id},geometry:{type,coordinates}});
const boundary=readBoundaries({type:'FeatureCollection',features:[
  region('west','Polygon',[box(0,0,4),box(1,1,1)]),
  region('east','MultiPolygon',[[box(4,0,2)],[box(10,0,1)]])
]});
const point=(id,x,y)=>({device:{id,longitude:x,latitude:y},inspection:{id:'r'+id}});
test('shared edges, holes, multipolygons, empty regions and duplicate reports',()=>{
 const shared=point('border',4,1);
 const {areas,matched}=regionCounts([shared,shared,point('hole',1.5,1.5),point('multi',10.5,0.5),point('unknown',null,0)],boundary);
 assert.deepEqual(areas.map(r=>[r.region,r.devices,r.reports]),[['west',1,1],['east',2,2]]);
 assert.equal(matched.length,3);assert.ok(regionCounts([],boundary).areas.every(r=>r.devices===0));
});
test('invalid imported boundaries rejected; properties outside name stripped',()=>{
 const bad=structuredClone(boundary);bad.features[1].id='west';assert.throws(()=>readBoundaries(bad));
 bad.features.pop();bad.features[0].geometry.coordinates[0].pop();assert.throws(()=>readBoundaries(bad));
 const clean=structuredClone(boundary);clean.features[0].properties.other='ignore';assert.deepEqual(readBoundaries(clean),boundary);
});
test('project roundtrip and time selection on region map',()=>{
 const f=newFlow();f.boundaries=boundary;
 for(const [k,inputs] of Object.entries({device:{},inspection:{},join:{device:'device',inspection:'inspection'},region:{source:'join'},time:{source:'join'},map:{source:'region'}}))f.nodes[k]={x:0,y:0,inputs};
 const d=importProject(exportProject({...initialDesign,workflow:f,bucket:'day'}));
 const r=executeFlow(d,[point('a',0.5,0.5).device],[{id:'r1',device:'a',time:'2026-12-09T10:00:00Z'},{id:'r2',device:'a',time:'2026-12-10T10:00:00Z'}],null,'2026-12-09','2026-12-09');
 assert.deepEqual(r.grid.map(g=>[g.devices,g.reports]),[[1,1],[0,0]]);assert.equal(r.map.length,1);
 const east=executeFlow(d,[point('a',0.5,0.5).device],[],null,'','','east');
 assert.equal(east.map.length,0);assert.equal(east.reports.length,0);
});
