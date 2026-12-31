import {isRunFile,readRunCharts,matchTable} from './run-charts.mjs';
import {verifyRows} from './statistics.mjs';
import {statisticCharts,statisticsRecipe} from './statistics-recipe.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {checkStats} from './coverage.mjs';
import {validVersion as uuid} from '../geo-agent/request-coverage.mjs';

const sessions='/api/assistant/sessions/';
const dashboards='/api/dashboards';
const unavailable='缺少可验证的正式数据集。请检查本体权限和统计服务后重试。';
function ensure(value,message=unavailable){if(!value)throw Error(message)}
function checkId(id){ensure(uuid(id));return id}
export async function analysisSessions(api,agent,cursor){
 const page=await api(sessions.slice(0,-1)+'?agentId='+checkId(agent)+'&limit=30'+(cursor?'&cursor='+encodeURIComponent(cursor):''));
 ensure(Array.isArray(page.sessions));
 return {items:page.sessions.filter(s=>s.agentId===agent&&uuid(s.id)&&uuid(s.latestRun?.id)&&s.latestRun.status!=='running'),
   next:page.nextCursor};
}

async function file(api,base,id){
 const text=await api(base+'/artifacts/'+checkId(id)+'/content',{text:true});
 try{return JSON.parse(text)}catch{throw Error('统计附件格式错误，请重新取数。')}
}

// Formal retrieval may create the dataset in a child run. Resolve its exact
// path through the chart run, as the platform does in prepareChartImport.
async function linkedFiles(api,base,session,run,files){
 const chartFiles=files.filter(a=>a.path.endsWith('.chart.json'));
 ensure(chartFiles.length,'本轮没有正式图表。请先生成绑定正式取数结果的图表。');
 ensure(new Set(chartFiles.map(a=>a.path)).size===chartFiles.length,'图表文件存在多个版本，请核对后再发布。');
 const charts=[];
 let path;
 const contents=await Promise.all(chartFiles.map(a=>file(api,base,a.id)));
 for(const [i,a] of chartFiles.entries()){
   const chart=contents[i];
   const target=chart?.ontomato?.dataset?.path;
   ensure(typeof target==='string'&&target.endsWith('.dataset.json')&&!target.startsWith('/')&&
     !target.includes('..')&&!target.includes('\\')&&(!path||target===path),'请使用绑定同一正式数据集的图表。');
   ensure(!chart.ontomato.metric&&Array.isArray(chart.series)&&chart.series.length,'图表来源或系列不明确。');
   path=target;
   charts.push({a,chart});
 }
 const local=files.filter(a=>a.path.endsWith('.dataset.json'));
 ensure(local.length<=1&&(!local.length||local[0].path===path),'取数附件冲突，请核对来源。');
 const {artifact:dataset}=await api(base+'/runs/'+run+'/artifacts/resolve?path='+encodeURIComponent(path));
 ensure(dataset?.sessionId===session&&uuid(dataset.id)&&dataset.path===path&&(!local.length||local[0].id===dataset.id));
 return {dataset,charts};
}

// Only files from one owned run are considered. The server validates the
// formal dataset again on write. Never submit client rows as dashboard data.
export async function nativeSource(api,{session,run},plan,expected,templates=false){
 const base=sessions+checkId(session);
 const snapshot=await api(base+'/runs/'+checkId(run));
 ensure(snapshot.run?.id===run&&snapshot.run.sessionId===session&&Array.isArray(snapshot.artifacts));
 ensure(!snapshot.artifacts.some(a=>a.path?.endsWith('.dataset.json')&&a.sessionId!==session));
 const files=snapshot.artifacts.filter(a=>a.sessionId===session&&a.runId===run&&uuid(a.id)&&typeof a.path==='string');
 const bound=files.filter(a=>isRunFile(a,run));
 const linked=await linkedFiles(api,base,session,run,files.filter(a=>!isRunFile(a,run)));
 const dataset=linked.dataset;
 const [formal,data]=await Promise.all([api(base+'/artifacts/'+dataset.id+'/dataset-source'),file(api,base,dataset.id)]);
 ensure(formal?.retrievalId&&(formal.sourceOutputId||formal.sourceArtifactId));

 ensure(['files','metric','python'].includes(data?.recipe?.kind)&&Array.isArray(data.rows)&&data.rows.length&&!data.truncation?.truncated);
 if(expected?.kind&&expected.kind!=='coverage'){
   const recipe=statisticsRecipe(plan,expected).recipe;
   const ordered=files=>[...files].sort((a,b)=>a.path.localeCompare(b.path));
   ensure(data.execution?.receiptId&&data.recipe.kind==='files'&&sameConfig(ordered(data.recipe.files),ordered(recipe.files))&&
     sameConfig(data.recipe.parameters,recipe.parameters)&&sameConfig(data.recipe.columnLabels,recipe.columnLabels),
     '正式统计配方与当前地图不一致，请重新核对来源。');
   const matches=required=>linked.charts.length===required.length&&
     required.every(chart=>linked.charts.some(item=>sameConfig(chart,item.chart)));
   ensure(dataset.runId===run&&(matches(statisticCharts(expected,dataset.path))||
     expected.kind==='pair'&&matches(statisticCharts(expected,dataset.path,true))),'正式图表与当前地图指标不一致。');
   verifyRows(data.rows,expected);
 }else if(expected){
   checkStats(data.rows,expected.expected??expected);
   const types=linked.charts.map(({chart})=>chart.series[0].type).sort();
   ensure(types.join(',')==='bar,pie','需要一张网格数环形图和一张需求量柱状图。');
 }
 const recipe=JSON.stringify(data.recipe);
 ensure(plan.sources.some(s=>recipe.split(/[^\p{L}\p{N}_]+/u).includes(s.type)),
   '正式取数配方中未找到当前地图的本体来源，已停止发布。');
 const charts=[];
 for(const {a,chart} of linked.charts){
   const dimensions=chart.dataset?.[0]?.dimensions;
   const label=Array.isArray(dimensions)&&Array.isArray(data.columns)?
     data.columns.find(c=>c.key===dimensions.at(-1))?.label:null;
   const title=chart.title?.text||label||a.path.split('/').pop().replace(/\.chart\.json$/,'');
   charts.push({id:a.id,title:String(title).slice(0,120),...(templates||bound.length)?{template:chart}:{}});
 }
 ensure(charts.length,'未找到绑定该正式数据集的图表，请先生成图表附件。');
 const source={...templates?{recipe:data.recipe}:{},session,run,dataset:dataset.id,title:data.title||dataset.path,rows:data.rows.length,charts};
 return bound.length?readRunCharts(api,source,bound):source;
}

export const post=async(api,route,body)=>{
 let result;
 try{result=await api(dashboards+route,{method:'POST',body})}
 catch(e){
   const stage=route==='/add-dataset'?'追加统计表':route==='/create-from-dataset'?'创建统计表':route==='/add-chart-file'?'添加图表':'回读卡片';
   const reason=e.status?'HTTP '+e.status:e.name==='TimeoutError'?'timeout':'请求中断';
   throw Object.assign(Error(stage+'未确认（'+reason+'），可能已有部分卡片。请先查看左侧仪表盘，禁止自动重发。'),{timedOut:reason==='timeout'});
 }
 ensure(result.success===true&&result.data,'平台未确认仪表盘操作。');
 return result.data;
};
// 只在最后一次写入超时时回读一次。调用方仍须核对原布局和实际卡片数据。
export async function appendChart(api,target,s,chart){
 const source={sessionId:chart.session??s.session,runId:chart.run??s.run,artifactId:chart.id};
 try{return await post(api,'/add-chart-file',{target,title:chart.title,source})}
 catch(error){
   if(!error.timedOut||chart!==s.charts.at(-1))throw error;
   const {data}=await api(dashboards+'/'+target.dashboardId);
   const groups=data?.groups?.filter(g=>g.id===target.groupId);
   if(data?.id!==target.dashboardId||groups?.length!==1)throw error;
   const cards=groups[0].charts.filter(c=>matches(c.source,chart.session?chart:s,chart.id)&&c.source.runId===(chart.run??s.run));
   if(cards.length!==1||!cards[0].chartFile||!uuid(cards[0].id))throw error;
   return {id:data.id,groupId:target.groupId,cardIds:[cards[0].id]};
 }
}
const matches=(source,s,id)=>source?.sessionId===s.session&&source.artifactId===id;
async function detail(api,id,name,s){
 const {data}=await api(dashboards+'/'+checkId(id));
 ensure(data?.id===id&&data.name===name&&matches(data.source,s,s.dataset),'存在同名仪表盘但来源不同。请更改草稿标题后另行发布。');
 const groups=data.groups.filter(g=>g.tables.some(t=>matches(t.source,s,s.dataset)));
 ensure(groups.length===1&&uuid(groups[0].id),'原始分组或数据表已变化。');
 return groups[0];
}
export async function verifyCard(api,id,card,expected){
 const result=await post(api,'/query-card',{dashboardId:id,cardId:checkId(card?.id)});
 ensure(result.card?.id===card.id&&result.card?.query?.metricId&&Array.isArray(result.rows)&&result.rows.length&&
   result.card.query.metricId===card.query.metricId&&!result.truncation?.truncated&&(!card.chartFile||result.file?.content?.series?.length),'卡片未返回完整数据，请在左侧仪表盘核对。');
 if(expected?.kind)verifyRows(result.rows,expected);
 else if(expected)checkStats(result.rows,expected);
}
export async function publishChecked(api,name,s,guard,expected,bind,priorId,progress){
 const {data}=await api(dashboards);
 ensure(Array.isArray(data),'无法核对仪表盘列表。');
 const existing=data.filter(item=>item.name===name);
 if(priorId)ensure(existing.length===1&&existing[0].id===priorId,'待完成的看板已经变化，已停止。');
 ensure(existing.length<=1,'存在多个同名仪表盘，请先核对。');
 await guard();
 progress?.(existing.length?'正在核对已有统计表…':'正在创建仪表盘和统计表…',false);
 const id=existing.length?existing[0].id:(await post(api,'/create-from-dataset',{
   sessionId:s.session,datasetArtifactId:s.dataset,name})).id;
 let group=await detail(api,id,name,s);
 await verifyCard(api,id,group.tables.find(t=>matches(t.source,s,s.dataset)),expected);
 if(bind){
   const next=await bind(s,id,group);
   if(next.awaitingFiles)return next;
   s=next;
 }
 matchTable(s,group);
 const pendingChecks=[];
 for(const [index,chart] of s.charts.entries()){
   progress?.('正在发布图表 '+(index+1)+' / '+s.charts.length+'…',false);
   const locate=()=>group.charts.filter(c=>matches(c.source,chart.session?chart:s,chart.id)&&c.source.runId===(chart.run??s.run));
   if(!locate().length){
     await guard();
     const result=await appendChart(api,{dashboardId:id,groupId:group.id},s,chart);
     ensure(result.id===id,'图表写入回执不一致。');
     group=await detail(api,id,name,s);
   }
   const cards=locate();
   ensure(cards.length===1&&cards[0].chartFile,'图表回读不一致。');
   if(chart.metric)ensure(sameConfig(cards[0].query,{kind:'metric',...chart.metric}),'图表指标与统计表的绑定不同。');
   progress?.('正在核对图表数据 '+(index+1)+' / '+s.charts.length+'…',false);
   if(expected?.kind==='pair')pendingChecks.push(cards[0]);
   else await verifyCard(api,id,cards[0],expected);
 }
 if(pendingChecks.length){
   progress?.('正在核对全部对比图表…',false);
   await Promise.all(pendingChecks.map(card=>verifyCard(api,id,card,expected)));
 }
 return {path:'/dashboards?dashboardId='+id,accessible:true,cards:s.charts.length+1};
}

const active=new Set();
export async function publishNative(api,plan,source,guard,expected,bind,priorId,progress){
 const name=plan.title.trim();
 ensure(name&&name.length<=120,'请将仪表盘标题调整到 1 至 120 字。');
 ensure(!active.has(name),'同名仪表盘正在发布，请等待完成。');
 active.add(name);
 try{
   const checked=await nativeSource(api,source,plan,expected,!!bind);
   if(source.dataset)ensure(JSON.stringify(source)===JSON.stringify(checked),'统计附件已变化，请重新选择。');
   const work=()=>publishChecked(api,name,checked,guard,expected,bind,priorId,progress);
   return await (globalThis.navigator?.locks?globalThis.navigator.locks.request('chora-dashboard:'+name,work):work());
 }finally{active.delete(name)}
}
