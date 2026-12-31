import {sourceExtension} from './source-extension.mjs';
import {libraryRows} from './library.mjs';
import {previewOrder} from '../src/multi/layer-order.mjs';
import {newMapTitle} from './map-title.mjs';
import {autoDashboard} from './auto-dashboard.mjs';
import {coverageProfile,coverageStats,updatedCoverage} from './coverage.mjs';
import {linkedEntry,updateLinkedDashboard} from './linked-dashboard.mjs';
import {validVersion} from '../geo-agent/request-coverage.mjs';
import {publishNative} from './native-dashboard.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {readAttachment} from './attachment.mjs';
import {resources,parseReference,resourceKey,identity,projection,bindings,portablePlan,
 viewerId,entryRoot,canBuild,editorLocation} from './protocol.mjs';

export async function optional(api,path){
 try{return await api(path)}catch(e){if(e.status===404)return null;throw e}
}
const endpoint=id=>'/api/product-projections/'+id;
const revision=record=>record?.revision??0;
const conflict='版本已变化或内容不一致，请保留当前修改并重新核对草稿与正式应用。';

async function artifact(api,ref){
 const {text}=await readAttachment(api,ref);
 return portablePlan(JSON.parse(text));
}
function owned(record,id,owner){
 if(record?.id!==id||String(record.domainId)!==owner.domainId||String(record.ownerId)!==owner.id||
    record.editable!==true||!Number.isSafeInteger(record.revision)||record.revision<1||
    record.visibility!=='private')throw Error('当前账号不能维护此资源，请核对归属和编辑权限。');
}
export function unpack(record,id,owner){
 owned(record,id,owner);
 if(record.componentId!==viewerId||!/^\d+$/.test(record.config?.baseRevision))throw Error('地图组件或版本不匹配。');
 const plan=portablePlan(JSON.parse(record.config.definition));
 if(!sameConfig(record.data,bindings(plan)))throw Error('数据端口和来源不一致。');
 const parts=record.description?.split(' ');
 let link;
 if(parts?.[0]==='ChoraCoverage-v1'){
   const [,session,run,id]=parts;
   if(![session,run].every(validVersion)||parts.length>4||id&&!validVersion(id))throw Error('看板来源记录无效。');
   link={session,run,...id?{id}:{}};
 }
 return {revision:record.revision,plan,base:Number(record.config.baseRevision),...link?{link}:{}};
}
const sameSource=(a,b)=>sameConfig(a.choraLayers??null,b.choraLayers??null)&&sameConfig(a.analysisRecipe??null,b.analysisRecipe??null)&&sameConfig(a.sources,b.sources)&&sameConfig(a.relations,b.relations);
async function inspect(api,id,owner){
 const result=await optional(api,endpoint(id));
 return result===null?null:unpack(result.projection,id,owner);
}
async function put(api,id,owner,plan,base,rev,link){
 const body={...projection(plan,base),revision:rev};
 if(link){
   const ids=[link.session,link.run,...link.id?[link.id]:[]];
   if(!ids.every(validVersion))throw Error('缺少关联看板的会话来源。');
   body.description='ChoraCoverage-v1 '+ids.join(' ');
 }
 const {projection:saved}=await api(endpoint(id),{method:'PUT',body});
 const read=await inspect(api,id,owner);
 if(!read||read.revision!==saved.revision||read.base!==base||!sameConfig(read.link??null,link??null)||!sameConfig(read.plan,plan))throw Error(conflict);
 return read;
}
export async function entryAvailable(api,path,app){
 try{
   const {data}=await api(entryRoot+'resolve-entry?path='+encodeURIComponent(path));
   return data?.applicationId===app;
 }catch(e){if([403,404].includes(e.status))return false;throw e}
}

// A private draft and its published copy have separate revisions. Only the
// saved draft can be released. A retry after partial registration reuses IDs.
export async function openEditor(api,ref,initial,{workspace=false,workspaceApp,onRelease}={}){
 const [owner,editor,buildAccess]=workspaceApp?
   await Promise.all([identity(api),editorLocation(api,false,workspaceApp),canBuild(api)]):
   [await identity(api),await editorLocation(api,false,workspaceApp),undefined];
 const key=await resourceKey(ref,owner);
 const ids=resources(key,editor.path);
 ids.home=editor.path;
 ids.board='chora-board-'+key;
 ids.dashboard=editor.path+'?sourceRef=board-'+key;
 ids.appsRef='apps-'+key;
 ids.apps=editor.path+'?sourceRef='+ids.appsRef;
 ids.view=editor.path+'?sourceRef=live-'+key;
 // Only optional lookups use the current actor's complete directory. Required
 // drafts and conditional write receipts still require the actual projection.
 async function versions(checking=false){
   const rows=workspaceApp?await libraryRows(api,owner,editor):null;
   const present=ref=>!rows||rows.some(r=>r.ref===ref);
   const required=!!parseReference(ref).key;
   const draft=required||present('draft-'+key)?await inspect(api,ids.draft,owner):null;
   if(!draft&&!checking)return [null,null,null];
   const [live,board]=await Promise.all([
     present('live-'+key)?inspect(api,ids.live,owner):null,
     present('board-'+key)?inspect(api,ids.board,owner):null
   ]);
   return [draft,live,board];
 }
 let [draft,live,board]=await versions();
 if(parseReference(ref).key&&!draft)throw Error('草稿不存在或当前账号无权读取。');
 const raw=draft?.plan??(initial?portablePlan(initial):await artifact(api,ref));
 const original=workspaceApp&&!draft&&!initial?previewOrder(raw):raw;

 const editable=buildAccess??await canBuild(api);
 async function publishedEntry(destination='geo'){
   const currentCopy=destination==='dashboard'?board:live;
   if(!currentCopy||!editable)return null;
   const current=await editorLocation(api,false,workspaceApp);
   if(current.app!==editor.app)throw Error(conflict);
   const target=destination==='dashboard'?{path:ids.dashboard,list:ids.apps}:{path:ids.view};
   return {...target,revision:currentCopy.revision,accessible:await entryAvailable(api,editor.path,editor.app)};
 }
 async function finishRelease(destination,data){
   const target=await publishedEntry(destination);
   const dashboard=destination==='dashboard';
   const saved=dashboard?board:live;
   if(onRelease&&target?.accessible&&data)await onRelease((dashboard?'board-':'live-')+key,saved,data);
   return target;
 }
 async function check(){
   const [actor,allowed]=await Promise.all([identity(api),canBuild(api)]);
   if(!editable||!sameConfig(owner,actor)||!allowed)throw Error('当前账号缺少应用构建权限或身份已切换。');
   const [latest,current,other]=await versions(true);
   if(!sameConfig(latest,draft)||!sameConfig(current,live)||!sameConfig(other,board))throw Error(conflict);
 }
 async function save(raw,validate,guard,nativeRun,progress,extend=false){
   const plan=portablePlan(raw);
   const previous=draft?.plan??original;
   if(!sameSource(previous,plan)&&!(extend&&workspaceApp&&workspace&&!live&&!board&&sourceExtension(previous,plan)))throw Error('数据来源或关系有变化，请重新生成地图。');
   await validate(plan);
   const prior=draft;
   const persist=async()=>{
     if(!prior)plan.title=await newMapTitle(api,owner,editor,plan.title,!!nativeRun);
     await check();
     if(prior!==draft)throw Error(conflict);
     guard?.();
     if(draft&&sameConfig(plan,draft.plan))return draft;
     let link=draft?.link??(coverageProfile(plan)&&nativeRun?{session:nativeRun.session,run:nativeRun.run}:undefined);
     if(prior?.link&&!link.id&&prior.plan.title!==plan.title){
       const {id}=await linkedEntry(api,prior);
       link={...link,id};
       await check();
       guard?.();
     }
     progress?.(prior?'正在保存原地图的修改…':plan.title===raw.title?'正在保存新地图…':'已区分同名成果，正在保存「'+plan.title+'」…');
     draft=await put(api,ids.draft,owner,plan,revision(live),revision(draft),link);
     return draft;
   };
   const locks=globalThis.navigator?.locks;
   return !prior&&locks?locks.request('chora-new-map:'+JSON.stringify(owner),persist):persist();
 }
 async function publish(raw,validate,destination='geo',guard){
   if(raw.blankDraft)throw Error('空白地图请先添加业务数据和图层。');
   if(!['geo','dashboard'].includes(destination))throw Error('发布位置无效。');
   if(!draft||!sameConfig(draft.plan,portablePlan(raw)))throw Error('请先保存当前修改，再发布。');
   const {plan,base}=draft;
   const validated=await validate(plan);
   await check();
   if(destination==='dashboard'){
     if(board&&(!sameSource(plan,board.plan)||board.base>draft.revision))throw Error(conflict);
     if((await editorLocation(api,false,workspaceApp)).app!==editor.app)throw Error(conflict);
     guard?.();
     if(!board||board.base!==draft.revision||!sameConfig(board.plan,plan))
       board=await put(api,ids.board,owner,plan,draft.revision,revision(board));
     await check();
     return finishRelease(destination,validated?.data);
   }
   if(live&&!sameSource(plan,live.plan))throw Error(conflict);
   const done=live&&live.base===draft.revision&&sameConfig(live.plan,plan);
   if(!done){
     // After an explicit unpublish the draft may still refer to the old revision.
     // Creation requires a fresh absence check and a create-only write.
     if(base!==revision(live)&&!(workspace&&!live))throw Error(conflict);
     if((await editorLocation(api,false,workspaceApp)).app!==editor.app)throw Error(conflict);
     guard?.();
     live=await put(api,ids.live,owner,plan,draft.revision,revision(live));
   }
   await check();
   return finishRelease(destination,validated?.data);
 }
 async function native(raw,validate,source,guard,task,bind,priorId){
   if(original.analysisRecipe)throw Error('分析结果请保存为应用，不支持发布到原生统计仪表盘。');
   if(!draft||!sameConfig(draft.plan,portablePlan(raw)))throw Error('请先保存当前修改，再发布。');
   const saved=draft;
   const verify=async()=>{
     await check();
     if(saved!==draft||!sameConfig(saved.plan,portablePlan(raw)))throw Error(conflict);
     guard?.();
   };
   if(source?.auto){
     await verify();
     const result=await autoDashboard(api,saved,source,validate,verify,task);
     await verify();
     return result;
   }
   task?.progress?.('正在核对地图范围与统计数据…',false);
   const loaded=await validate(saved.plan);
   const profile=coverageProfile(saved.plan);
   const expected=profile?coverageStats(profile,loaded.data):undefined;
   await verify();
   const result=await publishNative(api,saved.plan,source,verify,expected,bind,priorId,task?.progress);
   await verify();
   return result;
 }
 async function sync(raw,validate,source,meters,guard,resume,bind,progress){
   if(!draft?.link||!live||live.base!==draft.revision||draft.link.session!==source.session||
      !sameConfig(draft.plan,live.plan)||!sameConfig(draft.plan,portablePlan(raw)))throw Error('需要同一会话已关联的看板、正式地图和未改动的草稿。');
   progress?.('正在按 '+meters+' 米重新计算服务范围…');
   const next=portablePlan(updatedCoverage(draft.plan,meters));
   const start=performance.now();
   const {data}=await validate(next);
   const calc=performance.now();
   const before=coverageStats(coverageProfile(draft.plan),data),after=coverageStats(coverageProfile(next),data);
   const publishing=performance.now();
   const saved=draft;
   const verify=async()=>{
     await check();
     if(saved!==draft||!sameConfig(draft.plan,portablePlan(raw)))throw Error(conflict);
     guard();
   };
   await verify();
   progress?.('正在核对原地图和仪表盘…');
   const dashboard=await updateLinkedDashboard(api,next,draft.link,source,before,after,verify,resume,bind,progress);
   try{
     await verify();
     progress?.('仪表盘已更新，正在保存地图…');
     const saving=performance.now();
     draft=await put(api,ids.draft,owner,next,live.revision,draft.revision,{...source,id:dashboard.id});
     progress?.('正在更新正式地图并核对原入口…');
     const release=performance.now();
     const map=await publish(next,async plan=>{
       const current=await validate(plan);
       if(!sameConfig(data,current.data))throw Error(conflict);
       return current;
     },'geo',guard);
     if(!map.accessible)throw Error(conflict);
     const timingMs={read:Math.round(calc-start),spatial:Math.round(publishing-calc),save:Math.round(release-saving),
       publish:Math.round(saving-publishing+performance.now()-release)};
     return {map,dashboard,draft,data,timingMs};
   }catch(error){throw Error('看板已更新，地图写入未确认。请核对两个原入口，不要重发。',{cause:error})}
 }
 return {actor:owner,selectionKey:["chora-selection-v1",owner.domainId,owner.id,key].join(":"),ids,original,editable,save,saveExtension:(raw,validate,guard)=>save(raw,validate,guard,undefined,undefined,true),publish,native,sync,publishedEntry,api,sourceRef:ref,sourceSession:parseReference(ref).session,get draft(){return draft},get live(){return live},get board(){return board}};
}

// Only called from the private workspace's confirmation dialog.
export async function manageMap(api,row,action,title,validate,newKey,workspaceApp,onRelease){
 if(!row.mine||!row.editable||row.board||!/^([a-f0-9]{32})$/.test(row.key))throw Error('无权维护此记录。');
 const session=await openEditor(api,'draft-'+row.key,undefined,{workspace:true,workspaceApp,onRelease});
 const {ids,draft,live,board,actor}=session;
 const removing=action==='取消发布';
 if(!session.editable||row.ref!==(removing?'live-':'draft-')+row.key||
   (removing?live:draft)?.revision!==row.revision||row.liveRevision!==(live?.revision))throw Error(conflict);
 if(action==='重命名'){
   if(!title)throw Error('请填写地图名称。');
   return session.save({...draft.plan,title},validate);
 }
 if(action==='发布'||action==='重新发布'){
   if(!!live!==(action==='重新发布'))throw Error(conflict);
   return session.publish(draft.plan,validate);
 }
 if(action==='复制'){
   const newIds=resources(newKey,ids.home);
   const name=await newMapTitle(api,actor,{path:ids.home},draft.plan.title,false);
   const copy=portablePlan({...draft.plan,title:name});
   await validate(copy);
   if(!sameConfig(actor,await identity(api))||!await canBuild(api)||
     !sameConfig(draft,await inspect(api,ids.draft,actor)))throw Error(conflict);
   return put(api,newIds.draft,actor,copy,0,0);
 }
 if(!removing&&(action!=='删除草稿'||live||board||draft.link))throw Error('有关联成果的草稿不能直接删除。');
 const target=removing?ids.live:ids.draft;
 const result=await api(endpoint(target)+'?revision='+row.revision,{method:'DELETE'});
 if(result?.success!==true||(workspaceApp?(await libraryRows(api,actor,{path:ids.home})).some(r=>r.ref===row.ref):await optional(api,endpoint(target))))throw Error('未确认移除结果。');
 if(removing&&!sameConfig(draft,await inspect(api,ids.draft,actor)))throw Error('发布已取消，草稿版本发生变化。');
}
