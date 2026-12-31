import test from 'node:test';
import assert from 'node:assert/strict';
import {layerStatistics,pointReport} from './result.mjs';

function make(title,values){
 const rows=values.map(([name,x],i)=>({name,index:i+1,values:[x]}));
 return {title,side:'地图',listed:true,fields:[{name:'PM2.5'}],counts:[rows.length,0,0],groups:[rows,[],[]]};
}
const sample=()=>[make('高污染时段（13:00）',[['农展馆',412],['顺义',424],['万柳',445]]),
 make('低污染时段（16:00）',[['奥体中心',10],['东四',5],['官园',15],['农展馆',12],['顺义',7],['万柳',7]])];
test('筛选与圈选交集，跨图层数量不去重，重算并保留独立解释',()=>{
 const a=layerStatistics(sample(),'两个时段分别占百分之几，合计、平均值差多少？','共 99 个站点。\n|高污染|99|\n**提示**：不同日期的浓度不能代表长期趋势。');
 assert.deepEqual(a.table.slice(1),[['记录数','3','6'],['占比','约33.33%','约66.67%'],['合计','1281','56'],['平均值','427','约9.33']]);
 assert.match(a.notes.join(''),/417.67/);
 assert.equal(a.body,'**提示**：不同日期的浓度不能代表长期趋势。');
});
test('阈值与百分之几并存，分母仅为目标图层，严格大于排除边界',()=>{
 const a=layerStatistics(sample(),'低污染时段超过 10 的有几个？占这个时段的百分之几？平均值是多少？');
 assert.deepEqual(a.table.slice(1),[['命中数','2'],['层内总数','6'],['占比','约33.33%'],['平均值','13.5']]);
 assert.equal(layerStatistics(sample(),'低污染时段至少10，平均值和占比').table[1][1],'3');
 assert.equal(layerStatistics(sample(),'超过 10% 的平均值'),undefined);
});
test('中文前三逐层独立排名，边界并列标出并按记录顺序取值',()=>{
 const s=sample();
 const a=layerStatistics(s,'两个时段最高的前三个站点分别是谁，有并列吗？');
 assert.deepEqual(a.table.slice(-3),[['第1位','万柳 445','官园 15'],['第2位','顺义 424','农展馆 12'],['第3位','农展馆 412','奥体中心 10']]);
 assert.equal(pointReport(s[1],'前三名').selected.length,3);
 s[1].groups[0][4].values[0]=10;
 assert.match(layerStatistics(s,'前3名').table.at(-1)[2],/奥体中心 10（2 条并列）/);
});
test('零分母、缺失、证据不完整、不同单位与不同指标不混算',()=>{
 const s=sample();
 s[1]=make('低污染时段',[]);
 assert.equal(layerStatistics(s,'低污染时段超过10的占比').table.at(-1)[1],'—');
 s[1]=make('低污染时段',[['a',null],['b',10]]);
 assert.equal(layerStatistics(s,'平均值').table.at(-1)[2],'10');
 s[1].counts[0]++;
 assert.equal(layerStatistics(s,'平均值'),undefined);
 assert.equal(layerStatistics(sample(),'合计占总量的比例'),undefined);
 const other=sample();other[0].fields[0].unit='米';
 assert.equal(layerStatistics(other,'平均值'),undefined);
});
test('去除重复计数后保留日期、持续时间和业务说明',()=>{
 const explanation='**为什么不能说长期在改善**：2016-12-21 13:00 和 2016-12-22 16:00 两者相隔 27 小时。';
 assert.equal(layerStatistics(sample(),'平均值', '共有 9 条记录。'+explanation).body,explanation);
});
