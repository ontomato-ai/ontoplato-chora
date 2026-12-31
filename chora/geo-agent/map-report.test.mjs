import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan,scoped} from '../src/multi/model.mjs';
import {arrangePage} from './page-layout.mjs';
import {withMapReport} from './map-report.mjs';
import {checkLinks} from '../src/multi/linkage.mjs';
function sample(){
 const p=emptyPlan();
 p.sources=[{kind:'ontology',type:'grid',name:'网格',id:'grid',x:'x',y:'y',key:'id',display:{labels:{id:'编号',x:'经度',y:'纬度',name:'名称',flow:'流向',trips:'骑行次数',source_shape:'原始几何'}}}];
 p.layers=[{source:'grid',id:'dots',name:'点位',type:'Point',map:'map',visible:true}];
 const data={grid:['A','B','A'].map((flow,i)=>({flow,name:String(i),id:String(i),trips:i+1,x:i,y:i}))};
 return {p,data};
}
test('原生统计、分组和明细共享筛选，重复修改不增加组件',()=>{
 const {p,data}=sample(),q=arrangePage(withMapReport(p,{data}));
 assert.deepEqual(q.nodes.map(n=>n.component),['ChoraFormula','ChoraFormula','ChoraBar','ChoraTable']);
 assert.equal(q.nodes[1].config.measure,'trips');
 assert.equal(q.nodes[2].config.dimension,'flow');
 assert(!q.nodes[3].config.displayColumns.includes('source_shape'));
 assert.equal(q.nodes[3].config.targetLayer,'dots');
 checkLinks(q,[]);
 assert.deepEqual(withMapReport(q,{data}),q);
 assert.equal(p.nodes.length,0);
 const result=scoped(q,data,[{owner:q.nodes[2].id,source:'grid',field:'flow',kind:'values',values:['A']}]);
 for(const n of [q.layers[0],q.nodes[0],q.nodes[1],q.nodes[3]])assert.equal(result[n.id].rows.length,2);
});
test('条件图层与自选图表保持一致，热力不绑定行定位',()=>{
 const {p,data}=sample();
 Object.assign(p.layers[0],{type:'Heatmap',where:'flow',equals:'A'});
 p.nodes.push({id:'trend',component:'ChoraPie',name:'占比',side:'right',source:'grid',where:'flow',equals:'A',config:{dimension:'name'}});
 const q=arrangePage(withMapReport(p,{data}));
 assert.equal(q.nodes.length,4);
 assert(q.nodes.every(n=>n.where==='flow'&&n.equals==='A'));
 assert(!q.nodes.at(-1).config.targetLayer);
 assert.deepEqual(q.nodes[0],p.nodes[0]);
});
test('不产生伪造的业务指标，缺值时跳过求和，空表仍保留明细',()=>{
 const {p,data}=sample();
 data.grid[0].trips=null;
 for(const rows of [data.grid,[]]){
  const q=arrangePage(withMapReport(p,{data:{grid:rows}}));
  assert.equal(q.nodes.length,3);
  assert(q.nodes.every(n=>n.config.operation!=='SUM'));
 }
 p.layers[0].visible=false;
 assert.deepEqual(withMapReport(p,{data}),p);
});
