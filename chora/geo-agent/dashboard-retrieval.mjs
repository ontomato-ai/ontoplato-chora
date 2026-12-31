import {metricTemplate,parseBinding,tableFor} from '../portable/metric-charts.mjs';
import {nativeSource} from '../portable/native-dashboard.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {runQuestion,validVersion} from './request-coverage.mjs';
import {retrieve,coverageFiles} from './coverage-retrieval.mjs';
import {openEditor} from '../portable/storage.mjs';
import {readMap} from '../portable/data.mjs';
import {parseStats,statistics,verifyRows} from '../portable/statistics.mjs';
import {statisticsRecipe,statisticCharts} from '../portable/statistics-recipe.mjs';

// A dedicated editor request can only prepare artifacts in this run. The
// editor checks the original scope and current user again before publication.
export async function dashboardFiles(api,env,question){
 const {key,revision,keys}=parseStats(question);
 const run=env.ONTOMATO_RUN_ID;
 if(!validVersion(run))throw Error('无法确认取数运行。');
 const editor=await openEditor(api,'draft-'+key);
 if(!editor.editable||editor.draft.revision!==revision)throw Error('草稿版本或权限已变化，请重新打开发布窗口。');
 const {plan}=editor.draft;
 const {data}=await readMap(api,plan);
 const stats=await statistics(plan,data,keys);
 if(stats.kind==='coverage'){
   await coverageFiles(env,stats.profile,stats.expected);
 }else{
   const prefix='outputs/statistics-'+run;
   const path=prefix+'.dataset.json';
   await mkdir('outputs',{recursive:true});
   await mkdir('work',{recursive:true});
   await writeFile('work/statistics-'+run+'.lock','started',{flag:'wx'});
   const bytes=await retrieve(env,statisticsRecipe(plan,stats));
   const formal=JSON.parse(bytes);
   if(!formal.execution?.receiptId||formal.recipe?.kind!=='files'||formal.truncation?.truncated)throw Error('正式统计不完整。');
   verifyRows(formal.rows,stats);
   await writeFile(path,bytes,{flag:'wx'});
   for(const chart of statisticCharts(stats,path)){
     await writeFile(prefix+'-'+chart.series[0].id+'.chart.json',JSON.stringify(chart),{flag:'wx'});
   }
 }
 return {prepared:true,charts:stats.metrics.length,next:'统计附件已就绪。到此结束，不调用其他工具。由原编辑器核对和发布。'};
}

// Bind drawings from the verified original run to the
// formally created table metric. This operation only writes run attachments.
export async function bindFiles(api,env,question){
 const job=parseBinding(question),session=env.ONTOMATO_SESSION_ID,run=env.ONTOMATO_RUN_ID;
 if(!job||![session,run].every(validVersion)||run===job.run)throw Error('无法确认绑定任务。');
 const ownerSession=job.session??session;
 const initial=await runQuestion(api,{ONTOMATO_SESSION_ID:ownerSession,ONTOMATO_RUN_ID:job.run});
 const {key,revision}=parseStats(initial);
 const editor=await openEditor(api,'draft-'+key);
 if(!editor.editable||editor.draft.revision!==revision)throw Error('草稿或权限已变化。');
 const {plan}=editor.draft;
 const source=await nativeSource(api,{session:ownerSession,run:job.run},plan,undefined,true);
 const {data}=await api('/api/dashboards/'+job.id);
 if(data?.id!==job.id||data.name!==plan.title.trim()||data.groups?.length!==1)throw Error('仪表盘不匹配。');
 const table=tableFor(data.groups[0],source);
 if(table.id!==job.table)throw Error('统计表来源已变化。');
 await mkdir('outputs',{recursive:true});
 for(const {id,template} of source.charts){
   const content=metricTemplate(template,table);
   await writeFile('outputs/card-'+run+'-'+id+'.chart.json',JSON.stringify(content),{flag:'wx'});
 }
 return {prepared:true,charts:source.charts.length,next:'已完成图表绑定。停止调用，由编辑器核对。'};
}
