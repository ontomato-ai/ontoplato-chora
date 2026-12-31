import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateNodes,initialFlow,resultData} from './app-flow.mjs';

test('independent source aliases, one-to-many join, filter and Beijing hour survive JSON round trip',()=>{
  const records=new Map([
    ['devices',{fields:['id','x','y'],rows:[{id:'P2',x:116,y:39},{id:null,x:0,y:0}]}],
    ['reports',{fields:['device','time'],rows:[
      {device:'P2',time:'2026-12-09T10:05:00Z'},{device:'P2',time:'2026-12-09T10:59:00Z'},{device:null}]}]
  ]);
  const f=initialFlow('devices',{longitude:'x',latitude:'y',category:'id'});
  f.nodes.push({id:'s2',kind:'source',type:'reports'},{id:'s3',kind:'join',left:'s1',right:'s2',lkey:'s1.id',rkey:'s2.device'},
    {id:'s4',kind:'filter',input:'s3',field:'s1.id',value:'P2'});
  f.mapping.time='s2.time';f.output='s4';
  const saved=JSON.parse(JSON.stringify(f)),r=evaluateNodes(saved.nodes,records);
  assert.equal(r.get('s3').rows.length,2);
  const features=resultData(saved,r);
  assert.deepEqual(features.map(x=>x.properties.time),['2026-12-09 18','2026-12-09 18']);
  assert.equal(features[0].properties.category,'P2');
  assert.equal(evaluateNodes([{...f.nodes[0],id:'a'},{...f.nodes[0],id:'b'},
    {id:'j',kind:'join',left:'a',right:'b',lkey:'a.id',rkey:'b.id'}],records).get('j').rows.length,1);
  assert.throws(()=>resultData({...saved,mapping:{...saved.mapping,label:'private'}},r),/字段映射/);
});
