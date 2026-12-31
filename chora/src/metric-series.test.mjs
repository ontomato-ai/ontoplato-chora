import test from 'node:test';
import assert from 'node:assert/strict';
import {chartSeries,periodShare} from './metric-series.mjs';
const config={dimension:'key',measure:'n'};
const series=(rows,temporal=false)=>chartSeries({columns:[{key:'key'},{key:'n'}],rows},config,temporal);
test('categorical metric keeps zero and rejects unaggregated or mistyped values',()=>{
  assert.equal(series([{key:'A',n:0}]).series[0].value,0);
  assert.equal(series([{key:'A',n:1},{key:'A',n:2}]).error,'duplicate');
  for(const n of [-1,null,'2',Infinity])assert.equal(series([{key:'A',n}]).error,'values');
});
test('time distribution orders instants while retaining the original selection key',()=>{
  const a='2026-12-10T01:00:00+08:00',b='2026-12-09T21:00:00Z';
  assert.deepEqual(series([{key:b,n:1},{key:a,n:2}],true).series.map(d=>d.key),[a,b]);
  assert.equal(series([{key:'2026-12-10 18:00',n:2}],true).error,'time');
});

test('period-bound shares sum measures and preserve selection keys',()=>{
  const metric={columns:['key','n','bucket'].map(key=>({key})),rows:[
    {key:'A',n:7,bucket:'early'},{key:'A',n:1,bucket:'late'},{key:'B',n:2,bucket:'late'}]};
  const values=period=>periodShare(metric,{...config,period:'bucket'},period).series.map(r=>[r.key,r.value]);
  assert.deepEqual(values('late'),[['A',1],['B',2]]);
  assert.deepEqual(values(null),[['A',8],['B',2]]);
  assert.deepEqual(values('empty'),[]);
});
