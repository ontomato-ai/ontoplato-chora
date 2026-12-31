import test from 'node:test';
import assert from 'node:assert/strict';
import {checkFields} from './field-check.mjs';

function setup(measure='daily_total'){
 const stations={id:'stations',display:{labels:{id:'站点',daily_total:'日客流'},derived:[]}};
 const districts={id:'districts',display:{labels:{id:'行政区',geometry:'边界'},derived:[]}};
 const plan={sources:[stations,districts],layers:[{
   id:'districts-fill',source:'districts',aggregate:'stations',geometry:'geometry',measure
 }]};
 const loaded={sources:[stations,districts]};
 return {plan,loaded};
}

test('汇总图层的度量按 aggregate 来源校验',()=>{
 const {plan,loaded}=setup();
 assert.equal(checkFields(plan,loaded),undefined);
});

test('汇总图层的几何仍按图层主来源校验',()=>{
 const {plan,loaded}=setup();
 plan.layers[0].geometry='daily_total';
 assert.throws(()=>checkFields(plan,loaded),/图层使用了不可读字段/);
});

test('汇总图层拒绝 aggregate 来源中不存在的度量',()=>{
 const {plan,loaded}=setup('missing_total');
 assert.throws(()=>checkFields(plan,loaded),/图层使用了不可读字段/);
});

test('缺少 aggregate 来源时拒绝汇总度量',()=>{
 const {plan,loaded}=setup();
 plan.layers[0].aggregate='unknown';
 assert.throws(()=>checkFields(plan,loaded),/图层使用了不可读字段/);
});
