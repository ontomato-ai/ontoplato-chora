import {receipt} from './design-context.mjs';
 // Only the latest immersive result reopens automatically. Other historical maps remain collapsed.
export async function autoDisplay(api,message,historyOnly,mountedAt){
   const {sessionId,runId}=message;
   if(![sessionId,runId].every(k=>typeof k==='string'&&/^[\w-]+$/.test(k)))return false;
   if(historyOnly===false)return true;
   const path='/api/assistant/sessions/'+sessionId;
   const {session}=await api(path);
   if(session?.id!==sessionId||session.latestRun?.id!==runId||session.latestRun.status!=='stopped')return false;
   const result=await receipt(api,{sessionId,runId});
   if(result.config?.some?.(layer=>layer.presentation==='immersive'))return true;
   if(historyOnly)return false;
   const {run}=await api(path+'/runs/'+runId);
   return run?.sessionId===sessionId&&run.id===runId&&run.stopReason==='stop'&&Date.parse(run.finishedAt)>=mountedAt;
 }
