import {sessionTiles} from './session-tiles.mjs';
import {defineComponent,h,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue';
import {renderSavedDesign} from './explore-design.mjs';
import {personalVersion} from './session-draft.mjs';
import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {checkedCopy} from './session-save.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {directory,materialize,validateSpec} from '../../geo-agent/personal-map.mjs';
import {editorRequested} from '../../geo-agent/map-components.mjs';
import {combinedData} from '../../geo-agent/combined-map.mjs';
import {retireTask,syncSnapshots} from './task-snapshots.mjs';
import {identity} from '../../portable/protocol.mjs';
import {businessTiles} from './business-tiles.mjs';
import {removeTiles} from './business-store.mjs';

async function read(files,path){
 const {metadata,data}=await files.readFile(path);
 const entry=JSON.parse(await data.text());
 if(![1,2].includes(entry.version)||!/^[a-f0-9]{32}$/.test(entry.key)||directory+entry.key+'.json'!==path||
   !metadata.revision||typeof entry.title!=='string'||!entry.title||!Number.isFinite(Date.parse(entry.updatedAt)))throw Error('个人地图文件无效');
 if(entry.version===2){
   if(!entry.spec?.layers?.length)throw Error('缺少来源');
   return {...entry,tileKey:entry.key,key:'按各图层主键',type:entry.spec.layers.map(l=>l.cue).join('、'),fileRevision:metadata.revision};
 }
 validateSpec(entry.spec);
 return {...entry,tileKey:entry.key,key:entry.spec.key,type:entry.spec.type,fileRevision:metadata.revision};
}
export async function personalLibrary(files,points){
 const rows=[],linked=[],seen=new Set();
 if(!files)return points;
 let cursor;
 do{
   const page=await files.listFiles({prefix:directory,limit:100,...cursor&&{cursor}});
   for(const entry of page.entries){
     if(entry.type==='file'&&/^chora-personal-maps-v1\/[a-f0-9]{32}\.json$/.test(entry.path)){
       const m=await read(files,entry.path);
       if(m.sessionCopy&&m.linked==='draft-'+m.tileKey)linked.push(m);
       else rows.push(m);
     }
   }
   cursor=page.nextCursor;
   if(cursor&&seen.has(cursor))throw Error('个人地图分页异常');
   seen.add(cursor);
 }while(cursor);
 return {linked,rows:[...rows,...points.rows],revision:JSON.stringify([points.revision,[...rows,...linked].map(r=>r.fileRevision)])};
}
export async function deletePersonal(files,draft,api,agent){
 const path=directory+draft.tileKey+'.json';
 if((await read(files,path)).fileRevision!==draft.fileRevision)throw Error('草稿已变化，请刷新');
 await retireTask(api,draft,agent);
 if((await read(files,path)).fileRevision!==draft.fileRevision)throw Error('草稿发生变化，已停止删除');
 await removeTiles(files,'chora-edit-'+draft.tileKey);
 await files.remove(path,{ifMatch:draft.fileRevision});
}
export function personalDialog({files,appId,api,style,preview,agent},draft,close){
 return defineComponent({name:'ChoraPersonalMap',setup(){
   const dialog=ref(),item=shallowRef(),error=ref(''),busy=ref(false),tiles=shallowRef(),sync=ref('');
   let controller,timer,verify,checking=false;
   const guard={};
   let latest=draft.fileRevision;
   const services={guard,files,appId,transport:()=>api,close,reload:load,
     requestClose(){if(!guard.keep?.())close()},
     saved(prior){latest=prior.revision;void load()}
   };
   const revisionInterval=15000; // Same foreground interval as map-library.
   function clear(){
     controller?.abort();verify=null;tiles.value?.invalidate();tiles.value=null;item.value=null;
   }
   async function validate(){
     if(!verify||checking||busy.value||document.hidden)return;
     const current=verify;
     checking=true;
     try{await current()}
     catch{
       if(current===verify){clear();sync.value='';error.value='权限、草稿版本或来源已变化，已隐藏地图。请刷新数据重新核对。'}
     }finally{checking=false}
   }
   function visibility(){
     if(document.hidden&&item.value){clear();error.value='已隐藏地图，返回后重新核对权限。'}
     else if(!document.hidden&&!item.value&&!busy.value)void load();
   }
   async function load(){
     if(busy.value)return;
     clear();sync.value='';
     controller=new AbortController();
     const {signal}=controller;
     tiles.value=null;busy.value=true;error.value='';item.value=null;
     try{
       const actor=await identity(api);
       const current=async()=>{
         const m=await read(files,directory+draft.tileKey+'.json');
         if(m.fileRevision!==latest||JSON.stringify(actor)!==JSON.stringify(await identity(api)))throw Error('身份已变化');
         if(m.version!==2)return materialize(api,m.spec,m.title);
         if(m.sessionCopy&&!sameConfig(actor,m.sessionCopy.owner))throw Error('身份已变化');
         const result=await combinedData(api,m.spec,m.title,signal,m.sessionCopy?.question);
         if(m.sessionCopy)result.plan=checkedCopy(m.sessionCopy.plan,result.plan,m.title);
         return result;
       };
       const {plan,data}=await current();
       try{sync.value=await syncSnapshots({api,files,actor,agent,appId,draft,plan,data,current,signal})}
       catch{sync.value='后台快照未确认，按当前可读来源加载'}
       signal.throwIfAborted();
       if(document.hidden)throw Error('页面已隐藏');
       const baseline=JSON.stringify([plan,data]);
       verify=async()=>{
         if(item.value?.facts?.live){
           const source=item.value;
           await current();
           const next=await design(api,source.config,source.question,signal);
           signal.throwIfAborted();
           verifyDesign(source.facts,next.facts,3);
           if(source.facts.live.stamp!==next.facts.live.stamp){
             guard.refreshLive?.(next);
             Object.assign(source,{facts:next.facts,data:next.data});
           }
           return;
         }
         const result=await current();
         if(JSON.stringify([result.plan,result.data])!==baseline)throw Error('来源变化');
       };
       const tileStore=draft.sessionCopy?await sessionTiles(plan,data,draft.spec.layers,signal):state=>tiles.value=businessTiles({files,signal,draft:'chora-edit-'+draft.tileKey,scope:[actor.domainId,actor.id,appId],
         async verify(layer,rows){
           if(JSON.stringify((await current()).data[layer.source])!==JSON.stringify(rows))throw Error('来源已变化，请刷新');
         }},state);
       signal.throwIfAborted();
       if(draft.sessionCopy){
         const strip=({cue,...choice})=>choice;
         const config=draft.spec.layers.map(layer=>({...strip(layer),...layer.join&&{join:strip(layer.join)}}));
         const prior=await personalVersion(files,draft.tileKey,actor);
         if(prior?.revision!==latest)throw Error('版本已变化');
         const question=draft.sessionCopy.question;
         const initial=await design(api,config,question,signal);
         if(!sameConfig(data,initial.data))throw Error('数据已变化');
         signal.throwIfAborted();
         item.value={...initial,question,owner:actor,key:draft.tileKey,restored:plan,prior,tileStore};
       }else item.value={plan,data,tileStore};
     }catch(e){if(!signal.aborted)error.value='未能读取个人地图，请核对数据权限、字段和草稿版本。'}
     finally{busy.value=false}
   }
   onMounted(()=>{
     if(!draft.sessionCopy)dialog.value.showModal();
     void load();
     timer=setInterval(validate,revisionInterval);
     document.addEventListener('visibilitychange',visibility);
     window.addEventListener('focus',validate);
   });
   onBeforeUnmount(()=>{
     clearInterval(timer);document.removeEventListener('visibilitychange',visibility);
     window.removeEventListener('focus',validate);clear();
   });
   return ()=>draft.sessionCopy&&item.value?h('section',{class:'xp-custom xp-saved chora-canvas'},[
     h('style','.chora-maps:has(>.xp-saved)>:not(.xp-saved){display:none}.chora-maps>.xp-saved{height:100%;width:100%;overflow:auto}'),
     renderSavedDesign(item.value,style,services)
   ]):h(draft.sessionCopy?'section':'dialog',{ref:dialog,class:draft.sessionCopy?'ce-root chora-canvas xp-saved':'fb-review fd-dialog start-map','aria-label':'个人地图',onCancel:close},[
     h('style',style),draft.sessionCopy?h('style',`
       .chora-maps:has(>.xp-saved)>:not(.xp-saved){display:none}
       .chora-maps>.xp-saved{display:flex;flex-flow:column;height:100%;width:100%;min-width:0;overflow:auto}
       .xp-saved>header,.xp-saved>footer{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px}
       .xp-saved>.fb-sample{flex:1;min-height:420px;overflow:auto}
     `):null,h('header',[h('strong',draft.title),h('button',{type:'button',onClick:close},'关闭')]),
     busy.value?h('p',{role:'status'},'正在核对权限和当前业务数据…'):null,
     error.value?h('p',{role:'alert'},error.value):null,
     item.value?h('div',{class:'fb-sample'},[preview(item.value.plan,item.value.data,undefined,item.value.tileStore,editorRequested(item.value.plan))]):null,
     h('footer',[h('span',{role:'status'},[sync.value,...(tiles.value?.notes.values()??[])].filter(Boolean).join(' · ')),h('button',{type:'button',disabled:busy.value,onClick:load},'刷新数据')])]);
 }});
}
