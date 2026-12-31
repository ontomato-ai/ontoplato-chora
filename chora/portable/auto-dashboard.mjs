import {compatible,changeSelection} from './dashboard-parameters.mjs';
import {bindRequest,parseBinding,boundCharts,tableFor} from './metric-charts.mjs';
import {isGeoAgent} from '../geo-agent/agent-name.mjs';
import {runQuestion,validVersion as uuid} from '../geo-agent/request-coverage.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {parseStats,requestStats,statistics} from './statistics.mjs';
import {statisticsRecipe} from './statistics-recipe.mjs';
import {nativeSource,publishChecked} from './native-dashboard.mjs';
import {checkGroup,replaceGroup,verifyGroup} from './linked-dashboard.mjs';

const boards='/api/dashboards',sessions='/api/assistant/sessions';
const conflict='已有同名仪表盘，无法确认来自这张地图，已停止。请核对左侧仪表盘或修改地图标题。';
const changed='发布范围或原仪表盘已变化，请刷新后重新核对。';
function check(value,reason=conflict){if(!value)throw Error(reason)}
function question(api,{session,run}){
 return runQuestion(api,{ONTOMATO_SESSION_ID:session,ONTOMATO_RUN_ID:run});
}
async function findBoard(api,title){
 check(title&&title.length<=120,'仪表盘名称须为 1 至 120 字。');
 const {data}=await api(boards);
 check(Array.isArray(data),'无法读取仪表盘目录。');
 const hits=data.filter(b=>b.name===title);
 if(!hits.length)return null;
 check(hits.length===1&&uuid(hits[0].id));
 const {data:board}=await api(boards+'/'+hits[0].id);
 check(board?.id===hits[0].id&&board.name===title&&board.groups?.length===1);
 return board;
}
async function currentSource(api,board,message,plan){
 const [group]=board.groups;
 check(group.tables?.length===1&&!group.metrics?.length);
 const table=group.tables[0].source;
 check(uuid(table?.sessionId)&&uuid(table.artifactId));
 const session=table.sessionId;
 const runs=new Map(group.charts.map(c=>[c.source?.runId,c.source?.sessionId]));
 if(!runs.size)runs.set((await api(sessions+'/'+session)).latestRun?.run?.id,session);
 check(runs.size<=2);
 let binding,run;
 for(const [id,origin] of runs){
   check(uuid(id)&&uuid(origin));
   const ref={session:origin,run:id};
   const job=parseBinding(await question(api,ref));
   if(job){
     check(!binding&&job.id===board.id&&job.table===group.tables[0].id&&(job.session??origin)===session);
     binding=ref;
   }else check(origin===session);
   const first=job?.run??id;
   check(!run||run===first);
   run=first;
 }
 const ref={session,run};
 const original=await question(api,ref);
 check(original.includes('\nChoraStats-v1 ')&&parseStats(original).key===parseStats(message).key);
 let source=await nativeSource(api,ref,plan,undefined,true);
 check(table.artifactId===source.dataset);
 if(binding)source=await boundCharts(api,source,binding,group);
 const partial=group.charts.length<source.charts.length;
 if(partial){
   check(original===message&&board.source?.sessionId===session&&board.source.artifactId===source.dataset);
   checkGroup(group,{...source,charts:source.charts.filter(c=>group.charts.some(g=>g.source.artifactId===c.id))},true);
 }else checkGroup(group,source);
 return {ref,original,partial,binding,source};
}

// Read-only until the user confirms the displayed scope. No conversation
// search: only a verified draft link or a dashboard's exact source can match.
// Reuse only previously verified immutable attachment provenance within this editor.
const verified=new WeakMap();
function provenance(board){
 const copy=JSON.parse(JSON.stringify(board));
 delete copy.updatedAt;
 const [group]=copy.groups;
 const query=group.tables?.[0]?.query;
 if(!query||![...group.tables,...group.charts].every(c=>sameConfig(c.query,query)))return null;
 for(const c of [...group.tables,...group.charts])delete c.query.parameters;
 return copy;
}
export async function prepareDashboard(session,data,filters,interactive=false){
 const {draft,api}=session,{plan,link}=draft;
 const message=await requestStats(session.ids.draft,draft,filters);
 const {keys}=parseStats(message);
 const stats=await statistics(plan,data,keys);
 if(stats.kind!=='coverage')statisticsRecipe(plan,stats);
 const board=await findBoard(api,plan.title.trim());
 if(link&&stats.kind==='coverage'){
   check(!link.id||board?.id===link.id);
   const source=await nativeSource(api,link,plan,stats.expected);
   const group=board?.groups[0];
   if(group&&group.charts.length<source.charts.length){
     // Repair only an interrupted first publication. An interrupted replacement
     // may contain both generations and must never be treated as a new board.
     check(!link.id&&board.source?.sessionId===source.session&&board.source.artifactId===source.dataset);
     check(source.charts.every(c=>c.metric));
     const existing=source.charts.filter(c=>group.charts.some(g=>g.source?.artifactId===c.id));
     checkGroup(group,{...source,charts:existing},true);
     return {auto:true,stats,message,board,ref:link,mode:'complete'};
   }
   if(board)checkGroup(group,source);
   return {auto:true,stats,message,board,ref:link,mode:board?'verify':'create'};
 }
 const saved=interactive&&stats.kind==='pair'&&board?verified.get(session):null;
 const current=saved&&saved.draft===draft&&sameConfig(saved.source,provenance(board))?
   saved.current:board&&await currentSource(api,board,message,plan);
 if(current&&!current.partial&&stats.kind==='pair'){
   const recipe=statisticsRecipe(plan,stats).recipe;
   if(parseStats(current.original).revision===draft.revision&&compatible(current.source,recipe)){
     if(interactive){
       const source=provenance(board);
       if(source)verified.set(session,{draft,source,current});
     }
     const values=recipe.parameters;
     const reused=sameConfig(board.groups[0].tables[0].query.parameters,values);
     return {auto:true,stats,message,board,values,mode:reused?'verify':'update'};
   }
 }else if(current?.original===message){
   return {auto:true,stats,message,board,ref:current.ref,binding:current.binding,mode:current.partial?'complete':'verify'};
 }
 return {auto:true,stats,message,board,agentId:await resolveAgent(api),mode:board?'update':'create'};
}
async function resolveAgent(api){
 const {agents}=await api('/api/assistant/agents');
 const matches=agents.filter(a=>a.enabled&&isGeoAgent(a.name)&&uuid(a.id));
 check(matches.length===1,'未找到唯一可用的地理 Chora，请联系管理员检查智能体与访问权限。');
 return matches[0].id;
}

const pollMs=800,waitMs=240000;
function pause(signal){
 return new Promise(resolve=>{
   function done(){clearTimeout(timer);signal.removeEventListener('abort',done);resolve()}
   const timer=setTimeout(done,pollMs);
   signal.addEventListener('abort',done,{once:true});
 });
}
async function prepareRun(api,scope,signal,progress){
 const {agentId,message,follow}=scope;
 const binding=!!parseBinding(message);
 const create=(path,body)=>api(path,{method:'POST',body,idempotencyKey:crypto.randomUUID()});
 const stage=binding?'正在绑定统计表与图表':'正在按地图取数和制图';
 progress(stage+'…',!binding);
 const {session}=follow?{session:{id:follow}}:await create(sessions,{agentId});
 check(uuid(session?.id)&&(follow||session.agentId===agentId),'未确认统计任务，请先核对左侧仪表盘。');
 signal.throwIfAborted();
 const path=sessions+'/'+session.id+'/runs';
 const {delivery}=await create(path,{message});
 check(delivery?.delivery==='run'&&uuid(delivery.runId),'未确认取数运行，请先核对地理 Chora 的任务状态。');
 const url=path+'/'+delivery.runId;
 const start=Date.now();
 while(!signal.aborted&&Date.now()-start<waitMs){
   const {run,artifacts}=await api(url);
   check(run?.id===delivery.runId&&run.sessionId===session.id,'统计任务不匹配。');
   if(run.finishedAt){
     check(run.status==='stopped'&&run.stopReason==='stop','统计任务未正常完成，请检查取数权限和服务。');
     check(artifacts?.some(f=>f.runId===run.id&&f.path?.endsWith('.chart.json')),
       binding?'统计表已写入，图表绑定未确认，请先核对原仪表盘。':'地理 Chora 未生成完整统计，未写入仪表盘。请检查本体权限、取数服务和已安装的技能。');
     return {session:session.id,run:run.id};
   }
   progress(stage+' · 已等待 '+Math.floor((Date.now()-start)/1000)+' 秒',!binding);
   if(!signal.aborted)await pause(signal);
 }
 try{await api(url+'/cancel',{method:'POST',body:{}})}
 catch{throw Object.assign(Error('已中止发布，后台取数停止状态未确认，请查看地理 Chora。'),{unconfirmed:true})}
 throw Error(binding?'统计表已写入，图表绑定超时，请先核对原仪表盘。':signal.aborted?'已取消统计，未写入仪表盘。':'取数超时，未写入仪表盘，请核对服务后重试。');
}

async function applyDashboard(api,draft,scope,validate,guard,{signal,progress}){
 const {plan}=draft,{stats,message,board,mode}=scope;
 const {keys,revision}=parseStats(message);
 check(revision===draft.revision,changed);
 async function fresh(){
   const {data}=await validate(plan);
   check(sameConfig(stats,await statistics(plan,data,keys)),'本体数据与预览不同，请先刷新地图再发布。');
   await guard();
   signal.throwIfAborted();
 }
 const unchanged=async()=>check(sameConfig(board,await findBoard(api,plan.title.trim())),changed);
 progress('正在核对本体数据和草稿版本…');
 if(scope.values){
   progress('正在同步并核对仪表盘…',false);
   return changeSelection(api,board,scope.values,stats,guard);
 }
 await Promise.all([unchanged(),fresh()]);
 let ref=scope.ref;
 if(!ref){
   ref=await prepareRun(api,scope,signal,progress);
   progress('正在复核正式统计与当前地图…');
 }
 const recheck=scope.ref?Promise.resolve():fresh();
 const load=async()=>{
 if(!(stats.kind==='coverage'&&draft.link&&sameConfig(ref,draft.link)))check(await question(api,ref)===message,changed);
 let source=await nativeSource(api,ref,plan,stats,true);
 if(scope.binding)source=await boundCharts(api,source,scope.binding,board.groups[0]);
 return source;
 };
 const [source]=await Promise.all([load(),recheck,unchanged()]);
 await guard();
 signal.throwIfAborted();
 if(mode==='verify'){
   progress('正在核对已发布的卡片…',false);
   await verifyGroup(api,board.id,board.groups[0],source,stats);
   return {path:'/dashboards?dashboardId='+board.id,cards:1+source.charts.length,accessible:true,reused:true};
 }
 progress('正在写入并核对统计表…',false);
 const bind=scope.binding||draft.link?undefined:async(s,id,group)=>{
   const table=tableFor(group,s);
   // replaceGroup already verified the staged table.
   await guard();
   const message=bindRequest(s.run,id,table.id,s.session);
   // A resumed session may still have an earlier, immutable Skill snapshot.
   const target=mode==='complete'?{agentId:await resolveAgent(api)}:{follow:s.session};
   const job=await prepareRun(api,{message,...target},signal,progress);
   check(await question(api,job)===message,changed);
   const bound=await boundCharts(api,s,job,group);
   progress('正在逐张写入和核对图表…',false);
   return bound;
 };
 if(mode==='update'){
   try{return await replaceGroup(api,board,source,stats,guard,undefined,bind,progress)}
   catch(error){throw Error('更新未确认，可能已追加部分卡片。请先核对原仪表盘，勿重复提交。',{cause:error})}
 }
 return publishChecked(api,plan.title.trim(),source,guard,stats,bind,mode==='complete'?board.id:undefined,progress);
}
export async function autoDashboard(api,draft,scope,validate,guard,task){
 const work=()=>applyDashboard(api,draft,scope,validate,guard,task);
 const name='chora-dashboard:'+draft.plan.title.trim();
 return globalThis.navigator?.locks?globalThis.navigator.locks.request(name,{signal:task.signal},work):work();
}
