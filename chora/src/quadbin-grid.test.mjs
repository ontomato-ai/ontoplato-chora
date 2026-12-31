import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateGrid,gridGeoJSON} from './quadbin-grid.mjs';
import {initialDesign} from './panel-design.mjs';
import {executeFlow,newFlow,validFlow} from './workflow.mjs';

const a={id:'A',longitude:116.3,latitude:39.98};
const reports=[{id:'i1',device:'A',time:'2026-12-09T10:00:00Z'},{id:'i2',device:'A',time:'2026-12-10T10:00:00Z'}];
test('Quadbin uses WGS84 points, counts distinct IDs and exports closed polygons',()=>{
  const rows=[{device:a,inspection:reports[0]},{device:a,inspection:reports[0]},{device:{...a,id:'B'}},{device:{...a,latitude:null}}];
  const cells=aggregateGrid(rows,14);
  assert.equal(cells.length,1);
  const {properties,geometry}=gridGeoJSON(cells).features[0];
  assert.deepEqual(properties,{quadbin:'48e7904edaffffff',devices:2,reports:1});
  assert.deepEqual(geometry.coordinates[0][0],geometry.coordinates[0].at(-1));
  assert.throws(()=>aggregateGrid(rows,28));
});
test('device-chart time selection filters report counts while preserving the grid device',()=>{
  const workflow=newFlow();
  for(const [key,inputs] of Object.entries({device:{},inspection:{},join:{device:'device',inspection:'inspection'},grid:{source:'join'},map:{source:'grid'},time:{source:'join'}}))workflow.nodes[key]={x:0,y:0,inputs};
  const d={...initialDesign,workflow,bucket:'day'};
  assert.equal(validFlow(workflow),true);
  assert.equal(executeFlow(d,[a],reports).grid[0].reports,2);
  const r=executeFlow(d,[a],reports,null,'2026-12-09','2026-12-09');
  assert.equal(r.grid[0].reports,1);assert.equal(r.grid[0].devices,1);assert.deepEqual(r.map,[a]);
  workflow.nodes.grid.inputs.source='map';assert.equal(validFlow(workflow),false);
});

import {exportProject,importProject} from './workflow-project.mjs';
test('workflow project carries definitions only; invalid files cannot replace the draft',()=>{
  const workflow=newFlow();workflow.nodes.device={x:0,y:1,inputs:{}};
  const design={...initialDesign,workflow};
  assert.deepEqual(importProject(exportProject({...design,rows:[{id:'private'}]})),design);
  assert.throws(()=>importProject('{"type":"FeatureCollection"}'));
  const invalid=JSON.parse(exportProject(design));invalid.panel.workflow.nodes.device.inputs={source:'map'};
  assert.throws(()=>importProject(JSON.stringify(invalid)));
});

test('通用网格按主键去重，旧工作流忽略位置无效的关联行',()=>{
  const bad={...a,latitude:null};
  const cells=aggregateGrid([{device:a,inspection:{id:'valid'}},{device:bad,inspection:{id:'invalid'}}],14,true);
  assert.deepEqual(cells[0].ids,[a.id]);
  assert.equal(cells[0].reports,1);
});
