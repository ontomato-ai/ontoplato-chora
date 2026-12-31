// Only start metadata for the latest completed map turn. The actual mounted
// card releases the image read, once, after the panel's history gate.
export function latestMap(history,session,agent){
 if(history?.session?.id!==session||history.session.agentId!==agent||!Array.isArray(history.messages))return;
 const run=history.session.latestRun??history.runs?.at(-1);
 if(run?.status!=='stopped'||typeof run.id!=='string'||!/^[\w-]+$/.test(run.id))return;
 const ready=history.messages.some(({runId,message})=>runId===run.id&&message?.role==='toolResult'&&
   !message.isError&&Array.isArray(message.content)&&message.content.some(part=>part.text?.includes?.('ExploreReady')));
 if(!ready)return;
 // This is a download hint only. receipt still checks the run and hashes the file.
 const latest=history.latestRun;
 const candidates=latest?.run?.id===run.id&&latest.run.sessionId===session?latest.artifacts:null;
 const files=Array.isArray(candidates)?candidates:history.artifacts;
 const matches=Array.isArray(files)?files.filter(f=>f?.sessionId===session&&f.runId===run.id&&
   /^outputs\/chora-explore-[a-f0-9-]{36}\.json$/.test(f.path)&&typeof f.id==='string'&&/^[\w-]+$/.test(f.id)):[];
 const file=matches.length===1?matches[0]:undefined;
 return {sessionId:session,runId:run.id,artifact:file?.id};
}
export function previewStart(){
 let ticket,started=false;
 function prepare(message,signal,read){
   if(started||!message||signal.aborted)return;
   started=true;
   const controller=new AbortController();
   const active=AbortSignal.any([controller.signal,signal]);
   const {promise,resolve}=Promise.withResolvers();
   const timer=setTimeout(()=>controller.abort(),1200);
   active.addEventListener('abort',()=>{clearTimeout(timer);resolve(false);ticket=null},{once:true});
   const work=read(message,active,promise).then(value=>({value}),error=>({error}));
   ticket={message,work,resolve,timer,controller,active};
 }
 function take(message,signal){
   const job=ticket;
   if(!job||job.active.aborted||signal.aborted||job.message.sessionId!==message.sessionId||job.message.runId!==message.runId)return;
   ticket=null;
   clearTimeout(job.timer);
   signal.addEventListener('abort',()=>job.controller.abort(),{once:true});
   job.resolve(true);
   return job.work.then(({value,error})=>{
     signal.throwIfAborted();
     if(error)throw error;
     return value;
   });
 }
 return {prepare,take};
}
