// Only a verified panel history match can start a detached image read.
// The mounted card alone releases the final identity check and display.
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
// Verify the actual tool response as well as the panel's display eligibility.
export function confirmedTurn(history,turn,agent){
 if(!turn?.runId||history?.session?.id!==turn.sessionId||history.session.agentId!==agent||
    !Array.isArray(history.messages))return false;
 return history.messages.some(({runId,message})=>runId===turn.runId&&message?.role==='toolResult'&&
   !message.isError&&Array.isArray(message.content)&&message.content.some(part=>{
     if(typeof part?.text!=='string'||!part.text.includes('ExploreReady'))return false;
     let result;
     try{result=JSON.parse(part.text)}catch{return false}
     return result?.marker==='ExploreReady'&&!!result.facts?.hash&&Array.isArray(result.facts.summary);
   }));
}
// The host's authorized projection omits tool results. Check the matching
// assistant turn here and the raw successful tool receipt separately.
export function visibleTurn(history,turn,agent){
 return !!turn?.runId&&history?.session?.id===turn.sessionId&&history.session.agentId===agent&&
   Array.isArray(history.messages)&&history.messages.some(row=>row?.runId===turn.runId&&
     row.message?.role==='assistant'&&!row.message.isError);
}
export function previewStart(){
 let ticket,started=false;
 function prepare(message,signal,read){
   if(started||!message||signal.aborted)return;
   started=true;
   const controller=new AbortController();
   const active=AbortSignal.any([controller.signal,signal]);
   const {promise,resolve}=Promise.withResolvers();
   const permit=Promise.withResolvers();
   const timer=setTimeout(()=>controller.abort(),1200);
   active.addEventListener('abort',()=>{clearTimeout(timer);permit.resolve(false);resolve(false);ticket=null},{once:true});
   const work=read(message,active,promise,permit.promise).then(value=>({value}),error=>({error}));
   ticket={message,work,resolve,timer,controller,active,permit};
   return ()=>{
     if(ticket?.active===active&&!active.aborted)permit.resolve(true);
   };
 }
 function take(message,signal){
   const job=ticket;
   if(!job||job.active.aborted||signal.aborted||job.message.sessionId!==message.sessionId||job.message.runId!==message.runId)return;
   ticket=null;
   clearTimeout(job.timer);
   signal.addEventListener('abort',()=>job.controller.abort(),{once:true});
   job.permit.resolve(true);
   job.resolve(true);
   return job.work.then(({value,error})=>{
     signal.throwIfAborted();
     if(error)throw error;
     return value;
   });
 }
 return {prepare,take};
}
