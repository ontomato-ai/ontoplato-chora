import {test} from 'node:test';
import assert from 'node:assert/strict';
import {liveMetrics} from '../workbench/saved/metrics.mjs';
import {scopeInspection} from '../workbench/src/inspection-data.mjs';

test('live trend fills missing Beijing hours across midnight',()=>{
  const node={id:'time',component:'chora:TimeDistribution',config:{dimension:'hour',measure:'count'}};
  const inspections=['15:15','17:20'].map((time,i)=>({primaryKey:i,fields:{pump_id:'A',created_at:'2026-12-01T'+time+':00Z'}}));
  const result=liveMetrics([node],[],inspections,null);
  assert.deepEqual(result.time.rows.map(r=>[r.hour,r.count]),[
    ['2026-12-01T23:00:00+08:00',1],['2026-12-02T00:00:00+08:00',0],['2026-12-02T01:00:00+08:00',1]]);
});
test('range endpoints, devices and polygons intersect without collapsing the timeline',()=>{
  const hours=[0,3600000,7200000];
  const data={ids:['A','B'],hours,fields:{period:'hour',device:'device'},
    points:['A','B'].map((device,i)=>({properties:{device},geometry:{coordinates:[i,i]}})),
    reports:hours.map((t,i)=>({device:i===1?'B':'A',hour:new Date(t).toISOString()}))};
  const period=[0,3600000];
  assert.equal(scopeInspection(data,{period}).rows.length,2);
  const a=scopeInspection(data,{period,picked:'A'});
  assert.equal(a.rows.length,1);
  assert.deepEqual(a.series.map(r=>r.value),[1,0,1]);
  assert.equal(a.counts.get('B'),1);
  const b=scopeInspection(data,{ring:[[0.5,0.5],[2,0.5],[2,2],[0.5,2],[0.5,0.5]]});
  assert.equal(b.features.length,1);
  assert.deepEqual(b.rows,[data.reports[1]]);
});
