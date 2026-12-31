import {validVersion as uuid} from '../geo-agent/request-coverage.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const tag='请按刚创建的统计表绑定仪表盘图表。只调用一次 geo bind，不传参数。仅回复准备结果，不创建指标、不发布、不修改业务数据。\nChoraCards-v1 ';
function requireMatch(ok){
 if(!ok)throw Error('无法核对统计表和图表来源，已停止。请查看左侧仪表盘。');
}
export function bindRequest(run,id,table,session){
 requireMatch([run,id,table,session].every(uuid));
 return tag+[run,id,table,session].join(' ');
}
export function parseBinding(message){
 if(!message.startsWith(tag))return null;
 const [run,id,table,session]=message.slice(tag.length).split(' ');
 if(!session&&message===tag+[run,id,table].join(' ')&&[run,id,table].every(uuid))return {run,id,table};
 requireMatch(bindRequest(run,id,table,session)===message);
 return {run,id,table,session};
}

// Use the metric that the host already settled directly for this exact
// table. No card can introduce a different query or executable chart data.
export function metricTemplate(template,table){
 const {metricId,parameters}=table.query??{};
 requireMatch(table.query?.kind==='metric'&&typeof metricId==='string'&&metricId&&parameters&&
   typeof parameters==='object'&&!Array.isArray(parameters)&&template.ontomato?.dataset?.path&&!template.ontomato.metric);
 const {dataset,...options}=template.ontomato;
 return {...template,ontomato:{...options,metric:{metricId,parameters}}};
}
export function tableFor(group,source){
 const hits=group.tables.filter(t=>t.source?.sessionId===source.session&&t.source.artifactId===source.dataset);
 requireMatch(hits.length===1&&uuid(hits[0].id));
 return hits[0];
}

export async function boundCharts(api,source,{run,session},group){
 const table=tableFor(group,source);
 requireMatch(uuid(run)&&uuid(session));
 const base='/api/assistant/sessions/'+session;
 const snapshot=await api(base+'/runs/'+run);
 requireMatch(snapshot.run.id===run&&snapshot.run.sessionId===session&&snapshot.run.stopReason==='stop');
 const files=snapshot.artifacts.filter(a=>a.runId===run&&a.sessionId===session&&a.path?.endsWith('.chart.json'));
 requireMatch(files.length===source.charts.length&&new Set(files.map(a=>a.id)).size===files.length);
 const charts=await Promise.all(source.charts.map(async original=>{
   const matches=files.filter(a=>a.path==='outputs/card-'+run+'-'+original.id+'.chart.json');
   requireMatch(matches.length===1&&uuid(matches[0].id));
   const {id}=matches[0];
   const content=await api(base+'/artifacts/'+id+'/content',{text:true});
   const expected=metricTemplate(original.template,table);
   const parameters=source.recipe?.parameters;
   const initial=parameters?.choraLeft!==undefined?metricTemplate(original.template,{query:{...table.query,parameters}}):expected;
   requireMatch(sameConfig(JSON.parse(content),initial));
   // A delayed response may already have committed a previous dataset-bound
   // card. Keep its exact reference and verify its data, never add a duplicate.
   const existing=group.charts.some(c=>c.source?.sessionId===source.session&&c.source.runId===source.run&&c.source.artifactId===original.id);
   return existing?original:{id,session,run,title:original.title,metric:expected.ontomato.metric};
 }));
 return {...source,charts};
}
