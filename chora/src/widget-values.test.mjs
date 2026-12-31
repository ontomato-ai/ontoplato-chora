import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregate,buckets,filteredRows,formatCardNumber,binLabeler} from './widget-values.mjs';
test('分档标签去掉浮点尾数，相邻边界过近时保留可区分的值',()=>{
 const bins=buckets([8,105],10);
 assert.equal(binLabeler(bins)(bins[4].low),'46.8');
 const close=buckets([1,1+Number.EPSILON],1),format=binLabeler(close);
 assert.notEqual(format(close[0].low),format(close[0].high));
});
test('地图指标仅格式化显示，不缩放百分数，不把非零小数显示为零',()=>{
 assert.deepEqual([0,12345,73.0497456,0.000012345,'—'].map(formatCardNumber),['0','12,345','73.05','0.0000123','—']);
});
const rows=[-1,null,0,2,3].map((v,i)=>({v,category:i%2?'A':'B'}));
test('row count includes nulls; numeric aggregates exclude nulls and keep zeros',()=>{
 assert.deepEqual(['COUNT','SUM','AVG','MIN','MAX'].map(op=>aggregate(rows,'v',op)),[5,4,1,-1,3]);
 assert.equal(aggregate([],'v','AVG'),null);
 assert.throws(()=>aggregate([{v:'3'}],'v','SUM'));
});
test('equal-width bins partition numeric rows once, include the maximum and support constants',()=>{
 const bins=buckets([-1,0,1,2,3],2);
 assert.deepEqual(bins.map(b=>b.count),[2,3]);assert.deepEqual(buckets([],4),[]);
 assert.deepEqual(buckets([2,2],4),[{low:2,high:2,closed:true,count:2}]);
 assert.throws(()=>buckets([0],0));
});
test('table and formula intersect numeric ranges, bins and categorical keys',()=>{
 const metric={rows,columns:[{key:'v'},{key:'category'}]},cfg={measure:'v',category:'category'};
 const inputs={selectedCategory:'B',minimum:0,maximum:3,selectedBin:JSON.stringify({low:0,high:3,closed:false})};
 assert.deepEqual(filteredRows(metric,cfg,inputs).map(r=>r.v),[0]);
 assert.deepEqual(filteredRows(metric,cfg,{minimum:0,maximum:0}).map(r=>r.v),[0]);
});
