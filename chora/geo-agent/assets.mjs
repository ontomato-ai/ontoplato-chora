import {legacyDraft} from '../src/compatibility/draft-key.mjs';
import {choraComponent} from '../package/dist/chora.mjs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as same} from 'node:util';
import {checkPlan} from '../src/multi/model.mjs';
import {publishMulti} from '../workbench/publish-multi.mjs';
const digest=text=>createHash('sha256').update(text).digest('hex').slice(0,16);
const html='<div id="app"><projection slot="analysis"></projection></div>';
const moduleText='import { mountPanel } from "@ontomato/sdk/panel"; await mountPanel({});';
function ports(plan){
 return Object.fromEntries(plan.sources.filter(s=>s.kind==='ontology').map(s=>[s.id,{
   source:{type:{kind:'PlatformObjectType',id:'platform:ObjectType'}},read:'instances',params:{className:{literal:s.type}}
 }]));
}
export async function reopen(api,id){
 if(!/^saved-multimap-[a-f0-9]+$/.test(id))throw Error('草稿编号无效');
 const {projection}=await api('/api/product-projections/'+id);
 if(choraComponent(projection.componentId)!=='chora:ChoraMap')throw Error('目标并非 ChoraMap');
 const p=checkPlan(JSON.parse(projection.config.definition));
 if(!same(ports(p),projection.data))throw Error('来源绑定已变更');
 return {plan:p,revision:projection.revision};
}
async function ensureWorkspace(api,name,projectionId){
 let workspace;
 for(let offset=0;;offset+=100){
   const {items}=await api('/api/workspaces?limit=100&offset='+offset);
   workspace=items.find(w=>w.name===name);
   if(workspace||items.length<100)break;
 }
 const fresh=!workspace;
 workspace??=await api('/api/workspaces',{method:'POST',body:{name}});
 const root='/api/workspaces/'+workspace.id;
 const manifest={state:{},members:{analysis:{target:{projectionId},inputs:{}}}};
 const files=[['panel.html',html],['panel.mjs',moduleText],['panel.json',JSON.stringify({manifest})]]
   .map(([path,content])=>({path,content,encoding:'utf8'}));
 let commit=workspace.headCommit;
 const tree=await api(root+'/tree?commit='+encodeURIComponent(commit));
 if(!tree.files.length&&fresh){
   ({commit}=await api(root+'/import',{method:'POST',body:{files,message:'保存空间分析地图'}}));
 }
 for(const file of files){
   const content=await api(root+'/files/content?'+new URLSearchParams({path:file.path,commit}),{text:true});
   if(content!==file.content)throw Error('已有工作区内容不匹配，保留原版本');
 }
 return '/#/app-builder/'+workspace.id+'/panel-preview/'+commit+'/multimap';
}
export async function save(api,p,release=false){
 p=checkPlan(p);
 const definition=JSON.stringify(p);
 const lookup=async key=>{
   const projectionId='saved-multimap-'+key,route='/api/product-projections/'+projectionId;
   return {key,projectionId,route,exists:!!await api(route,{optional:true})};
 };
 let target=await lookup(digest(definition));
 if(!target.exists){
   const previous=await lookup(digest(JSON.stringify(legacyDraft(p))));
   if(previous.exists)target=previous;
 }
 const {projectionId,route,key}=target;
 if(!target.exists){
   await api(route,{method:'PUT',body:{revision:0,name:p.title,visibility:'private',description:'地理空间分析',
     componentId:'chora:ChoraMap',inputs:{},outputs:{},operations:{},config:{definition},data:ports(p)}});
 }
 const stored=await reopen(api,projectionId);
 if(!same(stored.plan,p))throw Error('草稿已有新版本，请重开核对');
 const href=await ensureWorkspace(api,p.title.slice(0,60)+' · '+key,projectionId);
 const result={href,projectionId,revision:stored.revision};
 if(!release)return result;
 const app=await publishMulti(href,api,url=>api(url,{text:true}),{id:'geo-'+key,name:p.title});
 const entry=await api('/api/data-query/platform/applications/resolve-entry?path='+encodeURIComponent(app.path))
   .catch(e=>{if(e.status===403)return null;throw e});
 return {...result,application:'/#'+app.path,entryAvailable:entry?.data?.applicationId===app.appId};
}
