import {indexedTurns,validId,stored,snapshot,content,observedRef,historyTurns,savedSources} from './history-reader.mjs';
export {observedRef,analysisSources,rememberAnalysis,sessionPurpose} from './history-reader.mjs';
import {describeRun} from './history-description.mjs';
import {parseBinding} from '../../portable/metric-charts.mjs';
import {identity} from '../../portable/protocol.mjs';
import {libraryRows} from '../../portable/library.mjs';
import {mapResults,storedMapLinks,historyPrompt} from './result.mjs';

export function runMaps(result,session,run){
 const r=result?.run;
 if(!r||r.id!==run||r.sessionId!==session||r.status!=='stopped'||r.stopReason!=='stop'||r.errorMessage)return [];
 const artifacts=result.artifacts;
 const refs=mapResults({ok:true,runId:run,sessionId:session,artifacts},session);
 return refs.filter(ref=>{
   const path='outputs/map-'+ref.split('.')[2]+'.html';
   return artifacts.some(a=>a.runId===run&&a.sessionId===session&&a.path===path&&/^[a-f0-9]{64}$/.test(a.sha256));
 });
}

// HTML-only attachments have their own digest and must never become editor sourceRefs.
export function originals(result,session,run,paired){
 return (result.artifacts??[]).flatMap(file=>{
   const suffix=/^outputs\/map-([a-f0-9]{8}-[a-f0-9]{3})\.html$/.exec(file?.path)?.[1];
   if(!suffix||file.sessionId!==session||file.runId!==run||!validId(file.id)||
      !/^[a-f0-9]{64}$/.test(file.sha256)||paired.some(ref=>ref.split('.')[2]===suffix))return [];
   return ['html:'+[session,run,suffix,file.sha256].join('.')];
 });
}

function references(records,runResult,session,agent,paths){
 const refs=new Set();
 for(const {message:m,id,runId} of records){
   const observed=observedRef(m,session,agent,paths);
   if(observed)refs.add(observed);
   if(m.role==='user'){
     const prompt=historyPrompt(content(m));
     if(prompt?.draft)refs.add(prompt.draft);
   }
   if(m.role!=='assistant'||!id||id!==runResult.run.answerMessageId)continue;
   for(const [,url] of storedMapLinks({sessionId:session,runId,text:content(m)},session,paths)){
     const ref=url.split('?sourceRef=')[1];
     if(stored.test(ref))refs.add(ref);
   }
 }
 return refs;
}

async function bindingOrigin(api,path,session,agent,message){
 const raw=content(message).trim().replaceAll('\r\n','\n');
 if(historyPrompt(raw)?.kind!=='cards')return null;
 const job=parseBinding(raw);
 if(!job?.session||job.session===session)return null;
 const owner=await api(path+job.session);
 if(owner.session?.id!==job.session||owner.session.agentId!==agent)return null;
 const result=await api(path+job.session+'/runs/'+job.run);
 if(result.run?.sessionId!==job.session||result.run.id!==job.run||result.run.stopReason!=='stop')return null;
 const questions=result.messages.filter(r=>r.runId===job.run&&r.message?.role==='user');
 return questions.length===1?historyPrompt(content(questions[0].message))?.draft:null;
}

export async function recoverMaps(api,session,agent,paths,signal,files,archiveEntry,verified){
 if(!validId(session)||!validId(agent))throw Error('会话标识缺失。');
 const path='/api/assistant/sessions/';
 signal.throwIfAborted();
 const reuse=verified?.session===session&&verified.agent===agent&&
   Array.isArray(verified.messages)&&Array.isArray(verified.refs);
 const turns=reuse?indexedTurns(verified):await historyTurns(api,path+session,session,agent,signal);
 const found=new Map(),unresolved=new Set();
 const descriptions=new Map();
 let catalog,partial=false;
 const add=(ref,turn,kind,title='')=>{if(!found.has(ref)||found.get(ref).turn<turn)found.set(ref,{ref,turn,kind,title})};
 const readRun=(sid,run)=>api(path+sid+'/runs/'+run);
 async function lookup(ref,turn){
   if(found.has(ref)&&(turn===null||found.get(ref).turn>=turn))return;
   const parts=snapshot.exec(ref);
   if(parts){
     if(parts[1]!==session){
       const other=await api(path+parts[1]);
       if(other.session?.id!==parts[1]||other.session.agentId!==agent){unresolved.add(ref);return}
     }
     const verified=runMaps(await readRun(parts[1],parts[2]),parts[1],parts[2]);
     if(verified.includes(ref))add(ref,turn,'查看时的地图');
     else unresolved.add(ref);
     return;
   }
   catalog??=identity(api).then(owner=>libraryRows(api,owner,{path:paths[0]}));
   const item=(await catalog).find(row=>row.ref===ref);
   if(item)add(ref,turn,item.kind,item.title);
   else if(archiveEntry&&/^(draft|board)-/.test(ref)){
     try{
       const {archive}=await archiveEntry(api,ref);
       if(archive)add(ref,turn,'历史模拟快照',archive.plan.title);
       else unresolved.add(ref);
     }catch(error){
       unresolved.add(ref);
       if(![403,404].includes(error.status))throw error;
     }
   }else unresolved.add(ref);
 }
 async function collect({run,records,turn}){
   const result=await readRun(session,run);
   if(result.run?.id!==run||result.run.sessionId!==session)throw Error('轮次不匹配。');
   const paired=runMaps(result,session,run);
   for(const item of await describeRun(api,result,records,paired,paths,signal)){
     descriptions.set(item.ref,{...item,turn,kind:'会话地图'});
     add(item.ref,turn,'会话地图');
   }
   for(const ref of originals(result,session,run,paired))add(ref,turn,'原始地图预览',result.run.stopReason==='stop'?'只读附件':'轮次未正常完成');
   const refs=references(records,result,session,agent,paths);
   for(const {message,runId} of records){
     if(message.role!=='user')continue;
     const draft=await bindingOrigin(api,path,session,agent,message);
     if(draft)refs.add(draft);
   }
   for(const ref of refs){
     signal.throwIfAborted();
     try{await lookup(ref,turn)}catch{signal.throwIfAborted();partial=true}
   }
 }
 // Keep only two reads in flight; cancel when switching away from this session.
 for(let i=0;i<turns.length;i+=2){
   signal.throwIfAborted();
   const batch=await Promise.allSettled(turns.slice(i,i+2).map(collect));
   if(batch.some(v=>v.status==='rejected'))partial=true;
 }
 // A saved association locates the map, but never grants access to it.
 const saved=reuse?verified:await savedSources(files,session,agent);
 for(const ref of saved.refs){
   signal.throwIfAborted();
   await lookup(ref,null);
 }
 signal.throwIfAborted();
 return {items:[...found.values()].map(row=>descriptions.get(row.ref)??row).sort((a,b)=>b.turn-a.turn||Number(!!b.answer)-Number(!!a.answer)||(b.seq??0)-(a.seq??0)||a.ref.localeCompare(b.ref)),partial,unavailable:unresolved.size};
}
