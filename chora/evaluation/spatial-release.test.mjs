import test from 'node:test';
import assert from 'node:assert/strict';
import {compareReads,compareVisits,fingerprint} from './spatial-release.mjs';

const device='pump_demo_device',report='pump_demo_inspection';
const pump={id:'D1',name:'泵',latitude:39,longitude:116,alarm_state:'ALARM'};
const log={id:'R1',created_at:'2026-12-11T09:12:00+08:00',note:'检查',pump_id:'D1',order_id:null};
const linked={...log,id:'R2',order_id:'W1'};
const expected={[device]:fingerprint(device,[pump]),[report]:fingerprint(report,[log,linked])};
const ready=(type,rows)=>({status:'ready',value:{total:expected[type].count,
  rows:rows.map(fields=>({primaryKey:fields.id,className:type,fields}))}});
const devices=ready(device,[{...pump,latitude:'39',longitude:'116'}]);
const first=ready(report,[{...log,order_id:'',created_at:'2026-12-11T01:12:00Z'}]);

test('正常访问与隔离访问须读取相同提交、组件和本体字段，两轮均检查自动请求',()=>{
  const visit={appId:'a',commit:'c',revision:4,definitionSha256:'p',mapVersion:'1',mapDigest:'m',
    data:expected,requests:{assistant:0,workspaces:0,'app-builder':0}};
  compareVisits(visit,structuredClone(visit));
  for(const field of ['appId','commit','revision','definitionSha256','mapVersion','mapDigest'])
    assert.throws(()=>compareVisits(visit,{...visit,[field]:'changed'}),/已变化/);
  const changed={...expected,[report]:fingerprint(report,[log,{...linked,order_id:'W2'}])};
  assert.throws(()=>compareVisits(visit,{...visit,data:changed}),/已变化/);
  for(const key of Object.keys(visit.requests)){
    const early={...visit,requests:{...visit.requests,[key]:1}};
    assert.throws(()=>compareVisits(early,visit),/请求了/);
    assert.throws(()=>compareVisits(visit,early),/请求了/);
  }
});

test('坐标、时间与空关联按现有显示口径比对，包含分页与整页替换',()=>{
  compareReads(expected,[devices,first,ready(report,[linked])]);
  compareReads(expected,[devices,first,ready(report,[linked,log])]);
});
test('即使总数相同也能发现错误的设备、工单、时间和明细',()=>{
  for(const change of [{order_id:'W2'},{pump_id:'D2'},{created_at:'2026-12-11T01:12:01Z'},{note:'其他'}])
    assert.throws(()=>compareReads(expected,[devices,first,ready(report,[{...linked,...change}])]),/与本体不同/);
});
test('缺失来源、重复、未完分页和无权读取均失败',()=>{
  assert.throws(()=>compareReads(expected,[devices]),/未重新读取/);
  assert.throws(()=>compareReads(expected,[devices,first,first]),/重复/);
  assert.throws(()=>compareReads(expected,[devices,devices,first]),/重复/);
  assert.throws(()=>compareReads(expected,[devices,first]),/与本体不同/);
  assert.throws(()=>compareReads(expected,[devices,{status:'forbidden'}]),/未就绪/);
});
test('无效业务字段不折算为空值',()=>{
  const {order_id,...missing}=log;
  assert.throws(()=>fingerprint(report,[missing]),/字段缺失/);
  assert.throws(()=>fingerprint(device,[{...pump,longitude:''}]),/无效坐标/);
  assert.throws(()=>fingerprint(report,[{...log,created_at:'?'}]),/无效时间/);
});
