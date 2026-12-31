import {marketBinding,workspaceEntry} from './market-binding.mjs';
import {identity} from './current-user.mjs';
import {validateTracking} from '../src/multi/tracking.mjs';
import {checkRecipe} from './result.mjs';
import {checkPlan,plain} from '../src/multi/model.mjs';
import {checkLinks} from '../src/multi/linkage.mjs';
import {validateConnections} from '../geo-agent/selection.mjs';

export const editorName='地理可视化';
export const legacyEditorName='Chora 地图编辑器';
export const editorPanel='chora-editor';
export const editorId='chora-editor:ChoraMapEditor';
import {viewerId} from './viewer-id.mjs';
export {viewerId};
const applications='/api/data-query/platform/applications';
export const entryRoot=applications+'/';
import {draftRef} from './resource-key.mjs';
export {digest,parseReference,resourceKey} from './resource-key.mjs';
export function resources(key,editorPath){
 if(!draftRef.test('draft-'+key))throw Error('草稿编号无效');
 const panel='chora-map-'+key;
 return {draft:'chora-edit-'+key,live:panel+'-live',panel,
   address:editorPath+'?sourceRef=draft-'+key};
}
export function portablePlan(raw){
 const plan=checkPlan(plain(raw));
 if(plan.tracking!==undefined)validateTracking(plan);
 if(plan.blankDraft===true){
   if(plan.sources.length||plan.layers.length||plan.nodes.length||plan.links.length||plan.filterBindings.length||
      plan.relations.length||plan.analysisRecipe||plan.mapKind||plan.spatialProject)throw Error('空白草稿不能包含数据绑定。');
   return plan;
 }
 if('analysisRecipe' in plan)checkRecipe(plan,portablePlan);
 if(plan.spatialProject||plan.mapKind||!plan.sources.length||!plan.layers.length||
    !plan.analysisRecipe&&plan.sources.some(s=>s.kind!=='ontology'||!s.key||!s.display?.labels||s.workflow||s.validPoints))
   throw Error('编辑器需要直接绑定本体的地图，请使用原始预览检查其他来源。');
 checkLinks(plan);
 validateConnections(plan);
 return plan;
}
export function bindings(plan){
 return Object.fromEntries((plan.analysisRecipe?.base??plan).sources.map(s=>[s.id,{source:{type:{kind:'PlatformObjectType',id:'platform:ObjectType'}},
   read:'instances',params:{className:{literal:s.type}}}]));
}
export function projection(plan,baseRevision){
 return {name:plan.title,description:'Chora 地图',visibility:'private',componentId:viewerId,
   inputs:{},outputs:{},operations:{},data:bindings(plan),
   config:{definition:JSON.stringify(plan),baseRevision:String(baseRevision)}};
}
export const panelContent={
 html:'<div id="app"><projection slot="map"></projection></div>',
 module:'import { mountPanel } from "@ontomato/sdk/panel"; await mountPanel({});'
};
export function panel(name,projectionId,state={},ports={}){
 return {name,description:'Chora 地图',visibility:'private',content:panelContent,
   manifest:{state,members:{map:{target:{projectionId},...ports}}}};
}
export function application(name,ids){
 const names={'zh-CN':name,en:name};
 // The gallery opens the application root. Deep links still target the map use.
 return {entry:{path:'/applications/'+ids.app,renderer:'panels'},initialOpenEntryIds:[],
   panelUses:[{id:'map',pageKey:ids.panel,path:ids.path,panelId:ids.panel,names,inputs:{}}],
   declaration:{names,descriptions:{},icon:'layers',groups:[]}};
}
export function locationFor(app,panel){
 if(!/^app-[a-z0-9-]{1,60}$/.test(app))throw Error('平台分配的应用标识无效。');
 return {app,panel,path:'/applications/'+app+'/map'};
}
export function creationIntent(name){
 return {applicationId:'app-builder',useId:'app-builder',operationId:'createForm.createDraft',
   call:{target:{kind:'draft'},input:{values:{name,icon:'layers'}}}};
}
export async function createProject(api,name){
 const path='/api/panel-operations/intents',body=creationIntent(name);
 const ready=await api(path,{method:'POST',body});
 if(!/^[a-f0-9-]{36}$/.test(ready.intentId)||ready.operationId!==body.operationId||
     ready.confirmation?.kind!=='none'||ready.hasSecretInput||ready.questionId)
   throw Error('平台未确认创建操作或要求额外核对，请打开本体管理器检查应用。');
 const reply=await api(path+'/'+ready.intentId+'/dispatch',{method:'POST',body:{}});
 if(reply.kind!=='dispatched'||reply.intentId!==ready.intentId||reply.outcome?.kind!=='success'||!reply.outcome.data?.id){
   const code=reply.outcome?.code;
   throw Error('新建应用尚未确认，请核对目录。'+(/^[A-Z0-9_]{1,65}$/.test(code)?code:''));
 }
 return reply.outcome.data.id;
}
export function applicationFiles(ids,record,projection){
 const {content,...descriptor}=record;
 const dir='panels/'+ids.panel+'/';
 const entries=[['application.json',application(ids.panel===editorPanel?editorName:record.name,ids)],[dir+'panel.json',descriptor],
   [dir+'panel.html',content.html],[dir+'panel.mjs',content.module]];
 if(projection)entries.push(['projections/'+record.manifest.members.map.target.projectionId+'.json',projection]);
 return entries.map(([path,value])=>({path,content:typeof value==='string'?value:JSON.stringify(value),encoding:'utf8'}));
}
export async function registerApplication(api,ids,record,projection){
 const files=applicationFiles(ids,record,projection);
 const route='/api/app-builder/projects/'+ids.app+'/publish-source';
 const release=await api(route,{method:'POST',body:{files}});
 if(release.appId!==ids.app||!release.commit||!release.releaseId)throw Error('未获得应用构建的发布回执，请核对应用目录。');
 return {commit:release.commit,releaseId:release.releaseId};
}
export function verifyEntry(data,ids){
 const items=data?.panelUses;
 if(data?.id!==ids.app||items?.length!==1||items[0].id!=='map'||items[0].panelId!==ids.panel||items[0].path!==ids.path)
   throw Error('应用入口或面板不匹配，请核对登记信息。');
}
// Browser workspaces identify their own application. The Skill may pin an
// installation for one owner, never taking an app id from a question or map.
export async function editorLocation(api,optional=false,workspaceApp,{preview=false}={}){
 if(typeof CHORA_MARKET_DOMAIN!=='undefined'){
   const {entry}=await marketBinding(api,CHORA_MARKET_DOMAIN,process.env.ONTOMATO_SESSION_ID);
   if(workspaceApp&&workspaceApp!==entry.app)throw Error('地图工作区与当前会话不一致。');
   return entry;
 }
 if(!workspaceApp&&typeof CHORA_PRIVATE_MAP!=='undefined'){
   const owner=await identity(api);
   if(owner.domainId===CHORA_PRIVATE_MAP.domainId&&owner.id===CHORA_PRIVATE_MAP.ownerId)
     workspaceApp=CHORA_PRIVATE_MAP.appId;
   else if(preview){
     // A member may preview only in the exact deployment visible to that identity.
     if(owner.domainId!==CHORA_PRIVATE_MAP.domainId)return null;
     const {data}=await api(applications+'?purpose=navigation');
     if(data.filter(entry=>entry.id===CHORA_PRIVATE_MAP.appId).length!==1)return null;
     workspaceApp=CHORA_PRIVATE_MAP.appId;
   }
 }
 if(workspaceApp){
   if(!/^app-[a-z0-9-]{1,60}$/.test(workspaceApp))throw Error('地图应用标识无效。');
   const {data:app}=await api(entryRoot+'catalogue/'+workspaceApp);
   return workspaceEntry(app,workspaceApp);
 }
 const {data}=await api(applications+'?purpose=navigation');
 // A deployment pinned to another owner must not discover that workspace by name.
 const workspaces=typeof CHORA_PRIVATE_MAP==='undefined'?data.filter(a=>a.names?.['zh-CN']==='地理 Chora'):[];
 if(workspaces.length>1)throw Error('无法唯一定位地理 Chora 工作区。');
 if(workspaces.length){
   const [entry]=workspaces;
   if(!entry.id)throw Error('地图应用标识无效。');
   const target=await editorLocation(api,false,entry.id);
   return {...target,allowStandalone:target.allowStandalone&&entry.allowStandalone!==false};
 }
 return legacyLocation(api,optional,data.filter(a=>a.names?.['zh-CN']!=='历史地图链接（兼容）'));
}
export async function legacyLocation(api,optional=false,entries){
 const data=entries??(await api(applications+'?purpose=navigation')).data;
 const matches=data.filter(a=>a.names?.['zh-CN']==='历史地图链接（兼容）'||Object.values(a.names??{}).some(n=>n===editorName||n===legacyEditorName));
 if(!matches.length&&optional)return null;
 if(matches.length!==1)throw Error('无法唯一定位编辑器，请核对可访问的应用入口。');
 const ids=locationFor(matches[0].id,editorPanel);
 const {data:app}=await api(entryRoot+'catalogue/'+ids.app);
 verifyEntry(app,ids);
 return {...ids,allowStandalone:app.allowStandalone!==false&&matches[0].allowStandalone!==false};
}
export async function canBuild(api){
 const navigation=await api(applications+'?purpose=navigation');
 return navigation.data?.some(a=>a.id==='app-builder')===true;
}
export {identity};
