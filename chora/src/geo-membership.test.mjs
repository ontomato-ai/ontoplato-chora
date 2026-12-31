import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose,evaluate} from '../geo-agent/compose.mjs';
import {deliveryData} from '../geo-agent/delivery.mjs';
import {validateScope} from '../geo-agent/scope.mjs';
import {verifiedEdges} from '../geo-agent/sources.mjs';
import {focusedRelations} from '../geo-agent/membership.mjs';
import {scoped} from './multi/model.mjs';

const shape={type:'Polygon',coordinates:[[[0,0],[4,0],[4,4],[0,4],[0,0]]]};
const data={
 region:[{id:'west',shape}],
 group:[{id:'one',region:'west',shape},{id:'two',region:'west',shape}],
 point:[{id:'out',region:'west',x:6,y:3,flag:0,amount:9},{id:'in',region:'west',x:2,y:3,flag:1,amount:4}],
 cell:[{id:'g1',region:'west',x:1,y:3},{id:'g2',region:'west',x:6,y:1}],
 link:[{id:'a',parent:'one',member:'out'},{id:'b',parent:'two',member:'in'}]
};
const keys=Object.keys(data);
const sources=keys.map(id=>({id,name:id,type:id,kind:'ontology',key:'id',
 display:{labels:Object.fromEntries(Object.keys(data[id][0]).map(k=>[k,k]))},
 ...'x' in data[id][0]?{x:'x',y:'y'}:'shape' in data[id][0]?{geometry:'shape'}:{}}));
const fk=(type,child,field)=>({parent:{type,field:'id'},child:{type:child,field}});
const bindings={sources,predicates:[],relations:[...['point','cell','group'].map(k=>fk('region',k,'region')),
 fk('point','link','member'),fk('group','link','parent')]};
const datasets=Object.fromEntries(keys.map(k=>[k,{rows:data[k],columns:Object.keys(data[k][0]).map(key=>({key}))}]));
const loaded={sources,data,datasets,warnings:[]};
const point={source:'point',id:'pins',type:'Point'};
const table={source:'point',id:'list',component:'ChoraTable',config:{targetLayer:'pins'}};
const spec={title:'分组核对',sources:keys,app:{},maps:[{id:'map',focus:{source:'group',id:'one'}}],
 layers:[{type:'Polygon',source:'group'},point,{type:'Point',source:'cell'}],nodes:[table]};
const plan=(s=spec)=>compose(s,loaded,bindings);
test('焦点通过唯一明细选中面外成员，独立点集合按相交裁剪，公共上级不会抢占明细',()=>{
 const p=plan();
 const result=deliveryData(p,loaded);
 assert.deepEqual(result.data.point,[data.point[0]]);
 assert.deepEqual(result.data.cell,[data.cell[0]]);
 assert.deepEqual(result.data.link,[data.link[0]]);
 assert.deepEqual(verifiedEdges(p,loaded,bindings),p.relations);
 assert.deepEqual(scoped(p,data,[]).pins.rows,result.data.point);
 assert.deepEqual(scoped(p,data,[]).list.rows,result.data.point);
 assert.equal(evaluate(p,result.data).layers.find(l=>l.id==='pins').count,1);
 const raw=structuredClone(p);
 raw.relations.unshift({from:'group',to:'point',kind:'intersects',direction:'both'});
 assert.equal(verifiedEdges(raw,loaded,bindings).length,raw.relations.length);
 assert.throws(()=>deliveryData(raw,loaded),/明细|成员/);
});
test('明细指向不存在的成员、目标缺少位置、地图漏点、表格过滤冲突都不能交付',()=>{
 const p=plan();
 for(const change of [{point:data.point.slice(1)},{point:[{...data.point[0],x:null},data.point[1]]}]){
  assert.throws(()=>deliveryData(p,{...loaded,data:{...data,...change}}),/成员|明细|位置/);
 }
 for(const item of [p.layers[1],p.nodes[0]]){
  const invalid=structuredClone(p);
  Object.assign([...invalid.layers,...invalid.nodes].find(t=>t.id===item.id),{where:'flag',equals:'1'});
  assert.throws(()=>deliveryData(invalid,loaded),/明细|成员|范围/);
 }
});
test('地图、指标和表格共用经核实的固定条件，保留数字零，字符串规范化与框选一致',()=>{
 const filter={where:'flag',equals:0};
 const count={id:'value',component:'ChoraFormula',source:'point',config:{operation:'SUM',measure:'amount'}};
 const input={...spec,maps:[{id:'map'}],layers:[{...point,...filter}],nodes:[{...table,...filter},{...count,...filter}]};
 const p=plan(input);
 const view=scoped(p,data,[]);
 for(const id of ['pins','value','list'])assert.deepEqual(view[id].rows,[data.point[0]]);
 assert.equal(validateScope('',p,loaded,bindings,{create:true}).tables[0].count,1);
 assert.equal(input.layers[0].equals,0);
 for(const bad of [{where:'missing',equals:'1'},{where:'flag'},{equals:'0'},{where:'id',equals:{}},{where:'flag',equals:null},
  {where:'__proto__',equals:'no'}]){
   assert.throws(()=>plan({...input,layers:[{...point,...bad}]}),/条件|可读|字段/);
   assert.throws(()=>plan({...input,nodes:[{...count,...bad}]}),/条件|可读|字段/);
 }
});
test('两个可用明细源有歧义时不推测，未注册为双向的外键不反转',()=>{
 const p=plan(),before=structuredClone(p);
 const links=p.relations.filter(r=>r.to==='link');
 const second={...p,sources:[...p.sources,{...bySource(p,'link'),id:'alternate',type:'other'}],
   relations:p.relations.concat(links.map(r=>({...r,to:'alternate'})))};
 assert.throws(()=>focusedRelations(second),/多条明细/);
 const edge={kind:'intersects',direction:'both',from:'group',to:'point'};
 const oneWay={...p,relations:[edge,...p.relations.map(r=>r.from==='point'?{...r,direction:'forward'}:r)]};
 assert(focusedRelations(oneWay).includes(edge));
 assert.deepEqual(p,before);
});
function bySource(p,id){return p.sources.find(s=>s.id===id)}
test('条件为 false 时只交付命中行，全量底层与高亮并存时保留完整来源',()=>{
 const rows=data.point.map(row=>({...row,flag:Boolean(row.flag)}));
 const input={sources:[bySource(loaded,'point')],data:{point:rows},datasets:{point:datasets.point},warnings:[]};
 const match={...point,where:'flag',equals:false};
 const make=layers=>compose({title:'点位',sources:['point'],app:{},layers,nodes:[]},input,bindings);
 assert.deepEqual(deliveryData(make([match]),input).data.point,[rows[0]]);
 const overlay=make([{...point,id:'base'},match]);
 assert.deepEqual(deliveryData(overlay,input).data.point,rows);
 assert.deepEqual(scoped(overlay,input.data,[]).pins.rows,[rows[0]]);
});
