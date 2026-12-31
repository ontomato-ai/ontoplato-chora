import test from 'node:test';
import assert from 'node:assert/strict';
import {bindings,portablePlan,projection} from './protocol.mjs';
import {replayResult,resultTitle} from './result.mjs';
import {analysisPlan} from '../geo-agent/result-map.mjs';
import {emptyPlan} from '../src/multi/model.mjs';
import {bindSnapshot} from './snapshot.mjs';
import {openLive} from './library.mjs';

const base=emptyPlan('配送路网底图');
base.sources=[{id:'road',kind:'ontology',type:'test_road',name:'道路',geometry:'line',key:'id',
 display:{labels:{id:'编号',line:'道路',start:'起点',end:'终点',seconds:'秒数'}}}];
base.layers=[{id:'paths',type:'Line',map:'map',source:'road'}];
const query={op:'isochrone',from:'road',start:'A',startField:'start',endField:'end',bidirectional:true,secondsField:'seconds',seconds:60};
const load=seconds=>({sources:base.sources,data:{road:[{id:'AB',start:'A',end:'B',seconds,
 line:{type:'LineString',coordinates:[[116,40],[116.01,40]]}}]}});
const {datasets,...view}=analysisPlan(load(90),query);
const recipe={version:1,base,query};
const plan={...view,analysisRecipe:recipe};

test('保存分析只绑定原本体，不持久化计算行，边界耗时仍然可达',()=>{
 const p=portablePlan(plan),body=projection(p,1);
 assert.equal(resultTitle(base,query),'配送路网 · 60 秒可达分析');
 assert.deepEqual(body.data,bindings(base));
 assert(!body.config.definition.includes('coordinates'));
 assert.equal(datasets.result.rows[0].fraction,2/3);
 const fresh=replayResult(p,load(60)).data.result;
 assert.equal(fresh[0].fraction,1);
 assert.equal(fresh[0].arrivalSeconds,60);
 assert.equal(fresh.length,1);
 assert.throws(()=>replayResult(p,load(0)),/正数/);
});
test('普通快照、嵌套来源、未注册参数及版本均不能冒充可重算分析',()=>{
 assert.throws(()=>portablePlan(view),/直接绑定/);
 for(const r of [{...recipe,version:2},{...recipe,base:plan},{...recipe,query:{...query,from:'other'}},
   {...recipe,query:{...query,unknown:1}},{...recipe,query:{...query,rows:[]}}])
   assert.throws(()=>portablePlan({...view,analysisRecipe:r}));
 const changed={...plan,analysisRecipe:{...recipe,query:{...query,seconds:100}}};
 assert.throws(()=>bindSnapshot({plan,data:{}},changed),/范围/);
});
test('查看结果时拒绝与原来源不一致的投影',async()=>{
 const key='a'.repeat(32),app={id:'app-geo',names:{en:'地理可视化'},panelUses:[{id:'map',panelId:'chora-editor',path:'/applications/app-geo/map'}]};
 const api=async path=>{
   if(path.endsWith('/getCur'))return {data:{domainId:'d',id:'u'}};
   if(path.endsWith('navigation'))return {data:[app]};
   if(path.includes('catalogue/'))return {data:app};
   return {projection:{...projection(plan,1),id:'chora-board-'+key,domainId:'d',data:{}}};
 };
 await assert.rejects(openLive(api,'board-'+key),/绑定/);
});
test('按区域铺格和简化边界可重放，不能把点数当格数或额外写入参数',()=>{
 const source={...base.sources[0],id:'regions',type:'community'};
 const region={...base,sources:[source],layers:[{id:'boundary',type:'Polygon',source:'regions',map:'map'}]};
 const loaded={sources:[source],data:{regions:[{id:'one',line:{type:'Polygon',coordinates:[[[116,40],[116.03,40],[116.03,40.03],[116,40.03],[116,40]]]}}]}};
 for(const q of [{op:'hierarchy',grid:'H3',resolution:8,gridAction:'fill',from:'regions'},{op:'simplify',from:'regions',tolerance:10}]){
   const {datasets,...view}=analysisPlan(loaded,q);
   const recipe={version:1,base:region,query:q};
   const p=portablePlan({...view,analysisRecipe:recipe});
   const rows=replayResult(p,loaded).data.result;
   assert.deepEqual(rows,datasets.result.rows);
   if(q.op==='hierarchy')assert(rows.length>1);
   assert.throws(()=>portablePlan({...view,analysisRecipe:{...recipe,query:{...q,extra:true}}}));
 }
});
