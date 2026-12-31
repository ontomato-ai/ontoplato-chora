import '../m15/domain-viewer.mjs';
import assert from 'node:assert/strict';
import {login,post,password,dq} from '../m15/local.mjs';
import {accessPlan,inspect} from '../m111/rights.mjs';
import {mapAccess} from '../../../chora/applications/chora/access.mjs';
import {readMap} from '../../../chora/portable/data.mjs';
import {expected,grantsFor} from '../../../chora/applications/chora/sharing.mjs';
import {installedIds} from '../../../chora/applications/chora/installation.mjs';

export async function members(ctx,key,setup=false){
 const {api,domainId,agentId,appId}=ctx;
 const call=async(path,body)=>{
   const r=await api(dq+'/'+path,post(body));
   assert(!r.kind||r.kind==='success',path+' failed');
   return r.data;
 };
 const base=await accessPlan(ctx,key);
 const panel=Object.keys(base.values.panelGrants)[0];
 const info=await api('/api/product-panels/'+panel);
 const ids=installedIds(appId,panel,info.panel.manifest);
 const result=[];
 for(const analysis of [true,false]){
   const user='chora112'+(analysis?'analyst':'viewer');
   const find=async()=>(await call('user/getUserInfoPage',{pageNum:1,pageSize:50,cdt:user})).data.filter(u=>u.loginCode===user);
   if(setup&&!(await find()).length)await call('panel/governance/users/save',{values:{
     userName:user,loginCode:user,loginPasswd:password(user),roleIds:[]}});
   const found=await find();
   assert.equal(found.length,1);
   const target=(await base.service.directory()).members.find(m=>m.id===found[0].id);
   assert(target);
   const permissions=()=>call('user/getEffectivePermissions',{userId:target.id});
   const plan={...base,values:grantsFor(appId,agentId,key,analysis,ids),
     postName:'Chora · '+key+(analysis?' · 分析':' · 查看')};
   const member=await login(user,domainId);
   if(setup)await provision({call,target,permissions,analysis,plan,user});
   result.push({member,plan,permissions,analysis,target,call});
 }
 return result;
}
async function provision({call,target,permissions,analysis,plan,user}){
 const initial=await plan.service.review(target);
 assert(!initial.map&&!initial.view&&!initial.analysis);
 const view=await plan.service.setAccess(target,analysis?'analysis':'view');
 assert.deepEqual(view.missing,['m15site']);
 const role=(await permissions()).effectiveRoles.find(r=>r.roleName==='Chora · 成员 · '+target.id);
 const policy=await call('panel/governance/policies/save',{values:{postName:user+' fields',postType:2,postDesc:'M112',
   dataPermissions:{m15site:{fieldPermissions:{id:1,name:1,lon:1,lat:1,amount:1},rowPermission:''}}}});
 assert(policy.id&&role.id);
 await call('panel/governance/roles/add-policies',{id:role.id,policyIds:[policy.id]});
}
export async function verifyMember(f,key){
 const {member,plan,analysis,target}=f;
 const rights=await inspect(f,plan);
 assert.deepEqual(rights.objects,expected(plan.values));
 const review=await plan.service.review(target);
 assert(review[analysis?'analysis':'view']&&review.entry&&review.map&&!review.gaps&&!review.missing.length);
 assert.deepEqual(await mapAccess(member,'live-'+key),{view:true,analysis,owner:false});
 await assert.rejects(member('/api/product-projections/chora-edit-'+key),e=>[403,404].includes(e.status));
 const {projection}=await member('/api/product-projections/chora-map-'+key+'-live');
 const config=JSON.parse(projection.config.definition);
 const {data}=await readMap(member,config);
 assert.deepEqual(data[config.sources[0].id].map(r=>r.id).sort(),['W1','W2']);
 console.log(analysis?'analyst':'viewer',rights.objects.length,'grants, W1/W2, private draft denied');
 return {...rights,userId:target.id,analysis};
}

// Restore only the two pre-existing, single-member policies in the isolated domain.
export async function restoreMembers(ctx,backup){
 const list=await members(ctx,backup.key);
 const pending=[];
 for(const f of list){
   const {call,plan,target,analysis}=f;
   const before=backup.rights.find(r=>r.userId===target.id&&r.analysis===analysis);
   assert(before);
   const role=(await f.permissions()).effectiveRoles.find(r=>r.id===before.roleId);
   const old='地理 Chora 共享专用 · '+backup.appId;
   assert([old,plan.marker].includes(role.roleDesc));
   const policies=await call('post/getPostInfoPage',{pageNum:1,pageSize:50,cdt:plan.postName});
   const policy=policies.data.find(p=>p.id===before.policyId);
   assert(policy&&[old,plan.marker].includes(policy.postDesc));
   const current=await inspect(f,{...plan,marker:policy.postDesc},role.roleDesc);
   const {userId,analysis:wasAnalysis,...previous}=before;
   assert.deepEqual({...current,objects:previous.objects},previous);
   if(policy.postDesc===old)assert(current.objects.every(s=>previous.objects.includes(s)));
   else assert.deepEqual(current.objects,expected(plan.values));
   pending.push(async()=>{
     if(policy.postDesc===old)await call('panel/governance/policies/save',{id:before.policyId,
       values:{postDesc:plan.marker,...plan.values}});
     if(role.roleDesc===old)await call('role/saveOrUpdate',{id:before.roleId,roleType:0,
       roleName:'Chora · 成员 · '+target.id,roleDesc:plan.marker});
   });
 }
 for(const apply of pending)await apply();
 for(const f of list){
   const before=backup.rights.find(r=>r.userId===f.target.id);
   assert.deepEqual(await verifyMember(f,backup.key),{...before,objects:expected(f.plan.values)});
 }
}
