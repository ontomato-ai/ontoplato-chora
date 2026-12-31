import test from 'node:test';
import assert from 'node:assert/strict';
import {pointFeatures} from './point-data.mjs';
test('period selection precedes device deduplication and respects exact bucket keys',()=>{
 const config={device:'id',longitude:'x',latitude:'y',period:'hour'};
 const metric={columns:Object.values(config).map(key=>({key})),rows:[['A','a'],['B','b'],['A','b'],['A','b']].map(([id,hour])=>({id,hour,x:116,y:40}))};
 const ids=(s,device)=>pointFeatures(metric,config,s,device).features.map(f=>f.properties.device);
 assert.deepEqual(ids('a'),['A']);assert.deepEqual(ids('b'),['B','A']);assert.deepEqual(ids('c'),[]);assert.deepEqual(ids(null),['A','B']);
 assert.deepEqual(ids('b','B'),['B']);assert.deepEqual(ids('a','B'),[]);assert.deepEqual(ids(null,'A'),['A']);
 assert.ok(pointFeatures(metric,{...config,period:''},'a').error);
});
