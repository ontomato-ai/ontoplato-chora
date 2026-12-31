import {digest} from '../../portable/protocol.mjs';
import {maintain} from '../../geo-agent/tile-maintenance.mjs';
import {runQuestion} from '../../geo-agent/request-coverage.mjs';

export async function chatTiles(api,files,appId,agentId,event,signal){
 const {sessionId,runId}=event;
 if(!event.ok||![sessionId,runId].every(id=>typeof id==='string'&&/^[\w-]+$/.test(id)))return;
 const history=await api('/api/assistant/sessions/'+sessionId);
 if(history.session?.agentId!==agentId||history.latestRun?.run?.id!==runId||
   history.latestRun.run.status!=='stopped'||history.latestRun.run.stopReason!=='stop')return;
 const question=await runQuestion(api,{ONTOMATO_SESSION_ID:sessionId,ONTOMATO_RUN_ID:runId});
 let stage='核对用户权限';
 try{
   const receipts=history.latestRun.artifacts.filter(f=>f.sessionId===sessionId&&f.runId===runId&&/^outputs\/chora-tiles-[a-f0-9-]{36}\.json$/.test(f.path));
   if(receipts.length!==1||!/^[-\w]+$/.test(receipts[0].id))throw Error('回执不唯一');
   const file=receipts[0];
   const body=await api('/api/assistant/sessions/'+sessionId+'/artifacts/'+file.id+'/content',{text:true});
   if(await digest(body)!==file.sha256)throw Error('回执不一致');
   const {kind,version,choices}=JSON.parse(body);
   if(kind!=='chora-tiles'||version!==1)throw Error('回执格式无效');
   const result=await maintain({api,files,appId,agentId,question,signal,choices,stage:s=>{stage=s}});
   const task=result.schedule;
   return '私有瓦片 · '+result.status+(result.pairs?' · '+result.pairs+' 对 MVT / PNG':'')+
     (task?' · 每天 '+task.time+' 北京时间 · '+(task.enabled&&task.status==='PUBLISHED'?'已启用':'请核对平台任务状态'):'');
 }catch(error){
   return '私有瓦片 · '+stage+'（'+(error.status??'未完成')+'）';
 }
}
