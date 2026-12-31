import {sameConfig} from '../../src/spatial-assets.mjs';

const changed='独立应用来源或配置已变化，请重新打开核对。';
const file=(files,path)=>files.find(f=>f.path===path);
const projectionPath=ids=>'projections/'+ids.panel+'-map.json';

export function displayOptions(files,ids){
 const app=JSON.parse(file(files,'application.json').content);
 const projection=JSON.parse(file(files,projectionPath(ids)).content);
 const use=app.panelUses[0];
 if(app.allowStandalone!==true||app.panelUses.length!==1||use.panelId!==ids.panel||use.path!==ids.path||
   ![undefined,'bottom','none'].includes(use.pageComposer)||
   ![undefined,true,false].includes(projection.config.hideComparisonShare))throw Error(changed);
 return {share:!projection.config.hideComparisonShare,assistant:use.pageComposer!=='none'};
}

export function configureDisplay(files,ids,options){
 if(typeof options?.share!=='boolean'||typeof options.assistant!=='boolean')throw Error('请确认分享和智能助手设置。');
 return files.map(f=>{
   if(f.path!=='application.json'&&f.path!==projectionPath(ids))return f;
   const value=JSON.parse(f.content);
   if(f.path==='application.json'){
     value.allowStandalone=true;
     value.panelUses[0].pageComposer=options.assistant?'bottom':'none';
   }else if(options.share)delete value.config.hideComparisonShare;
   else value.config.hideComparisonShare=true;
   return {...f,content:JSON.stringify(value)};
 });
}

// Preserve the application's own source. Never replace a customized project with a generated template.
export async function comparisonSource(api,ids,ref){
 const read=async(member,dataName,params={})=>{
   const target={className:'platform:Application',primaryKey:ids.app};
   const body={source:{kind:'registered',applicationId:'app-builder',useId:'app-builder'},
     memberPath:[{member}],dataName,inputs:{target,...params}};
   return (await api('/api/product-panels/read',{method:'POST',body})).value;
 };
 const list=await read('sourceFiles','files');
 const dir='panels/'+ids.panel+'/panel.';
 const paths=['application.json',projectionPath(ids),dir+'json',dir+'html',dir+'mjs'];
 const rows=list.rows??list;
 if(list.hasMore||rows.length!==paths.length||paths.some(p=>!rows.some(r=>r.fields.path===p)))throw Error(changed);
 const files=[];
 for(const path of paths){
   const {fields}=await read('sourceFile','record',{path});
   if(fields.path!==path||!fields.isText||typeof fields.content!=='string')throw Error(changed);
   files.push({path,content:fields.content,encoding:'utf8'});
 }
 const {manifest}=JSON.parse(file(files,dir+'json').content);
 const projection=JSON.parse(file(files,projectionPath(ids)).content);
 if(manifest.state.sourceRef.default!==ref||manifest.members.map.target.projectionId!==ids.panel+'-map'||
   projection.componentId!=='domain-package:chora-workspace:ChoraMapEditor')throw Error(changed);
 return files;
}

export async function updateDisplay(api,ids,ref,choose){
 const files=await comparisonSource(api,ids,ref);
 const initial=displayOptions(files,ids);
 const options=await choose(initial,true);
 if(!options)return null;
 if(sameConfig(initial,options))return {unchanged:true};
 if(!sameConfig(files,await comparisonSource(api,ids,ref)))throw Error(changed);
 return {layout:configureDisplay(files,ids,options)};
}
