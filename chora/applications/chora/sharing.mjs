import {installedIds,legacy} from './installation.mjs';
import {identity,viewerId} from '../../portable/protocol.mjs';

const prefix='Chora · ';
const component='domain-package:chora-workspace:ChoraMapEditor';
const pageSize=50;
const levels={entryIds:'ENTRY',panelGrants:'PANEL',projectionGrants:'PROJECTION',componentGrants:'COMPONENT',agentGrants:'AGENT'};
export function grantsFor(app,agent,key,analysis,ids=legacy){
 if(!/^app-[\w-]+$/.test(app)||!/^[-a-f0-9]{36}$/.test(agent)||!/^([a-f0-9]{32})$/.test(key))throw Error('地图或应用标识无效。');
 return {entryIds:[app+'/workbench'],panelGrants:{[ids.panel]:'use'},
   projectionGrants:{[ids.map]:'use',[ids.chat]:'use',[ids.history]:'use',
     ['chora-map-'+key+'-live']:'use',...analysis?{['chora-analysis-'+key]:'use',...ids.conversationMap?{[ids.conversationMap]:'use'}:{}}:{}},
   componentGrants:{[component]:'use',[viewerId]:'use'},
   ...(analysis?{agentGrants:{[agent]:'use'}}:{})};
}
export function expected(values){
 return Object.entries(values).flatMap(([name,items])=>(name==='entryIds'?items:Object.keys(items))
   .map(id=>[levels[name],id,name==='entryIds'?'ENTER':'USE'].join('|'))).sort();
}
const actual=g=>[g.target.kind,g.target.id,g.verb].join('|');
const exact=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function sharing(api,app,agent,key,installation){
 return sharingService(api,app,agent,key,false,installation);
}
export function baseAccess(api,app,styles=false){
 if(!/^app-[a-f0-9-]{36}$/.test(app))throw Error('应用地址不合法。');
 return sharingService(api,app,null,app.slice(4),styles?'styles':true);
}
function sharingService(api,app,agent,key,bases,installation){
 const ids=()=>installation===undefined?legacy:installedIds(app,installation?.panel,installation?.manifest);
 const styles=bases==='styles';
 const live=styles?'chora-styles-'+key:bases?'chora-bases-'+key:'chora-map-'+key+'-live';
 const values=analysis=>bases?{projectionGrants:{[live]:'use'}}:grantsFor(app,agent,key,analysis,ids());
 const policyName=analysis=>styles?prefix+'设计模板 · '+key:bases?prefix+'底图目录 · '+key:prefix+key+(analysis?' · 分析':' · 查看');
 const memberRole=id=>prefix+'成员 · '+id;
 const marker='地理 Chora 共享专用 · '+app;
 async function post(path,body){
   const result=await api('/api/data-query/'+path,{method:'POST',body});
   if(result.kind&&result.kind!=='success')throw Error('授权未确认 '+(result.code||result.errors?.[0]?.code||result.kind));
   return result.data;
 }
 async function pages(path){
   const rows=[];
   for(let pageNum=1;;pageNum++){
     const page=await post(path,{pageNum,pageSize,cdt:''});
     rows.push(...page.data);
     if(pageNum>=page.totalPages||!page.data.length)break;
     if(!Number.isInteger(page.totalPages))throw Error('目录分页无效。');
   }
   return rows;
 }
 async function guard(){
   if(!bases)ids();
   const [actor,{projection:p}]=await Promise.all([identity(api),api('/api/product-projections/'+live)]);
   if(bases){
     const {data}=await api('/api/data-query/platform/applications?purpose=navigation');
     if(String(data.find(x=>x.id===app)?.ownerUserId)!==actor.id||p.id!==live||p.componentId!==component||
        !p.editable||p.visibility!=='private'||p.description!==(styles?'Chora style catalogue':'Chora basemap catalogue')||
        String(p.ownerId)!==actor.id||String(p.domainId)!==actor.domainId)throw Error('仅应用及目录所有者能管理授权。');
     return {actor,revision:p.revision};
   }
   if(p.id!==live||String(p.ownerId)!==actor.id||String(p.domainId)!==actor.domainId||!p.editable||p.componentId!==viewerId)
     throw Error('只有正式地图的可编辑所有者可以管理共享。');
   return {actor,plan:JSON.parse(p.config.definition),revision:p.revision};
 }
 const roles=()=>pages('role/getRoleInfoPage');
 const policies=()=>pages('post/getPostInfoPage');
 async function directory(){
   const {actor,plan,revision}=await guard();
   const [users,all,snapshot]=await Promise.all([pages('user/getUserInfoPage'),roles(),api('/api/data-query/organization/snapshot')]);
   const {units,memberships}=snapshot.data;
   const members=users.filter(u=>String(u.id)!==actor.id&&String(u.domainId)===actor.domainId&&u.enable!==0)
     .map(u=>({id:u.id,name:u.userName,kind:'member'}));
   return {members,revision,organizations:units.map(u=>({id:u.id,name:u.name,kind:'organization',
     ids:memberships.filter(x=>x.orgId===u.id).map(x=>x.userId)})),roles:all.filter(r=>r.roleType===0&&!r.roleName.startsWith(prefix))
     .map(r=>({kind:'role',id:r.id,name:r.roleName})),sources:(plan.analysisRecipe?.base??plan).sources.map(s=>s.type)};
 }
 const rolePolicies=id=>post('role/getRolePosts',{id});
 const roleUsers=id=>post('role/getRoleUsers',{id});
 const policyGrants=policyId=>post('platform/governance/policy-configuration/objects',{policyId});
 async function ensureAnalysis(){
   const {actor}=await guard();
   const path='/api/product-projections/chora-analysis-'+key;
   const check=p=>{
     if(String(p.ownerId)!==actor.id||String(p.domainId)!==actor.domainId||p.componentId!==component||
        p.description!==marker||p.visibility!=='private')throw Error('地图分析授权对象不匹配。');
   };
   try{check((await api(path)).projection);return}
   catch(e){if((e.status??e.http)!==404)throw e}
   await api(path,{method:'PUT',body:{revision:0,visibility:'private',name:'地图分析权限 · '+key,
     description:marker,componentId:component,config:{},inputs:{},outputs:{},data:{},operations:{}}});
   check((await api(path)).projection);
 }
 async function policy(analysis,create){
   if(analysis&&create)await ensureAnalysis();
   const postName=policyName(analysis);
   let item=(await policies()).find(p=>p.postName===postName&&p.postType===3);
   if(!item&&create){
     const created=await post('panel/governance/policies/save',{values:{postName,postType:3,postDesc:marker}});
     if(!created?.id)throw Error('未确认地图策略创建。');
     item={...created,postDesc:marker};
   }
   if(!item)return null;
   if(item.postDesc!==marker)throw Error('已有同名策略，请在权限管理中核对。');
   const wanted=expected(values(analysis));
   let grants=await policyGrants(item.id);
   if(!grants.length&&create){
     const usage=await post('panel/governance/policies/usage',{id:item.id});
     if(usage.roles?.length||usage.userCount!==0)throw Error('策略已有其他使用者，请核对。');
     await post('panel/governance/policies/save',{id:item.id,values:values(analysis)});
     grants=await policyGrants(item.id);
   }
   const found=grants.map(actual).sort();
   // A pre-upgrade policy must still be readable and revocable. Never widen it in place.
   if(analysis&&!bases&&ids().conversationMap&&exact(wanted.filter(k=>k!=='PROJECTION|'+ids().conversationMap+'|USE'),found)){
     if(create)throw Error('旧分析策略缺少会话地图，请先按升级说明补齐授权。');
     return item.id;
   }
   if(!exact(wanted,found))throw Error('共享策略内容不匹配，请核对入口与对象授权。');
   return item.id;
 }
 async function resolve(target,create){
   const all=await roles();
   if(target.kind==='role'){
     const item=all.find(r=>r.id===target.id&&r.roleType===0&&!r.roleName.startsWith(prefix));
     if(!item)throw Error('普通角色已变化，请刷新。');
     return item.id;
   }
   if(target.kind!=='member'||!target.id)throw Error('请选择成员。');
   const roleName=memberRole(target.id);
   let role=all.find(r=>r.roleName===roleName);
   if(!role&&create){
     const id=await post('role/saveOrUpdate',{id:null,roleName,roleType:0,roleDesc:marker});
     if(!id)throw Error('未确认专用角色。');
     await post('role/addRoleUserRlt',{roleId:id,userIds:[target.id]});
     role={id,roleType:0,roleDesc:marker};
   }
   if(!role)return null;
   const [members,org]=await Promise.all([roleUsers(role.id),api('/api/data-query/organization/snapshot')]);
   if(org.data.roleGrants.some(g=>g.roleId===role.id))throw Error('专用角色已绑定组织，停止授权。');
   if(role.roleType!==0||role.roleDesc!==marker||members.length!==1||members[0].userId!==target.id)
     throw Error('专用角色归属变化，请核对。');
   return role.id;
 }
 async function review(target){
   const {plan}=await guard();
   const [role,view,analysis]=await Promise.all([resolve(target,false),policy(false,false),policy(true,false)]);
   const ids=role?(await rolePolicies(role)).map(r=>r.postId):[];
   const state={view:!!view&&ids.includes(view),analysis:!!analysis&&ids.includes(analysis)};
   if(target.kind==='role'){
     const ids=[];
     for(const member of (await directory()).members){
       const eff=await post('user/getEffectivePermissions',{userId:member.id});
       if(eff.effectiveRoles.some(r=>r.id===role))ids.push(member.id);
     }
     return {...state,ids};
   }
   const eff=await post('user/getEffectivePermissions',{userId:target.id});
   const allowed=new Set(eff.objectGrants.map(actual));
   for(const g of eff.objectGrants)if(['EDIT','VIEW'].includes(g.verb))allowed.add(actual({...g,verb:'USE'}));
   const data=eff.effectiveDataPermission;
   const missing=(plan.analysisRecipe?.base??plan).sources.filter(s=>{
     const fields=data.fieldPermissions.find(f=>f.className===s.type)?.visibleFields;
     return !data.fullData&&(!Array.isArray(fields)||!Object.keys(s.display.labels).every(k=>fields.includes(k)));
   }).map(s=>s.type);
   return {...state,missing,entry:allowed.has('ENTRY|'+app+'/workbench|ENTER'),map:allowed.has('PROJECTION|'+live+'|USE'),
     agent:allowed.has('AGENT|'+agent+'|USE'),gaps:expected(values(false)).filter(k=>!allowed.has(k)).length};
 }
 async function change(target,analysis,add){
   const list=await directory();
   if(![...list.members,...list.roles].some(t=>t.id===target.id&&t.kind===target.kind))throw Error('共享对象已变化。');
   const permission=await policy(analysis,add);
   if(!permission)return;
   const id=await resolve(target,add);
   if(!id)return;
   const attached=async()=> (await rolePolicies(id)).some(r=>r.postId===permission);
   if(await attached()===add)return;
   if((await guard()).revision!==list.revision)throw Error('正式地图已更新，请刷新。');
   await post('panel/governance/roles/'+(add?'add':'remove')+'-policies',{id,policyIds:[permission]});
   if(await attached()!==add)throw Error('策略关联回读不一致，请重新检查。');
 }
 async function recipients(list){
   const all=await policies();
   const groups=[];
   for(const analysis of [false,true]){
     const current=all.find(p=>p.postType===3&&p.postName===policyName(analysis)&&p.postDesc===marker);
     if(!current)continue;
     const usage=await post('panel/governance/policies/usage',{id:current.id});
     for(const role of usage.roles){
       const member=list.members.find(m=>memberRole(m.id)===role.name);
       groups.push({name:member?.name||role.name,analysis});
     }
   }
   return groups;
 }
 async function setAccess(target,mode){
   if(!['none','view','analysis'].includes(mode))throw Error('请选择使用能力。');
   const before=await review(target);
   if(mode!=='none'&&!before[mode])await change(target,mode==='analysis',true);
   if(mode!=='view'&&before.view)await change(target,false,false);
   if(mode!=='analysis'&&before.analysis)await change(target,true,false);
   const after=await review(target);
   if(after.analysis!==(mode==='analysis')||after.view!==(mode==='view'))throw Error('回读的授权不一致，请重新检查。');
   return after;
 }
 async function baseRoles(){
   await guard();
   return (await roles()).filter(r=>r.roleType===0&&!r.roleName.startsWith(prefix)).map(r=>({id:r.id,name:r.roleName}));
 }
 async function inspectBase(id){
   const {actor,revision}=await guard();
   const [role,permission]=await Promise.all([resolve({id,kind:'role'},false),policy(false,false)]);
   const linked=!!permission&&(await rolePolicies(role)).some(p=>p.postId===permission);
   return {actor:actor.id,domain:actor.domainId,revision,role,linked};
 }
 async function updateBase(previous){
   const state=await inspectBase(previous.role);
   if(!exact(previous,state))throw Error('授权或资源已变化，请重新检查。');
   const permission=await policy(false,!state.linked);
   const latest=await inspectBase(state.role);
   if(!permission||!exact(latest,state))throw Error('授权已变化，请重新检查。');
   await post('panel/governance/roles/'+(state.linked?'remove':'add')+'-policies',{id:state.role,policyIds:[permission]});
   const after=await inspectBase(state.role);
   if(after.linked===state.linked)throw Error('未确认授权结果，请刷新后核对。');
   return after;
 }
 return bases?{roles:baseRoles,inspect:inspectBase,update:updateBase}:{directory,review,setAccess,recipients};
}
