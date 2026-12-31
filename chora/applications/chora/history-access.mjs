// Existing dedicated Chora roles only. This is a separate deployment step, never run by the panel.
import {expected} from './sharing.mjs';
import {historyPackage} from './history-package.mjs';

import {installedIds,legacy} from './installation.mjs';
const key=g=>[g.target.kind,g.target.id,g.verb].join('|');
const ownRole=/^Chora · 成员 · (\d+)$/;
const check=(ok,why)=>{if(!ok)throw Error(why)};

export function historyAccess(api,app,installation){
 const ids=installation===undefined?legacy:installedIds(app,installation.panel,installation.manifest);
 const projection=ids.historyReader;
 const values={projectionGrants:{[projection]:'use'},componentGrants:{[historyPackage.componentId]:'use'}};
 const wanted=expected(values);
 check(/^app-[a-f0-9-]{36}$/.test(app),'Chora 应用编号无效。');
 const marker='地理 Chora 共享专用 · '+app;
 const postName='Chora · 分析记录读取 · '+app.slice(4);
 const post=async(path,body)=>{
   const r=await api('/api/data-query/'+path,{method:'POST',body});
   check(!r.kind||r.kind==='success','权限服务未确认请求，请回读后重试。');
   return r.data;
 };
 async function pages(path){
   const rows=[],seen=new Set();
   for(let pageNum=1;;pageNum++){
     const page=await post(path,{pageNum,pageSize:50,cdt:''});
     for(const item of page.data){
       check(item.id&&!seen.has(item.id),'权限目录重复，请重新核对。');
       seen.add(item.id);rows.push(item);
     }
     if(!page.data.length||pageNum>=page.totalPages)return rows;
     check(Number.isSafeInteger(page.totalPages),'权限目录分页异常。');
   }
 }
 const objects=policyId=>post('platform/governance/policy-configuration/objects',{policyId});
 const attached=async id=>(await post('role/getRolePosts',{id})).map(row=>row.postId);
 async function guard(){
   const {data:user}=await api('/api/data-query/user/getCur');
   const {projection:item}=await api('/api/product-projections/'+projection);
   const {data:apps}=await api('/api/data-query/platform/applications?purpose=navigation');
   check(item.id===projection&&item.componentId===historyPackage.componentId&&item.visibility==='private'&&
     String(item.ownerId)===String(user.id)&&String(item.domainId)===String(user.domainId)&&
     String(apps.find(a=>a.id===app)?.ownerUserId)===String(user.id),'请核对当前账号、应用和组件归属。');
   return String(user.domainId);
 }
 async function eligible(role,org){
   const member=ownRole.exec(role.roleName)?.[1];
   if(!member||role.roleType!==0||role.roleDesc!==marker||org.roleGrants.some(x=>x.roleId===role.id))return false;
   const users=await post('role/getRoleUsers',{id:role.id});
   if(users.length!==1||String(users[0].userId)!==member)return false;
   const current=await post('user/getEffectivePermissions',{userId:member});
   const grants=new Set(current.objectGrants.map(key));
   return current.effectiveRoles.some(r=>r.id===role.id)&&['ENTRY|'+app+'/workbench|ENTER',
     'PANEL|'+ids.panel+'|USE','PROJECTION|'+ids.history+'|USE'].every(g=>grants.has(g));
 }
 async function policy(create){
   const found=(await pages('post/getPostInfoPage')).filter(p=>p.postName===postName);
   check(found.length<=1,'同名策略不唯一。');
   let item=found[0];
   if(!item&&!create)return null;
   if(!item){
     const saved=await post('panel/governance/policies/save',{values:{postName,postType:3,postDesc:marker}});
     check(saved?.id,'新策略创建未确认。');
     item={id:saved.id,postType:3,postDesc:marker};
     const usage=await post('panel/governance/policies/usage',{id:item.id});
     check(!usage.roles?.length&&usage.userCount===0&&!(await objects(item.id)).length,'新策略已有其他内容或使用者。');
     await post('panel/governance/policies/save',{id:item.id,values});
   }
   check(item.postType===3&&item.postDesc===marker,'同名策略不属于当前 Chora 应用。');
   const actual=(await objects(item.id)).map(key).sort();
   check(JSON.stringify(actual)===JSON.stringify(wanted),'策略内容超出两项 USE 或未配置完整。');
   return item.id;
 }
 async function inspect(){
   const domain=await guard(),permission=await policy(false);
   const roles=await pages('role/getRoleInfoPage'),{data:org}=await api('/api/data-query/organization/snapshot');
   const targets=[];
   for(const r of roles){
     if(!await eligible(r,org))continue;
     targets.push({id:r.id,policies:(await attached(r.id)).sort()});
   }
   return {domain,app,permission,targets};
 }
 async function apply(before,revert=false){
   const now=await inspect();
   check(now.domain===before.domain&&before.app===app,'域或应用已变化。');
   const changes=before.targets.filter(r=>!before.permission||!r.policies.includes(before.permission));
   if(!changes.length)return 0;
   const permission=now.permission??(!revert&&await policy(true));
   check(permission&&(!before.permission||permission===before.permission),'策略标识变化。');
   let count=0;
   for(const r of changes){
     const current=now.targets.find(x=>x.id===r.id);
     check(current,'成员角色已变化，停止修改。');
     const ids=await attached(r.id);
     check(JSON.stringify(ids.filter(id=>id!==permission).sort())===JSON.stringify(r.policies),'角色原授权已变化。');
     if(ids.includes(permission)!==revert)continue;
     await post('panel/governance/roles/'+(revert?'remove':'add')+'-policies',{id:r.id,policyIds:[permission]});
     const after=await attached(r.id);
     check(after.includes(permission)!==revert&&JSON.stringify(after.filter(id=>id!==permission).sort())===JSON.stringify(r.policies),'角色变更回读失败。');
     count++;
   }
   return count;
 }
 return {inspect,apply};
}
