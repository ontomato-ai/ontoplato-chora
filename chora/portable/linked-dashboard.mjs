import {matchTable} from './run-charts.mjs';
import {validVersion as uuid} from '../geo-agent/request-coverage.mjs';
import {appendChart,nativeSource,post,verifyCard} from './native-dashboard.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

const base='/api/dashboards';
function requireMatch(ok){
 if(!ok)throw Error('原看板、分组或卡片来源不一致，已停止同步。请核对左侧仪表盘。');
}
export function checkGroup(group,source,partial=false){
 requireMatch(uuid(group?.id)&&group.metrics?.length===0&&group.tables?.length===1&&(partial||source.charts.length>0)&&group.charts?.length===source.charts.length);
 matchTable(source,group);
 const [table]=group.tables;
 requireMatch(table.source?.artifactId===source.dataset&&table.source.sessionId===source.session);
 requireMatch(new Set([table,...group.charts].map(c=>c.id)).size===1+source.charts.length);
 for(const chart of source.charts){
   const hits=group.charts.filter(c=>c.source?.artifactId===chart.id&&c.source.runId===(chart.run??source.run)&&c.source.sessionId===(chart.session??source.session));
   requireMatch(hits.length===1&&hits[0].chartFile);
   if(chart.metric)requireMatch(sameConfig(hits[0].query,{kind:'metric',...chart.metric}));
 }
}
export async function verifyGroup(api,id,group,source,stats){
 checkGroup(group,source);
 await Promise.all([...group.tables,...group.charts].map(c=>verifyCard(api,id,c,stats)));
}
async function readLinkedBoard(api,plan,link,previous){
 const {data:list}=await api(base);
 const matches=list.filter(b=>link.id?b.id===link.id:b.name===plan.title.trim());
 requireMatch(matches.length>0&&(!link.id||matches.length===1));
 let board;
 // Legacy drafts only carry session and dataset provenance. Never take the
 // first title match, even if the platform happens to return it first.
 for(const item of matches){
   requireMatch(uuid(item.id));
   const {data}=await api(base+'/'+item.id);
   requireMatch(data?.id===item.id&&data.name===item.name);
   if(data.source?.sessionId!==link.session||!link.id&&data.source.artifactId!==previous.dataset)continue;
   requireMatch(!board&&data.groups?.length===1);
   board=data;
 }
 requireMatch(board);
 return board;
}
// Reopening a saved map only reads the original sources. Never submit or repair cards here.
export async function linkedEntry(api,{link,plan},observe){
 const previous=await nativeSource(api,link,plan);
 requireMatch(previous.charts.length===2);
 let data=await readLinkedBoard(api,plan,link,previous);
 if(observe&&data.groups[0].charts.length<previous.charts.length){
   const start=performance.now();
   while(observe.current()&&performance.now()-start<120000){
     const {run}=await api('/api/assistant/sessions/'+link.session+'/runs/'+link.run);
     if(run?.id!==link.run||run.sessionId!==link.session||run.status!=='running')break;
     if(!observe.current())return null;
     observe.progress('正在发布仪表盘，已写入 '+data.groups[0].charts.length+' / '+previous.charts.length+' 张图表…');
     await new Promise(resolve=>setTimeout(resolve,1500));
     if(!observe.current())return null;
     data=await readLinkedBoard(api,plan,link,previous);
     if(data.groups[0].charts.length>=previous.charts.length)break;
   }
 }
 checkGroup(data.groups[0],previous);
 return {id:data.id,path:'/dashboards?dashboardId='+data.id};
}
async function locate(api,plan,link,previous,stats,resume){
 const data=await readLinkedBoard(api,plan,link,previous);
 const {id}=data;
 if(resume){
   requireMatch(resume.id===id&&resume.added?.length===3&&resume.added.every(uuid));
   const g=data.groups[0];
   requireMatch(g.tables.length===2&&g.charts.length===4&&g.id===resume.group);
   data.groups=[{...g,charts:g.charts.filter(c=>!resume.added.includes(c.id)),tables:g.tables.filter(c=>!resume.added.includes(c.id))}];
 }
 await verifyGroup(api,id,data.groups[0],previous,stats);
 return data;
}
async function stage(api,old,source,guard,bind,expected,progress){
 const {id,groups:[group]}=old;
 const target={dashboardId:id,groupId:group.id};
 const added=[];
 function record(result){
   requireMatch(result.id===id&&result.groupId===target.groupId&&result.cardIds?.length===1&&uuid(result.cardIds[0]));
   added.push(result.cardIds[0]);
 }
 await guard();
 progress?.('正在更新原仪表盘的统计表…',false);
 record(await post(api,'/add-dataset',{...target,sessionId:source.session,datasetArtifactId:source.dataset,name:source.title}));
 if(bind){
   const {data}=await api(base+'/'+id);
   const staged=partition(old,data,added,1);
   await verifyCard(api,id,staged.tables[0],expected);
   source=await bind(source,id,staged);
   matchTable(source,staged);
 }
 for(const [index,chart] of source.charts.entries()){
   progress?.('正在更新图表 '+(index+1)+' / '+source.charts.length+'…',false);
   await guard();
   record(await appendChart(api,target,source,chart));
 }
 return {added,source};
}
function partition(old,current,added,count){
 requireMatch(current.id===old.id&&current.name===old.name&&sameConfig(current.source,old.source)&&current.groups.length===1);
 const [group]=current.groups;
 const select=keep=>({...group,...Object.fromEntries(['tables','charts'].map(k=>[k,group[k].filter(c=>added.includes(c.id)===keep)]))});
 requireMatch(added.length===count&&new Set(added).size===count&&sameConfig(select(false),old.groups[0]));
 return select(true);
}
export async function replaceGroup(api,old,source,expected,guard,resume,bind,progress){
 const {id}=old;
 const read=async()=>(await api(base+'/'+id)).data;
 const batch=resume?{added:resume.added,source}:await stage(api,old,source,guard,bind,expected,progress);
 const {added}=batch;
 source=batch.source;
 progress?.('正在核对新数据和原仪表盘入口…',false);
 const staged=await read();
 const group=partition(old,staged,added,source.charts.length+1);
 await verifyGroup(api,id,group,source,expected);
 const ids=cards=>cards.map(({id})=>({id}));
 const layout={id:group.id,title:group.title,charts:ids(group.charts),tables:ids(group.tables),metrics:[]};
 await guard();
 requireMatch(sameConfig(staged,await read()));
 progress?.('正在替换原仪表盘中的图表…',false);
 const result=await api(base+'/modifyLayout',{method:'POST',body:{id,groups:[layout]}});
 requireMatch(result?.success===true);
 const final=await read();
 requireMatch(final.id===id&&final.name===old.name&&sameConfig(final.groups,[group]));
 await verifyGroup(api,id,group,source,expected);
 return {id,path:'/dashboards?dashboardId='+id,accessible:true,cards:added.length};
}
export async function updateLinkedDashboard(api,plan,link,source,before,after,guard,resume,bind,progress){
 requireMatch(link&&link.session===source.session&&link.run!==source.run);
 const [previous,next]=await Promise.all([nativeSource(api,link,plan,before),nativeSource(api,source,plan,after,!!bind)]);
 requireMatch(previous.dataset!==next.dataset);
 const old=await locate(api,plan,link,previous,before,resume);
 try{return await replaceGroup(api,old,next,after,guard,resume,bind,progress)}
 catch(error){throw Error('看板更新未确认，可能存在已追加的卡片，请先核对原看板，不要重发。',{cause:error})}
}
