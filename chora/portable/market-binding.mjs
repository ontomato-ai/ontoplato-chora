import {identity} from './current-user.mjs';

const applications='/api/data-query/platform/applications';
const validId=value=>typeof value==='string'&&/^[\w-]+$/.test(value);
export function checkDelivery(delivery,domainId){
 const skills=delivery?.skills?.filter(s=>s.name==='chora-spatial');
 if(skills?.length!==1||skills[0].namespace?.kind!=='domain'||skills[0].namespace.domainId!==domainId)
   throw Error('应用技能与当前业务域不一致，请按目标域重新生成安装包。');
}

export function workspaceEntry(app,id){
 const path='/applications/'+id+'/workbench';
 const uses=app?.panelUses;
 const use=Array.isArray(uses)&&uses.length===1?uses[0]:null;
 const legacy=use?.panelId==='chora-spatial-workbench'&&
   (use.pageKey===undefined||use.pageKey===use.panelId);
 const prefix=id+'-panel-';
 const installed=typeof use?.panelId==='string'&&use.panelId.startsWith(prefix)&&
   /^[1-9]\d*$/.test(use.panelId.slice(prefix.length))&&use.pageKey===id+':workbench';
 if(!app||app.id!==id||use?.id!=='workbench'||!(legacy||installed)||use.path!==path)
   throw Error('地图应用入口不匹配，请核对工作区登记。');
 return {app:id,path,panel:use.panelId,allowStandalone:app.allowStandalone!==false};
}

export function checkMarketApp(app,appId,domainId,agentId){
 const entry=workspaceEntry(app,appId);
 const agent=app.panelUses[0].defaultAgent;
 if(app.managed!==true||entry.panel==='chora-spatial-workbench'||agent?.kind!=='id'||agent.id!==agentId||
    (app.domainId!=null&&String(app.domainId)!==domainId))
   throw Error('无法核实插件归属或会话智能体。');
 // The catalogue only returns delivery settings to maintainers.
 if(app.delivery!==undefined)checkDelivery(app.delivery,domainId);
 return entry;
}

// Resolve on each invocation. Do not accept an application ID from model output.
export async function marketBinding(api,domainId,sessionId){
 if(!validId(domainId)||!validId(sessionId))throw Error('缺少业务域或会话标识。');
 const actor=await identity(api);
 if(actor.domainId!==domainId)throw Error('当前业务域与安装包不一致。');
 const {session}=await api('/api/assistant/sessions/'+sessionId);
 if(session?.id!==sessionId||!validId(session.agentId))throw Error('会话归属不匹配。');
 const {data}=await api(applications+'?purpose=navigation');
 const entries=data.filter(a=>a.names?.['zh-CN']==='地理 Chora'&&
   /^app-[a-z0-9-]{1,60}$/.test(a.id)&&a.entryPaths?.includes('/applications/'+a.id+'/workbench'));
 if(entries.length!==1)throw Error('无法唯一核实已授权的地理工作区。');
 const appId=entries[0].id;
 if(session.applicationId?.startsWith('app-')&&session.applicationId!==appId)
   throw Error('会话属于其他应用。');
 const {data:app}=await api(applications+'/catalogue/'+appId);
 const entry=checkMarketApp(app,appId,domainId,session.agentId);
 if(app.ownerUserId!=null&&entries[0].ownerUserId!=null&&String(app.ownerUserId)!==String(entries[0].ownerUserId))
   throw Error('工作区归属已变化。');
 return {entry,config:{domainId,appId,agentId:session.agentId}};
}
