import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compose} from '../geo-agent/compose.mjs';
import {arrangePage,detailHint} from '../geo-agent/page-layout.mjs';
import {cases,loaded,bindings} from '../evaluation/composition-v4.mjs';

const node=(id,component,config={})=>({id,component,name:id,source:'sites',config,side:'right'});
function fixture(){
  const nodes=[node('count','ChoraFormula',{operation:'COUNT'}),
    node('date','ChoraDateRangeControl',{dimension:'day'}),node('service','ChoraTable'),node('items','ChoraTable'),
    node('daily','ChoraTimeSeries',{dimension:'day'}),node('state','ChoraPie',{dimension:'status'})];
  return compose({...cases.map,nodes,filterBindings:[{from:'date',scope:'targets',targets:['items','service']}]},loaded,bindings);
}
const position=(p,id)=>{
 const n=p.nodes.find(a=>a.id===id);
 return p.panels?.find(a=>a.id===n.panel)?.side??n.side;
};
test('原失败配置：指标、日期和两张宽表均挤在右侧，生成后保留对象列、顺序及筛选范围',()=>{
 const input=fixture(),before=structuredClone(input),warnings=[];
 const plan=arrangePage(input,'点站点，按天查记录和关联明细',warnings);
 assert.deepEqual(input,before);
 assert.deepEqual(plan.nodes.map(n=>position(plan,n.id)),['top','top','bottom','bottom','bottom','right']);
 const [a,b]=plan.nodes.slice(2,4);
 assert.equal(a.panel,b.panel);assert.equal(a.layout,'wide');assert.equal(b.layout,'wide');
 assert.notEqual(a.panel,plan.nodes[4].panel);
 for(const k of ['sources','maps','layers','filterBindings','links','relations','controls'])assert.deepEqual(plan[k],before[k]);
 assert.deepEqual(plan.nodes.map(n=>[n.id,n.config]),before.nodes.map(n=>[n.id,n.config]));
 assert.equal(detailHint(input),'');assert.match(detailHint(plan),/地图下方.*标签/);
 assert(warnings.length);assert.deepEqual(arrangePage(plan),plan);
});
test('保留独立控件和原面板引用，规避标识冲突，拒绝无效来源',()=>{
 const input=fixture();
 input.panels=[{id:'report_details',component:'ChoraWidgetPanel',side:'right'}];
 for(const n of input.nodes){delete n.side;n.panel='report_details'}
 const p=arrangePage(input);
 assert.equal(p.nodes.at(-1).panel,'report_details');assert.notEqual(p.nodes[2].panel,'report_details');
 assert.equal(position(p,'service'),'bottom');
 input.nodes[0].source='missing';assert.throws(()=>arrangePage(input));
});
test('保留显式主视图、等宽分栏、对比地图及纯地图，不凭空增加统计',()=>{
 for(const k of ['table','split','chart','map','compare']){
   const input=compose(cases[k],loaded,bindings),p=arrangePage(input);
   assert.equal(p.nodes.length,input.nodes.length);
   if(k==='map'||k==='compare')assert.deepEqual(p,input);
   else assert.deepEqual(p.nodes[0],input.nodes[0]);
 }
});
test('单表明确放右侧时分栏，否定要求和普通需求回到通栏',()=>{
 const input=fixture();
 assert.equal(arrangePage(input,'把明细放在右侧').nodes[2].layout,'split');
 assert.equal(arrangePage(input,'不要把明细放在右侧').nodes[2].layout,'wide');
 assert.equal(arrangePage(input,'右侧看告警统计，另列出明细').nodes[2].layout,'wide');
});
