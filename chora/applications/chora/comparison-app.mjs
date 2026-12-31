import {configureDisplay,updateDisplay} from './comparison-display.mjs';
import {comparisonName} from './comparison-name.mjs';
import {applicationFiles,createProject,identity,panel,verifyEntry,viewerId} from '../../portable/protocol.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
const componentId='domain-package:chora-workspace:ChoraMapEditor';

const live=/^live-([a-f0-9]{32})$/;
const appPattern=/^app-[a-z0-9-]{1,60}$/;
function newDisplay(choose){
 const defaults={share:false,assistant:false};
 return choose?choose(defaults,false):defaults;
}
function createLayout(name,ids,ref,options){
   const text={kind:'scalar',type:'string'};
   const view=panel(name,ids.panel+'-map',{sourceRef:{type:text,default:ref}},{inputs:{sourceRef:{state:'sourceRef'}}});
   const projection={name,description:name,visibility:'private',componentId,config:{},inputs:{sourceRef:text},outputs:{},data:{},operations:{}};
   const layout=applicationFiles(ids,view,projection);
   return configureDisplay(layout,ids,options);
}

export async function publishComparisonApp(api,files,ref,choose){
 const key=live.exec(ref)?.[1];
 if(!key||!files)throw Error('请先发布对比地图。');
 const actor=await identity(api);
 const {projection:source}=await api('/api/product-projections/chora-map-'+key+'-live');
 const plan=JSON.parse(source.config.definition);
 if(source.componentId!==viewerId||source.visibility!=='private'||String(source.ownerId)!==actor.id||
   String(source.domainId)!==actor.domainId||!plan.schemeComparison)throw Error('对比地图及权限核验失败。');
 const path='chora-comparison-app-v1/'+key+'.json';
 const read=async()=>{
   try{return JSON.parse(await (await files.readFile(path)).data.text())}
   catch(e){if(e.status===404)return null;throw e}
 };
 const execute=async()=>{
   let receipt=await read();
   const subjects=plan.maps.map(m=>plan.sources.find(s=>s.id===m.source));
   const name=comparisonName(subjects,source.name);
   let options;
   if(!receipt){
     options=await newDisplay(choose);
     if(!options)return null;
     if(!sameConfig(await identity(api),actor)||await read())throw Error('账号或应用已变化，请重新打开。');
     const app=await createProject(api,name);
     receipt={app,key,domain:actor.domainId,owner:actor.id};
     await files.writeFile(path,JSON.stringify(receipt),{ifNoneMatch:'*'});
   }
   if(!appPattern.test(receipt.app)||receipt.key!==key||receipt.domain!==actor.domainId||receipt.owner!==actor.id)
     throw Error('已保存的应用引用无法核对。');
   const app=receipt.app,panelId='comparison-'+key;
   const ids={app,panel:panelId,path:'/applications/'+app+'/workbench'};
   const standalone=ids.path+'?standalone=1';
   const entry='/api/data-query/platform/applications/catalogue/'+app;
   const existing=await api(entry).then(r=>r.data,e=>{if(e.http===404||e.status===404)return null;throw e});
   let layout;
   if(existing?.panelUses?.length){
     verifyEntry(existing,ids);
     if(!choose)return standalone;
     const update=await updateDisplay(api,ids,ref,choose);
     if(!update)return null;
     if(update.unchanged)return standalone;
     layout=update.layout;
   }else{
     if(!options)options=await newDisplay(choose);
     if(!options)return null;
     layout=createLayout(name,ids,ref,options);
   }
   if(!sameConfig(await identity(api),actor))throw Error('当前身份已变化。');
   const release=await api('/api/app-builder/projects/'+app+'/publish-source',{method:'POST',body:{files:layout}});
   if(release.appId!==app||!release.releaseId)throw Error('应用发布未确认，请重开草稿后核对。');
   verifyEntry((await api(entry)).data,ids);
   return standalone;
 };
 return globalThis.navigator?.locks?navigator.locks.request('chora-comparison-app:'+key,execute):execute();
}
