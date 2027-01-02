import {principal} from '../../portable/current-user.mjs';
import {identity,editorLocation,canBuild,resourceKey} from '../../portable/protocol.mjs';
import {libraryRows} from '../../portable/library.mjs';
import {unpack} from '../../portable/storage.mjs';
import {catalogue} from '../../portable/new-map.mjs';
import {joinPath} from '../../geo-agent/join-path.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {receipt} from './design-context.mjs';
import {personalVersion} from './session-draft.mjs';
import {savedPreview} from './preview-runtime.mjs';

export function unrestricted(permission){
 const required=permission?.requiredRowPermissions;
 return permission?.fullData===true&&!!required&&typeof required==='object'&&
   !Array.isArray(required)&&Object.keys(required).length===0;
}
async function access(api,owner){
 try{
   const reply=await api('/api/data-query/user/getEffectivePermissions',{method:'POST',body:{userId:owner.id}});
   return unrestricted(reply.data?.effectiveDataPermission);
 }catch(error){
   if([403,404].includes(error.status))return false;
   throw error;
 }
}
export function sourceTypes(config,plan){
 const types=new Set();
 for(const root of [...config,...(plan?.choraLayers??[])]){
   const path=[root,...joinPath(root)];
   for(const layer of path)types.add(layer.type);
   for(const layer of path){
     for(const w of layer.widgets??[])if(w.config?.history)types.add(w.config.history);
   }
 }
 for(const source of plan?.sources??[]){
   if(source.kind!=='ontology')throw Error('请展开核对扩展来源');
   types.add(source.type);
 }
 if(!types.size||[...types].some(type=>typeof type!=='string'||!type))throw Error('无法核实预览来源');
 return [...types];
}
export async function readable(api,types,entries){
 if(!types.every(t=>entries.some(c=>c.id===t)))return false;
 const reply=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames:types}});
 const classes=(reply.data??reply).classes;
 return types.every(t=>classes?.some(c=>c.className===t&&c.attrs?.length));
}
async function savedVersion(api,owner,key,files,rows,build,readVersion=personalVersion){
 const row=rows.find(r=>r.key===key&&r.mine&&r.kind==='草稿');
 const [prior,record]=await Promise.all([readVersion(files,key,owner),
   row&&build&&api('/api/product-projections/chora-edit-'+key)]);
 if(prior?.entry.linked&&prior.entry.linked!=='draft-'+key)throw Error('草稿关联无效');
 if(prior&&!prior.entry.linked)return {prior,restored:prior.entry.sessionCopy.plan};
 if(!row&&!prior)return {};
 if(!record||!row.editable)throw Error('请核对草稿读取权限');
 const draft=unpack(record.projection,'chora-edit-'+key,owner);
 if(draft.revision!==row.revision)throw Error('草稿版本已变化');
 return {session:{draft},restored:draft.plan};
}

// A screenshot is never a data grant. Do not construct the live design to read it.
export async function authorizedPreview(api,message,files,appId,images,opening){
 const user=api('/api/data-query/user/getCur');
 const actor=Promise.resolve(user).then(principal);
 const resultRead=opening?.receipt??receipt(api,message);
 const entriesRead=catalogue(api);
 const context=Promise.all([
   actor,resultRead,
   libraryRows(api,actor,{path:'/applications/'+appId+'/workbench'},100),
   canBuild(api),editorLocation(api,false,appId),opening?.member
 ]);
 const [metadata,allowed,base,entries]=await Promise.all([context.then(async([owner,result,rows,build])=>{
   if(![2,3].includes(result.version))return null;
   const ref=[message.sessionId,message.runId,result.f.path.slice('outputs/chora-explore-'.length).slice(0,12),result.f.sha256].join('.');
   const key=await resourceKey(ref,owner);
   const version=await savedVersion(api,owner,key,files,rows,build,opening?.readVersion);
   return {owner,result,ref,version,draftKey:key};
 }),Promise.all([user,actor]).then(([{data},owner])=>
   data.isAdmin===0||data.isAdmin===false?false:access(api,owner)),Promise.all([resultRead,entriesRead]).then(async([result,catalog])=>{
   if(![2,3].includes(result.version))return;
   const types=sourceTypes(result.config);
   return {types,ok:await readable(api,types,catalog)};
 }),entriesRead]);
 opening?.trace?.mark('元数据完成');
 if(!metadata)return null;

 const {owner,result,ref,version}=metadata;
 const {config,question}=result;
 const types=sourceTypes(config,version.restored);
 const valid=sameConfig(types,base.types)?base.ok:readable(api,types,entries);
 if(!allowed){
   if(!opening?.allowLayout||version.restored||!await valid)return {deferred:true};
   if(opening.visible&&!await opening.visible)return {deferred:true};
   if(!sameConfig(await identity(opening.fresh??api),owner))throw Error('预览身份已变化');
   return {deferred:true,layout:config,owner,ref,result};
 }
 const ready=opening?.permit&&Promise.all([opening.permit,valid]).then(([allow,ok])=>allow&&ok);
 const [hit,ok,current]=await Promise.all([savedPreview({ref,owner,...version},images,ready??opening?.visible,opening),
   valid,opening?.visible?opening.visible.then(show=>show&&identity(opening.fresh??api)):identity(opening?.fresh??api)]);
 if(!hit)return null;
 if(!ok||!sameConfig(current,owner))throw Error('预览权限已变化');
 // A missing file for the same authorized revision can still be rendering.
 if(!hit.image)return opening?.pendingDigest===hit.key.digest?{pending:true}:null;
 const title=version.restored?.title??result.facts.summary.map(r=>r.name).join(' · ');
 return {...hit,title,artifact:result.f.id,owner,ref,types,draftKey:metadata.draftKey,personal:!!version.prior,continued:result.continuationOf,draft:version.session?.draft,topics:[question,title,...result.facts.summary.map(r=>r.name)]};
}
