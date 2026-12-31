import {sourceExtension} from '../../portable/source-extension.mjs';
import {resumeSources} from './source-turn.mjs';
import {saveNew} from '../../portable/new-map.mjs';
import {identity,resourceKey,canBuild,portablePlan} from '../../portable/protocol.mjs';
import {libraryRows} from '../../portable/library.mjs';
import {openEditor} from '../../portable/storage.mjs';
import {readCombined} from '../../geo-agent/combined-map.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {directory} from '../../geo-agent/personal-map.mjs';
import {selections} from '../../geo-agent/design.mjs';
import {inspectSources} from '../../geo-agent/map-choice.mjs';

export function startDirectory(files){
 const first=files.listFiles({prefix:directory,limit:100}).then(page=>({page}),error=>({error}));
 return async(storage,key,owner)=>{
   const {page,error}=await first;
   if(error)throw error;
   return personalVersion(storage,key,owner,storage===files?page:undefined);
 };
}
export async function personalVersion(files,key,owner,first){
 const path=directory+key+'.json';
 let cursor;
 const seen=new Set();
 do{
   const page=first??await files.listFiles({prefix:directory,limit:100,...cursor&&{cursor}});
   first=undefined;
   if(page.entries.some(e=>e.path===path))break;
   cursor=page.nextCursor;
   if(!cursor)return null;
   if(seen.has(cursor))throw Error('目录分页异常');
   seen.add(cursor);
 }while(cursor);
 const {metadata,data}=await files.readFile(path);
 const entry=JSON.parse(await data.text());
 if(!metadata.revision||entry.key!==key||entry.version!==2||!sameConfig(entry.sessionCopy?.owner,owner))
   throw Error('无法核对私有草稿');
 return {entry,revision:metadata.revision};
}

// A click can have two consumers (the static frame and the live editor).
// Share the validated file only for the expected owner and resource.
export function openingVersion(files,cover){
 let version;
 return (storage,key,owner)=>{
   if(files!==storage||key!==cover.draftKey||!sameConfig(owner,cover.owner))
     return personalVersion(storage,key,owner);
   return version??=personalVersion(files,key,owner);
 };
}

export async function draftContext(api,files,ref,owner,readVersion=personalVersion){
 const key=await resourceKey(ref,owner);
 const [prior,build,entries]=await Promise.all([readVersion(files,key,owner),canBuild(api),inspectSources(api,[])]);
 return {key,prior,build,entries};
}

export async function openSessionMap(item,{transport,appId,files,guard},signal,context){
 const request=(path,options)=>transport(AbortSignal.any([signal,AbortSignal.timeout(30000)]))(path,options);
 const api=context?.foreground??request;
 const {key,prior,build,entries}=context??await draftContext(api,files,item.ref,item.owner);
 const local=revision=>{
   const draft=guard.local;
   if(!draft||draft.ref!==item.ref||!sameConfig(draft.owner,item.owner))return null;
   guard.local=null;
   return {...draft,conflict:draft.revision!==revision};
 };

 // A verified staged editor has just checked the actor after the row read.
 // Keep the independent final check below for all paths.
 const opening=context?.openingAPI??api;
 if(!context?.editor&&!sameConfig(await identity(opening),item.owner))throw Error('账号已变化');
 if(prior?.entry.linked&&prior.entry.linked!=='draft-'+key)throw Error('草稿关联无效');
 if(!build&&prior?.entry.linked)throw Error('应用构建权限已变化');
 if(!build&&!prior){
   const rows=await libraryRows(api,item.owner,{path:'/applications/'+appId+'/workbench'});
   if(rows.some(row=>row.mine&&row.key===key))throw Error('草稿权限已变化');
 }
 const choraLayers=selections(item.config,entries);
 const initial={...item.plan,choraLayers};
 const session=build&&(!prior||prior.entry.linked)?
   context?.editor??await openEditor(opening,prior?.entry.linked??item.ref,initial,{workspace:true,workspaceApp:appId}):null;
 if(session&&!sameConfig(item.owner,session.actor))throw Error('草稿归属不一致');
 const restored=session?session.draft?.plan:prior?.entry.sessionCopy.plan;
 const draft=local(session?session.draft?.revision:prior?.revision);
 const savedLayers=session?restored?.choraLayers:prior?.entry.spec.layers;
 let current={...item,choraLayers};
 for(const [plan,layers] of [[restored,savedLayers],[draft?.plan,draft?.layers]]){
   if(!plan)continue;
   if(sameConfig(plan.sources,initial.sources)&&sameConfig(layers??choraLayers,choraLayers))continue;
   if(!sourceExtension(initial,{...plan,choraLayers:layers}))throw Error('草稿来源不一致');
   current=await resumeSources(api,item,plan,layers,signal);
 }
 if(!sameConfig(await identity(api),item.owner))throw Error('账号已变化');
 return {...current,key,prior,session,local:draft,restored,initialLayers:choraLayers};
}
export async function commitSession(item,plan,release,guard){
 const {session,choraLayers}=item;
 const validate=async config=>{
   const result=await readCombined(session.api,config);
   if(!sameConfig(result.data,item.data))throw Error('业务数据已变化，请重新核对。');
   return result;
 };
 if(release)return session.publish(session.draft.plan,validate,'geo',guard);
 return (item.expanded?session.saveExtension:session.save)({...plan,choraLayers},validate,guard);
}

// Conversion is requested explicitly from the owner’s directory. Keep the
// original private payload as a fallback until the same map is deleted.
export async function enableRelease(api,files,appId,draft){
 const owner=await identity(api);
 const key=draft.tileKey;
 const before=await personalVersion(files,key,owner);
 if(!before||before.entry.task||before.entry.linked||before.revision!==draft.fileRevision)
   throw Error('草稿已变化或含有定时任务，无法转换。');
 const plan=portablePlan({...before.entry.sessionCopy.plan,choraLayers:before.entry.spec.layers});
 const ref='draft-'+key;
 const registered=(await libraryRows(api,owner,{path:'/applications/'+appId+'/workbench'})).some(r=>r.mine&&r.ref===ref);
 if(!registered)await saveNew(api,plan,appId,key,owner,readCombined);
 const current=await openEditor(api,ref,undefined,{workspace:true,workspaceApp:appId});
 if(!current.editable||!sameConfig(owner,current.actor)||current.draft.revision!==1||
   !sameConfig({...current.original,title:plan.title},plan))throw Error('同编号的地图已变化，已保留原文件，请核对。');
 await readCombined(api,current.original);
 if(!sameConfig(await identity(api),owner))throw Error('账号已变化');
 const entry={...before.entry,linked:ref};
 const receipt=await files.writeFile(directory+key+'.json',JSON.stringify(entry),{ifMatch:before.revision});
 const after=await personalVersion(files,key,owner);
 if(!receipt.revision||receipt.revision!==after?.revision||!sameConfig(entry,after.entry))
   throw Error('未确认原草稿关联，请刷新目录核对。');
}
