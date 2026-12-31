import test from 'node:test';
import {comparisonStrip} from './board-view.mjs';
import assert from 'node:assert/strict';
import {boardCards,pairsFor,reading,portion} from './dashboard.mjs';

const metric={id:'value',component:'ChoraFormula',name:'需求',source:'grid',config:{measure:'amount',operation:'SUM'}};
const total=rows=>reading(metric,{value:{rows}});
test('初始范围占比要求正分母、同一批可见记录、非负求和或计数',()=>{
 const rows=[{amount:3},{amount:1},{amount:null}];
 const base=total(rows);
 assert.equal(portion(total(rows.slice(1)),base),1/4);
 assert.equal(portion(total([{amount:1}]),base),null);
 assert.equal(portion(total([]),base),null);
 assert.equal(portion(base,base),1);
 assert.equal(portion({...base,operation:'MAX'},base),null);
 assert.equal(portion(total(rows.slice(1)),total([...rows,{amount:-1}])),null);
 assert.equal(portion(total([]),total([])),null);
 assert.throws(()=>total([{amount:'1'}]),/数值/);
 const layer={id:'grid',type:'Point',config:metric.config};
 const count=items=>reading(layer,{grid:{rows:items}});
 assert.equal(portion(count([]),count(rows)),0);
 assert.equal(portion(count([]),count([])),null);
});

function sides(){
 const maps=[{id:'a'},{id:'b'}];
 const layers=maps.map(({id})=>({id:id+'area',map:id}));
 const nodes=maps.flatMap(({id})=>[
   {id:id+'picker',source:'plan',component:'ChoraCategoryControl',config:{dimension:'id',initialValue:id}},
   {...metric,id:id+'metric'}]);
 const filterBindings=maps.map(({id})=>({from:id+'picker',scope:'targets',targets:[id+'area',id+'metric']}));
 return {nodes,layers,maps,filterBindings,links:[]};
}
test('只对比两图各自绑定、同来源和同配置的唯一指标，顺序遵循地图',()=>{
 const plan=sides(),pairs=p=>pairsFor(p,boardCards(p));
 plan.nodes.reverse();
 assert.deepEqual(pairs(plan).map(pair=>pair.map(n=>n.id)),[['ametric','bmetric']]);
 for(const change of [{where:'age',equals:'1'},{source:'other'},{name:'其它'},{config:{measure:'amount',operation:'MAX'}}]){
   const p=sides();
   Object.assign(p.nodes[1],change);
   assert.deepEqual(pairs(p),[]);
 }
 const p=sides();
 p.filterBindings[1].targets.push('aarea');
 assert.deepEqual(pairs(p),[]);
 const repeated=sides();
 repeated.nodes.push({...metric,id:'another'});
 repeated.filterBindings[0].targets.push('another');
 assert.deepEqual(pairs(repeated),[]);
});

test('保留浮窗和受输入端口影响的原图表，不重复搬入指标区',()=>{
 const p=sides();
 p.nodes[1].panel='overlay';
 p.panels=[{component:'ChoraFloatingPanel',id:'overlay'}];
 p.links.push({to:'bmetric.minimum'});
 assert.deepEqual(boardCards(p),[]);
});

test('双图保留原卡片与位置，移动卡片不改变差值方向和筛选范围',()=>{
 const p={...sides(),sources:[{id:'grid'}]};
 const state={p,rows:{grid:[]},errors:{},views:{value:{ametric:{rows:[{amount:12}]},bmetric:{rows:[{amount:9}]}}}};
 const value=()=>comparisonStrip(state).summary.children[1].children[1].children;
 assert.equal(value(),'-3');
 const [left]=p.nodes.splice(1,1);
 p.nodes.push({...left,side:'bottom',cardStyle:{height:152}});
 assert.equal(comparisonStrip(state).taken.size,0);
 assert.equal(value(),'-3');
 state.views.value.ametric.rows=[{amount:9}];
 assert.equal(value(),'0');
 state.views.value.bmetric.rows=[{amount:23}];
 assert.equal(value(),'+14');
 state.views.value.bmetric.rows=[{amount:'bad'}];
 assert.equal(comparisonStrip(state).summary.children[1].props.role,'alert');
 state.errors.grid='unavailable';
 assert.equal(comparisonStrip(state),null);
});
