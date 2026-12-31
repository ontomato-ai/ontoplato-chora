import {metricTemplate,tableFor} from './metric-charts.mjs';
import {validVersion as uuid} from '../geo-agent/request-coverage.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const prefix=run=>'outputs/chora-metric-'+run+'-';
export const runFile=(run,original)=>prefix(run)+original+'.chart.json';
export const isRunFile=(a,run)=>a.path.startsWith(prefix(run))&&a.path.endsWith('.chart.json');
function check(ok){
 if(!ok)throw Error('本轮图表与已核实的统计表不匹配，请核对原看板，勿重复发布。');
}
export async function readRunCharts(api,source,files){
 check(files.length===source.charts.length&&new Set(files.map(a=>a.id)).size===files.length);
 const charts=await Promise.all(source.charts.map(async original=>{
   const hit=files.filter(a=>a.path===runFile(source.run,original.id));
   check(hit.length===1&&uuid(hit[0].id)&&hit[0].sessionId===source.session&&hit[0].runId===source.run);
   const {id}=hit[0];
   const chart=JSON.parse(await api('/api/assistant/sessions/'+source.session+'/artifacts/'+id+'/content',{text:true}));
   const metric=chart.ontomato?.metric;
   check(sameConfig(metricTemplate(original.template,{query:{kind:'metric',...metric}}),chart));
   return {id,title:original.title,metric};
 }));
 check(charts.every(c=>sameConfig(c.metric,charts[0].metric)));
 return {...source,charts};
}
export function matchTable(source,group){
 if(!source.charts.some(c=>c.metric))return;
 const table=tableFor(group,source);
 check(source.charts.every(c=>c.metric&&sameConfig(table.query,{kind:'metric',...c.metric})));
}

// Poll the immutable run's attachment list only. No retries of dashboard writes.
export async function waitForCharts(api,source,id,group,progress,guard,{timeout=120000,interval=1500}={}){
 const start=performance.now();
 const path='/api/assistant/sessions/'+source.session+'/runs/'+source.run;
 progress(id);
 do{
   await new Promise(resolve=>setTimeout(resolve,interval));
   const snapshot=await api(path);
   check(snapshot.run.id===source.run&&snapshot.run.sessionId===source.session);
   const files=snapshot.artifacts.filter(a=>a.runId===source.run&&a.sessionId===source.session&&isRunFile(a,source.run));
   if(files.length>=source.charts.length){
     const bound=await readRunCharts(api,source,files);
     matchTable(bound,group);
     await guard();
     return bound;
   }
   if(snapshot.run.finishedAt)break;
 }while(performance.now()-start<timeout);
 throw Error('统计表已写入，未收到本轮完整绑定图表。请核对原看板，不要重复发布。');
}
