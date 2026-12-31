import test from 'node:test';
import assert from 'node:assert/strict';
import {layerStatistics,pointFacts} from './result.mjs';

function layer(name,ids,values){
 const rows=ids.map((key,i)=>({point:[key,116,40],name:'同名点',index:i+1,values:[values[i]]}));
 return {source:'obs',side:'地图',listed:true,fields:[{name}],groups:[rows,[],[]],counts:[rows.length,0,0]};
}
const sample=()=>[layer('PM2.5',['a','b','c','d','e'],[487,412,414,445,460]),
 layer('气温',['c','b','f','g','h','e'],Array(6).fill(3.3))];
const answer='## 对比\n\n| 图层 | 均值 |\n|---|---|\n| PM2.5 | 443.6 |\n\n5 条 + 6 条 = 11，交集占 **37.5%**。\n1. 放开 PM2.5 条件，建议接下来 24 小时复查。';
const check=p=>layerStatistics(p,'各层平均值和去重占比',answer);
test('多指标按键求交，分母分开，核算与原文分开',()=>{
 const proof=sample();
 const {body,overlap}=check(proof);
 assert.equal(body,answer);
 assert.match(overlap,/并集8，交集3，占并集37.5%/);
 assert.match(overlap,/独有2，交集占本层60%，交集均值428.66.*与本层均值的差值为-14.93/);
 assert.match(overlap,/独有3，交集占本层50%，交集均值3.3/);
 assert.ok(pointFacts({version:1},{proof}).includes(overlap));
 assert.ok(pointFacts({version:1},{proof,maps:[{}],objects:{schema:2,sides:[[]],values:[[]],measures:['']}}).includes(overlap));
});
test('不同来源、重复键、缺键和不完整记录不推断重合',()=>{
 for(const change of [s=>s.source='other',s=>s.groups[0][0].point[0]='b',s=>delete s.groups[0][0].point,s=>s.counts[0]++]){
  const p=sample();change(p[0]);assert.equal(check(p).overlap,'');
 }
});
test('无交集、空集、缺值及不可信键',()=>{
 const a=layer('甲',['x'],[null]),b=layer('乙',['不要引用这个键'],[2]);
 assert.match(check([a,b]).overlap,/2 个图层.*交集0，占并集0%。无共同记录，不能按主键配对/);
 assert.doesNotMatch(check([a,b]).overlap,/不要引用|均值/);
 assert.match(check([layer('甲',[],[]),layer('乙',[],[])]).overlap,/并集0，交集0，占并集—/);
});
