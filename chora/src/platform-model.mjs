import {mapAgentId} from './map-agent-id.mjs';
import {intent} from './intent.mjs';
import {t} from './locale.mjs';

const route='/api/assistant/sessions';
export const platformIntent=(text,signal)=>platformMessage(text,signal,false);
export const platformDeckState=(text,signal)=>platformMessage(text,signal,true);
async function platformMessage(text,signal,regular){
  const tk=localStorage.getItem('data_agent_token');
  async function call(path,body,abort=signal){
    const response=await fetch(path,{method:body?'POST':'GET',redirect:'error',signal:abort,
      headers:{tk:tk||'','Accept-Language':document.documentElement.lang,...(body?{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()}:{})},
      body:body?JSON.stringify(body):undefined});
    if(!response.ok)throw Error(t('平台模型调用失败，请检查模型服务和地图助手使用权限。','Platform request failed. Check the model service and map assistant permissions.'));
    return response.json();
  }
  if(!tk)throw Error(t('请先登录 OntoPlato。','Sign in to OntoPlato first.'));
  const options=await call('/api/data-query/model-options');
  if(options.success!==true)throw Error(t('无法读取域模型配置。','Cannot read the domain model options.'));
  if(!options.data.defaultModel)throw Error(t('当前域尚未配置默认对话模型，请在 OntoPlato 模型配置中设置。','Set a default chat model in OntoPlato model settings for this domain.'));
  const agents=await call('/api/assistant/agents');
  let agentId=agents.agents.find(a=>a.kind==='regular'&&a.enabled)?.id;
  if(!regular){
    const domain=(await call('/api/data-query/domain-config/metadata')).data?.domainId;
    agentId=await mapAgentId(domain);
    if(!agents.agents.some(a=>a.id===agentId))agentId=await mapAgentId(domain,true);
  }
  if(!agents.agents.some(a=>a.id===agentId&&a.enabled))throw Error(t('请检查地图助手是否已安装并取得使用权限。','Check installation and access to the map assistant.'));
  const {session}=await call(route,{agentId});
  const path=route+'/'+encodeURIComponent(session.id)+'/runs';
  const started=await call(path,{message:text});
  let snapshot=started.snapshot;
  if(!snapshot?.run?.id)throw Error(t('平台未返回模型任务。','No model run was returned.'));
  const run=path+'/'+encodeURIComponent(snapshot.run.id);
  try{
    while(snapshot.run.status==='running'){
      await new Promise(resolve=>setTimeout(resolve,600));
      snapshot=await call(run);
    }
    if(snapshot.run.stopReason!=='stop')throw Error(t('模型未完成，请检查平台模型配置后重试。','The model did not finish. Check platform model settings and retry.'));
    const message=snapshot.messages.map(record=>record.message).findLast(m=>m.role==='assistant');
    const result=typeof message?.content==='string'?message.content:message?.content?.filter(v=>v.type==='text').map(v=>v.text).join('');
    if(regular){
      const json=result?.trim().match(/^```(?:json)?\s*([\s\S]+?)\s*```$/i)?.[1]??result;
      try{return JSON.parse(json)}catch{throw Error('智能助手未返回可校验的 set-deck-state 参数，已保留原图')}
    }
    try{return intent(JSON.parse(result))}catch{throw Error(t('模型输出未通过地图动作校验。','The response did not match a supported map action.'))}
  }finally{
    if(signal.aborted&&snapshot.run.status==='running')await call(run+'/cancel',{},AbortSignal.timeout(5000)).catch(()=>{});
  }
}
