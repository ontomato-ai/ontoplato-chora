import {digest} from '../../portable/protocol.mjs';
import {runQuestion} from '../../geo-agent/request-coverage.mjs';
import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {precedingRun,continuation,regroup,groupingOnly} from './preview-continuation.mjs';
export async function receipt(api,{sessionId,runId},optional=false,hint){
 const valid=x=>typeof x==='string'&&/^[\w-]+$/.test(x);
 if(!valid(sessionId)||!valid(runId))throw Error('无效会话');
 const path='/api/assistant/sessions/'+sessionId;
 const [result,early]=await Promise.all([api(path+'/runs/'+runId),
   valid(hint)?api(path+'/artifacts/'+hint+'/content',{text:true}):undefined]);
 const files=result.artifacts.filter(f=>f.sessionId===sessionId&&f.runId===runId&&/^outputs\/chora-explore-[a-f0-9-]{36}\.json$/.test(f.path));
 if(optional&&result.run.sessionId===sessionId&&result.run.id===runId&&result.run.status==='stopped'&&!result.artifacts.length)return;
 if(result.run.status!=='stopped'||result.run.stopReason!=='stop'||files.length!==1||!valid(files[0].id))throw Error('未找到已完成专题');
 const f=files[0],body=f.id===hint?early:await api(path+'/artifacts/'+f.id+'/content',{text:true});
 if(body.length>50000||await digest(body)!==f.sha256)throw Error('专题附件已变化');
 const {version,config,facts,continuationOf,grouping}=JSON.parse(body);
 const question=await runQuestion(async()=>result,{ONTOMATO_SESSION_ID:sessionId,ONTOMATO_RUN_ID:runId});
 return {version,config,facts,question,f,continuationOf,grouping,runId};
}
export async function previousReceipt(api,sessionId,runId,hint){
   // Fetch the expected predecessor concurrently. Session ordering, artifact
   // digest and the actual continuation link remain authoritative.
   const [history,candidate]=await Promise.all([api('/api/assistant/sessions/'+sessionId),
     typeof hint==='string'&&/^[\w-]+$/.test(hint)?receipt(api,{sessionId,runId:hint},true):undefined]);
   let id=runId;
   for(let i=0;i<3;i++){
     id=precedingRun(history.messages,id);
     if(!id)return;
     const previous=id===hint&&candidate?candidate:await receipt(api,{sessionId,runId:id},true);
     if(previous)return previous;
   }
 };

export async function presentationChange(api,sessionId,runId,config,question,signal,verified){
 if(config.length!==1||!config[0]?.view||!/聚合|分组显示|直接显示|直接展示|独立显示|cluster/i.test(question))return;
 if(/实时|动态更新|自动更新|自动刷新|持续更新|持续刷新|live|auto.?refresh/i.test(question))return;
 const prior=verified??await previousReceipt(api,sessionId,runId);
 const derived=continuation(prior,config,question);
 if(!derived||prior.continuationOf)return;
 const original=await design(api,prior.config,prior.question,signal);
 verifyDesign(prior.facts,original.facts,3);
 return {config:derived,question:prior.question+'\n'+question,continuationOf:prior.runId};
}

export async function groupingChange(api,sessionId,runId,enabled,question,signal,verified){
 if(!groupingOnly(question)||/静态|刷新|实时|筛选|换成|颜色|字段|来源|数据源|停止更新/.test(question))
   throw Error('同时修改其他设置时请使用完整 design 数组');
 const prior=verified??await previousReceipt(api,sessionId,runId);
 if(!prior||prior.continuationOf||![2,3].includes(prior.version))throw Error('无法核实上一轮独立点图，请核对来源');
 const config=regroup(prior,enabled);
 const original=await design(api,prior.config,prior.question,signal);
 verifyDesign(prior.facts,original.facts,prior.version);
 return {config,question:prior.question+'\n'+question,continuationOf:prior.runId,grouping:enabled};
}
