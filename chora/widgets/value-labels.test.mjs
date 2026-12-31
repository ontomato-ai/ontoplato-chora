import test from 'node:test';
import assert from 'node:assert/strict';
import {chartValues,valueText} from './value-labels.mjs';

test('有效值保留零和微小数，不将空值、非有限值补零',()=>{
 assert.deepEqual([0,571790,-0.000001,null,NaN,Infinity].map(valueText),['0','571,790','-0.000001','','','']);
});
test('折线取观测值，散点取两个坐标，饼图沿用渲染器占比',()=>{
 for(const [type,value,text] of [['line',[1680000000,0],'0'],['bar',-2,'-2'],['scatter',[1,2],'1, 2'],['pie',25,'25 · 12.5%']]){
  const s={type,data:[value]};
  chartValues({series:[s]});
  assert.equal(s.label.formatter({seriesType:type,value,percent:12.5}),text);
  assert.ok(s.labelLayout.hideOverlap);
  assert.deepEqual(s.data,[value]);
 }
});
test('双环保持原有半径和两组值，直方图标注不遮挡点击，窄分箱不强排',()=>{
 const series=[{type:'pie',radius:['75%','90%']},{type:'pie',radius:['56%','72%']}];
 const rect={type:'rect',shape:{width:42,x:10,y:15}};
 const custom={type:'custom',encode:{y:2},renderItem:()=>rect};
 chartValues({series:[...series,custom]});
 assert.deepEqual(series.map(s=>s.radius[0]),['75%','56%']);
 assert.equal(series[1].label.formatter({value:3,percent:20}),'3');
 const [bar,label]=custom.renderItem({},{value:i=>i===2?0:99}).children;
 assert.equal(bar,rect);
 assert.equal(label.style.text,'0');
 assert.equal(label.silent,true);
 rect.shape.width=4;
 assert.equal(custom.renderItem({},{value:()=>111}),rect);
});
test('首根柱顶值接近坐标上限时避免内置刻度与实际值叠印',()=>{
 const option={series:[{type:'bar',data:[596]}],yAxis:{axisLabel:{inside:true,showMaxLabel:true}}};
 chartValues(option);
 assert.equal(option.yAxis.axisLabel.showMaxLabel,false);
 assert.equal(option.series[0].label.formatter({seriesType:'bar',value:596}),'596');
});

test('仅气压折线按观测范围展示，不平滑推算峰谷',()=>{
 for(const name of ['摩羯（百帕）','订单数']){
   const s={type:'line',name,smooth:true},yAxis={};
   chartValues({xAxis:{type:'time'},yAxis,series:[s]});
   assert.equal(s.smooth,name==='订单数');
   assert.equal(yAxis.min,name==='订单数'?undefined:'dataMin');
 }
});
