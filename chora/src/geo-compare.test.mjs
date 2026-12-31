import test from 'node:test';
import assert from 'node:assert/strict';
import {comparisonInput,comparisonMenu,comparisonPlan} from '../geo-agent/compare.mjs';
import {checkEffects,effectHints,effectIntent,preparePair} from '../geo-agent/effects.mjs';
import {compose,evaluate} from '../geo-agent/compose.mjs';
import {deliveryData} from '../geo-agent/delivery.mjs';
import {checkCoverage} from '../geo-agent/capabilities.mjs';
import {validateScope} from '../geo-agent/scope.mjs';
import {scoped} from './multi/model.mjs';

const polygon={type:'Polygon',coordinates:[[[0,0],[2,0],[2,2],[0,0]]]};
const areas=[0,1,2].map(code=>({code,shape:polygon,title:'重复名称',available:code!==1,level:20*code}));
const legs=[1,1,2].map((zone,k)=>({index:k,zone,lon:0,lat:0,to_lon:k+1,to_lat:3}));
const owner={id:'blocks',name:'区域',type:'blocks',kind:'ontology',key:'code',geometry:'shape',
 display:{labels:{code:'编号',shape:'边界',level:'请求（条）',title:'标题',available:'可用'}}};
const child={id:'links',name:'链路',type:'links',kind:'ontology',key:'index',x:'lon',y:'lat',
 display:{labels:{index:'编码',zone:'所属区域',lon:'经度',lat:'纬度',to_lon:'终点经度',to_lat:'终点纬度'}}};
const sources=[owner,child],fields=Object.fromEntries(sources.map(s=>[s.id,
 Object.entries(s.display.labels).map(([name,label])=>({name,label,type:name==='level'?'double':'varchar'}))]));
const bindings={sources,fields,relations:[{parent:{type:'blocks',field:'code'},child:{type:'links',field:'zone'}}],predicates:[]};
const loaded={sources,data:{blocks:areas,links:legs},datasets:Object.fromEntries(sources.map(s=>[s.id,
 {columns:Object.keys(s.display.labels).map(key=>({key}))}])),warnings:[]};
const question='双图分别选择区域，同步平移缩放，在顶部显示请求和飞线数量';
const want=effectIntent(question);
const {flows}=effectHints(want,bindings);
const menu=comparisonMenu(bindings,flows);
const request={...menu.create,compare:{...menu.create.compare,left:0,right:1,metrics:['level'],labelField:'title',flagField:'available'}};
function build(raw=request,rows=loaded){
 const input=comparisonInput(raw,menu.paths);
 const notes=[];
 const p=compose(comparisonPlan(input,rows,want,notes),rows,bindings);
 preparePair(p,want,notes);
 const data=deliveryData(p,rows);
 validateScope(question,p,data,bindings,{create:true,independent:true});
 checkCoverage(question,p,data,bindings);
 const summary=evaluate(p,data.data);
 checkEffects(p,want,data,summary);
 return {p,summary,data:data.data,notes};
}
const choose=(side,id)=>({owner:side+'Choice',source:'blocks',field:'code',values:[id]});
test('两个选择器按主键而非重名或面相交配对，初始值 0 和零条流向均有效',()=>{
 assert(want.choose&&want.sync);
 const {p,data,summary}=build();
 assert.equal(data.blocks.length,3);
 assert.equal(data.links.length,3);
 assert.deepEqual(summary.layers.map(l=>l.count),[1,0,0,1,2,2]);
 assert.deepEqual(summary.widgets.map(n=>n.selected??n.value),[0,0,0,1,20,2]);
 for(const [filters,left,right] of [[[choose('left',2)],2,1],[[choose('left',1),choose('right',1)],1,1],
   [[choose('left',2),choose('right',0)],2,0],[[choose('right',2)],0,2],[[],0,1]]){
   const views=scoped(p,data,filters);
   for(const [side,id] of [['left',left],['right',right]]){
     assert.equal(views[side+'Choice'].rows.length,3);
     for(const key of ['Area','Value0'])assert.deepEqual(views[side+key].rows,[areas[id]]);
     for(const key of ['Arc','Origins','Count'])assert.deepEqual(views[side+key].rows,legs.filter(l=>l.zone===id));
   }
 }
});
test('可选对象缺引用、缺数值、无效坐标或非法初始值时停止，含初始范围外记录',()=>{
 assert.equal(comparisonMenu({...bindings,relations:[]},flows),undefined);
 assert.throws(()=>comparisonInput(request,[...menu.paths,...menu.paths]),/唯一/);
 for(const change of [{left:'0'},{left:9},{metrics:['bad']},{metrics:['level','level']},{metrics:[]},
  {labelField:'__proto__'},{flagField:'level'},{source:'not_found'},{layers:[]}]){
   assert.throws(()=>build({...request,compare:{...request.compare,...change}}));
 }
 for(const [key,patch] of [['blocks',{shape:null}],['blocks',{level:null}],['links',{zone:44}],['links',{to_lat:91}],['links',{to_lat:0,to_lon:0}]]){
   const changed=structuredClone(loaded);
   Object.assign(changed.data[key].at(-1),patch);
   assert.throws(()=>build(request,changed),/几何|指标|关联|终点/);
 }
});
test('明确的双侧联动不能退化为静态面、跨侧过滤或无初始项的全量结果',()=>{
 const {p,data,summary}=build();
 for(const mutate of [
   q=>{q.maps[0].focus={source:'blocks',id:1}},
   q=>{q.filterBindings.find(r=>r.from==='leftChoice').targets.push('rightArc')},
   q=>{q.nodes.find(n=>n.id==='leftValue0').where='code'},
   q=>{q.nodes=q.nodes.filter(n=>n.component!=='ChoraCategoryControl')},
   q=>{q.layers.find(l=>l.id==='leftArc').visible=false}
 ]){
   const q=structuredClone(p);
   mutate(q);
   assert.throws(()=>checkEffects(q,want,{data},summary));
 }
 const {notes}=build({...request,compare:{...request.compare,left:undefined,right:undefined}});
 assert(notes.some(v=>v.includes('主键排序')));
});
test('列名称末字和并列连词不构成求和指令，明确的求和仍需 SUM',()=>{
 const {p}=build();
 assert.doesNotThrow(()=>checkCoverage('显示请求和飞线数量',p,loaded,bindings));
 assert.throws(()=>checkCoverage('请求求和',p,loaded,bindings),/请求/);
});
