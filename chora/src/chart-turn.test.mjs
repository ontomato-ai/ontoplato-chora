import test from 'node:test';
import assert from 'node:assert/strict';
import {chartCommand,currentChart,restoreChart,chartResult} from './multi/chart-turn.mjs';
function sample(dimension,values){
 const rows=values.map((value,i)=>({[dimension]:value,trips:i+2}));
 const filters=new Map();
 return {p:{sources:[{id:'r'}],nodes:[{component:'ChoraBar',id:'bar',source:'r',config:{dimension}},{component:'ChoraTable',source:'r',id:'table'}]},filters,
 set:(id,f)=>f?filters.set(id,f):filters.delete(id),data:{value:{r:rows}},views:{get value(){return {table:{rows:rows.filter(r=>!filters.size||filters.get('bar').values.includes(r[dimension]))}}}}};
}
test('分类追问保存原始类型、还原及重置',()=>{
 for(const [field,values,text] of [['start_hour',[8,18],'切到傍晚六点'],['direction',['骑入','骑出'],'只看往外骑的'],['direction',['出发较多','到达较多'],'只保留到达比出发多的'],['name',['杜苏芮','摩羯'],'换成摩羯']]){
   const s=sample(field,values);
   restoreChart(s,chartCommand(s,text).selection);
   assert.equal(currentChart(s).value,values[1]);
   assert.equal(chartResult(s).facts.trips,3);
   restoreChart(s,chartCommand(s,'恢复全部').selection);
   assert.equal(chartResult(s).facts.trips,5);
   assert.throws(()=>restoreChart(s,{id:'bar',value:'missing'}));
 }
});
test('冲突、否定和新图请求不误筛',()=>{
 const s=sample('direction',['骑入','骑出']);
 for(const t of ['只看骑入和骑出','不要只看骑出','只看未知'])assert.equal(chartCommand(s,t).type,'unclearChart');
 for(const t of ['骑入有多少？','新建一张地图只看骑入'])assert.equal(chartCommand(s,t),undefined);
});
