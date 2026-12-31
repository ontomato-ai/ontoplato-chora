import {metricTemplate,parseBinding} from './metric-charts.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {requestStats,parseStats,statistics,verifyRows} from './statistics.mjs';
import {statisticsRecipe,statisticCharts} from './statistics-recipe.mjs';
import {prepareDashboard,autoDashboard} from './auto-dashboard.mjs';
import {nativeFixture} from './native-fixture.mjs';

const draftId='chora-edit-'+'a'.repeat(32);
const source=(id,keys)=>({id,type:id,key:'id',display:{labels:Object.fromEntries(keys.map(k=>[k,k]))}});
const data={regions:[{id:'red',caption:'区域甲',amount:18},{id:'green',caption:'区域乙',amount:0},{id:'blue',caption:'区域丙',amount:2.25}],
 trips:[{id:1,area:'red'},{id:2,area:'red'},{id:3,area:'blue'}]};
function example(){
 const maps=[{id:'first'},{id:'second'}];
 const nodes=maps.flatMap(({id},i)=>[
   {id:id+'Pick',source:'regions',component:'ChoraCategoryControl',config:{dimension:'id',initialValue:i?'green':'red',labelField:'caption'}},
   {id:id+'Value',source:'regions',name:'额度',component:'ChoraFormula',config:{operation:'MAX',measure:'amount'}},
   {id:id+'Number',source:'trips',name:'关联数',component:'ChoraFormula',config:{operation:'COUNT'}}]);
 const layers=maps.map(({id})=>({id:id+'Layer',source:'regions',map:id}));
 const filterBindings=maps.map(({id})=>({from:id+'Pick',scope:'targets',targets:['Layer','Value','Number'].map(k=>id+k)}));
 return {title:'验证',maps,layers,nodes,filterBindings,links:[],sources:[source('regions',['id','caption','amount']),source('trips',['id','area'])],
   relations:[{kind:'key',from:'regions',to:'trips',left:'id',right:'area',direction:'both'}]};
}
async function runRecipe(recipe,rows){
 const cwd=await mkdtemp(join(tmpdir(),'chora-metric-'));
 try{
   // Use the real program. Only the external ontology query boundary is replaced.
   const boundary='import json\nparameters=json.loads('+JSON.stringify(JSON.stringify(recipe.parameters))+')\ndef query(dsl):\n    name=dsl["answer"]["steps"][0]["graph"]["patterns"][0]["objects"][0]["class"]\n    with open("fixture.json") as f:\n        return json.load(f)[name]\n';
   for(const {path,content} of [...recipe.files,{path:'query_runtime.py',content:boundary},{path:'fixture.json',content:JSON.stringify(rows)}]){
     await mkdir(dirname(join(cwd,path)),{recursive:true});
     await writeFile(join(cwd,path),content);
   }
   return JSON.parse(execFileSync('python3',['main.py'],{cwd,encoding:'utf8',timeout:5000})).answer;
 }finally{await rm(cwd,{recursive:true,force:true})}
}
const filters=new Map([['firstPick',{values:['blue']}]]);
test('左右主键沿用当前选择，空集合计零，正式程序重算时不依赖页面行',async()=>{
 const plan=example(),draft={plan,revision:2};
 const text=await requestStats(draftId,draft,filters);
 assert.doesNotMatch(text,/regions|blue|green|区域|验证/);
 for(const bad of [text+' 请发布',text.replace(' 2 ',' 0 '),'abc'+text,text.replace('-v1','-v2')])assert.throws(()=>parseStats(bad));
 const result=await statistics(plan,data,parseStats(text).keys);
 assert.deepEqual(result.rows,[{label:'左图 · 区域丙',value0:2.25,value1:1},{label:'右图 · 区域乙',value0:0,value1:0}]);
 const {recipe}=statisticsRecipe(plan,result);
 assert(!JSON.stringify(recipe).includes('区域丙'));
 const [chart,counts]=statisticCharts(result,'outputs/a.dataset.json');
 assert.equal(chart.title.show,false);
 assert.equal(chart.xAxis.axisLabel.interval,0);
 assert.equal(chart.xAxis.axisLabel.hideOverlap,false);
 assert.equal(chart.series[0].colorBy,'data');
 assert.equal(chart.series[0].label.show,false);
 assert.equal(counts.series[0].label.show,true);
 assert(!JSON.stringify(chart).includes('区域丙'));
 const evaluated=await runRecipe(recipe,data);
 verifyRows(evaluated,result);
 const swapped=await runRecipe({...recipe,parameters:{choraLeft:'green',choraRight:'blue'}},data);
 assert.deepEqual(swapped.map(r=>r.value1),[0,1]);
 const other=structuredClone(data);other.trips[0].area='green';
 const changed=await runRecipe(recipe,other);
 assert.equal(changed[1].value1,1);
 assert.throws(()=>verifyRows(changed,result));
 assert.throws(()=>verifyRows([evaluated[0],evaluated[0]],result));
 assert.equal(plan.nodes[0].config.initialValue,'red');
 other.regions.pop();
 await assert.rejects(statistics(plan,other,parseStats(text).keys),/不可读/);
 plan.relations=[];
 await assert.rejects(statistics(plan,data,parseStats(text).keys),/范围/);
});
test('按单图公式、分类排行、占比和北京时间趋势正式取数，固定条件和空值与地图一致',async()=>{
 const rows={events:[{id:1,k:'a',v:2,t:'2026-01-01T16:10:00Z'},{id:2,k:'a',v:4,t:'2026-01-01 16:40:00'},
   {id:3,k:'b',v:10,t:'2026-01-01T08:10:00Z'}]};
 for(const component of ['ChoraFormula','ChoraCategory','ChoraPie','ChoraBar','ChoraTimeSeries']){
   const time=component==='ChoraTimeSeries';
   const node={component,id:'node',source:'events',name:'分析',config:{dimension:time?'t':'k',measure:'v',operation:'AVG'}};
   if(component==='ChoraFormula')Object.assign(node,{where:'k',equals:'a'});
   const p={sources:[source('events',['id','k','v','t'])],nodes:[node],layers:[],maps:[{}],links:[],relations:[],filterBindings:[]};
   const stats=await statistics(p,rows,[]);
   const executed=await runRecipe(statisticsRecipe(p,stats).recipe,rows);
   verifyRows(executed,stats);
   if(time)assert.deepEqual(executed[1],{label:'2026-01-02 00:00',value0:3});
   if(component==='ChoraFormula')assert.equal(executed[0].value0,3);
   p.maps[0].focus={id:1};await assert.rejects(statistics(p,rows,[]));
 }
});
function platform(){
 const {state,api:external}=nativeFixture();
 const draft={revision:2,plan:example()};
 const jobs=[];
 let message,chosen,charts,broken,bound,active=state.session;
 const files=new Map();
 const api=async(path,opts={})=>{
   if(path==='/api/assistant/agents')return {agents:[{id:state.agent,name:'地理 Chora',enabled:true}]};
   if(path==='/api/assistant/sessions'){
     assert(opts.idempotencyKey);jobs.push('session');
     if(jobs.length>1)active=randomUUID();
     return {session:{id:active,agentId:state.agent}};
   }
   if(path.endsWith('/'+state.session))return {latestRun:{run:{id:state.run}}};
   if(path.endsWith('/runs')&&parseBinding(opts.body.message)){
     const {run:initial,table}=parseBinding(opts.body.message);
     assert.equal(initial,state.run);
     const t=state.board.groups[0].tables.find(c=>c.id===table);
     jobs.push('bind');assert(opts.idempotencyKey);
     const run=randomUUID();
     const artifacts=state.files.slice(1).map((a,i)=>{
       const id=randomUUID(),template=metricTemplate(charts[i],t);
       if(broken==='metric')template.ontomato.metric.metricId=randomUUID();
       files.set(id,{template,original:a.id,query:t.query});
       return {id,runId:run,sessionId:active,path:'outputs/card-'+run+'-'+a.id+'.chart.json'};
     });
     bound={run:{id:run,sessionId:active,finishedAt:'done',stopReason:'stop',status:'stopped'},artifacts,
       messages:[{runId:run,message:{role:'user',content:opts.body.message}}]};
     return {delivery:{delivery:'run',runId:run}};
   }
   if(bound&&path.endsWith('/runs/'+bound.run.id))return bound;
   if(path.endsWith('/content')&&files.has(path.split('/').at(-2)))return JSON.stringify(files.get(path.split('/').at(-2)).template);
   if(path.endsWith('/add-chart-file')&&files.has(opts.body.source.artifactId)){
     const metric=files.get(opts.body.source.artifactId);
     const card={id:randomUUID(),name:opts.body.title,query:structuredClone(metric.query),source:opts.body.source,chartFile:{content:metric.template}};
     state.board.groups[0].charts.push(card);state.writes.push(path);
     return {success:true,data:{id:state.board.id,groupId:state.board.groups[0].id,cardIds:[card.id]}};
   }
   if(path.endsWith('/card-parameter-form'))return {success:true,...broken==='batch'?{batchParameters:1}:{},data:{revision:'v1',readOnly:broken==='locked'?['choraRight']:[],fields:[{key:'choraLeft'},{key:'choraRight'}],values:state.board.groups[0].tables[0].query.parameters}};
   if(path.endsWith('/save-card-parameters-batch')){
     const {tables,charts}=state.board.groups[0],all=[...tables,...charts];
     assert.deepEqual(opts.body.cardIds,all.map(c=>c.id));
     for(const c of all)c.query.parameters=opts.body.values;
     state.writes.push(path);
     return {success:true,data:{cardIds:opts.body.cardIds,query:all[0].query,revision:'v1'}};
   }
   if(path.endsWith('/save-card-parameters')){
     const {tables,charts}=state.board.groups[0];
     const card=[...tables,...charts].find(c=>c.id===opts.body.cardId);
     if(broken==='second'&&card===charts[0])throw Error('conflict');
     card.query.parameters=opts.body.values;
     state.writes.push(path);
     return {success:true,data:{cardId:card.id,query:card.query}};
   }
   if(path.endsWith('/query-card')&&state.expected){
     const {tables,charts}=state.board.groups[0];
     const card=[...tables,...charts].find(c=>c.id===opts.body.cardId);
     return {success:true,data:{card,file:card.chartFile,rows:state.expected}};
   }
   if(path.endsWith('/query-card')){
     const card=state.board.groups[0].charts.find(c=>c.id===opts.body.cardId);
     if(card)return {success:true,data:{card,file:card.chartFile,rows:state.data.rows}};
   }
   if(path.endsWith('/runs')){
     assert(opts.idempotencyKey);jobs.push('run');message=opts.body.message;
     chosen=await statistics(draft.plan,data,parseStats(message).keys);
     state.data={...statisticsRecipe(draft.plan,chosen),execution:{receiptId:randomUUID()},rows:chosen.rows};
     charts=statisticCharts(chosen,state.files[0].path);
     if(broken==='recipe')state.data.recipe.files.pop();
     if(broken==='chart')charts[0].series[0].encode.y='value1';
     return {delivery:{delivery:'run',runId:state.run}};
   }
   if(path.endsWith('/cancel')){jobs.push('cancel');return {run:{status:'stopped'}}}
   const index=state.files.findIndex(f=>path.endsWith('/'+f.id+'/content'));
   if(index>0)return JSON.stringify(charts[index-1]);
   const value=await external(path,opts);
   if(path.endsWith('/create-from-dataset'))state.board.groups[0].tables[0].query.parameters=structuredClone(state.data.recipe.parameters);
   if(value.run){
     Object.assign(value.run,{status:'stopped',stopReason:'stop',finishedAt:'done'});
     value.messages=[{runId:state.run,message:{role:'user',content:message}}];
   }
   return value;
 };
 const session={draft,api,ids:{draft:draftId}};
 const prepare=selection=>prepareDashboard(session,data,selection);
 const submit=(scope,live=data,signal=new AbortController().signal)=>autoDashboard(api,draft,scope,async()=>({data:live}),()=>{},{signal,progress:()=>{}});
 return {prepare,submit,state,jobs,breakAt:x=>broken=x};
}
test('预览零写入，确认创建一表两图，再次核对不发起取数，不接管同名异源卡片',async()=>{
 const f=platform();
 const scope=await f.prepare(filters);
 assert.equal(scope.mode,'create');assert.deepEqual(f.jobs,[]);
 const result=await f.submit(scope);
 assert.equal(result.cards,3);assert.deepEqual(f.jobs,['session','run','bind']);
 const next=await f.prepare(filters);
 assert.equal(next.mode,'verify');assert((await f.submit(next)).reused);
 assert.equal(f.state.writes.length,3);assert.equal(f.jobs.length,3);
 assert.equal((await f.prepare()).mode,'update');
 f.state.board.groups[0].tables[0].source.artifactId=randomUUID();
 await assert.rejects(f.prepare(filters),/同名/);
});
test('篡改配方、错配图表、数据变化、取消时均不发布',async()=>{
 for(const issue of ['recipe','chart','rows','cancel']){
   const f=platform(),scope=await f.prepare(),live=structuredClone(data);
   f.breakAt(issue);
   if(issue==='rows')live.regions[0].amount=500;
   const signal=issue==='cancel'?AbortSignal.abort():undefined;
   await assert.rejects(f.submit(scope,live,signal));
   assert.equal(f.state.writes.length,0);
   if(issue==='rows'||issue==='cancel')assert.equal(f.jobs.length,0);
 }
});

test('图表绑定其他指标时保留已核实的统计表，拒绝追加错误卡片',async()=>{
 const f=platform();
 f.breakAt('metric');
 await assert.rejects(f.submit(await f.prepare()),/图表来源/);
 assert.deepEqual(f.state.writes,['/api/dashboards/create-from-dataset']);
});

test('旧会话缺图时从原表恢复，新绑定会话不能替换取数来源',async()=>{
 const f=platform();
 f.breakAt('metric');
 await assert.rejects(f.submit(await f.prepare()),/图表来源/);
 f.breakAt(null);
 const scope=await f.prepare();
 assert.equal(scope.mode,'complete');
 const result=await f.submit(scope);
 assert.equal(result.cards,3);assert.equal(f.state.writes.length,3);
 const group=f.state.board.groups[0];
 assert.notEqual(group.charts[0].source.sessionId,group.tables[0].source.sessionId);
 assert.equal((await f.prepare()).mode,'verify');
 group.tables[0].source.sessionId=randomUUID();
 await assert.rejects(f.prepare(),/同名/);
});

test('切换只更新原卡参数，重开可继续切换，部分失败恢复旧值',async()=>{
 const f=platform();
 await f.submit(await f.prepare(filters));
 const scope=await f.prepare();
 assert.deepEqual(scope.values,{choraLeft:'red',choraRight:'green'});
 f.breakAt('locked');
 await assert.rejects(f.submit(scope),/参数或来源/);
 assert.equal(f.state.writes.length,3);
 f.breakAt(null);
 f.state.expected=scope.stats.rows;
 await f.submit(scope);
 assert.equal(f.jobs.length,3);
 assert.equal(f.state.writes.filter(p=>p.endsWith('/save-card-parameters')).length,3);
 assert.equal((await f.prepare()).mode,'verify');
 f.breakAt('second');
 await assert.rejects(f.submit(await f.prepare(filters)),/已恢复/);
 assert.equal((await f.prepare()).mode,'verify');
});

test('表单声明批量能力时只提交一次并验证全部结果',async()=>{
 const f=platform();
 await f.submit(await f.prepare(filters));
 const scope=await f.prepare();
 f.state.expected=scope.stats.rows;
 f.breakAt('batch');
 const result=await f.submit(scope);
 assert.equal(result.batch,true);
 assert.equal(result.ids.length,3);
 assert.deepEqual(f.state.writes.slice(3),['/api/dashboards/save-card-parameters-batch']);
});
