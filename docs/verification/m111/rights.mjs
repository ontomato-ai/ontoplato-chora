import assert from 'node:assert/strict';
import {sharing,expected,grantsFor} from '../../../chora/applications/chora/sharing.mjs';
import {installedIds} from '../../../chora/applications/chora/installation.mjs';

export async function accessPlan({api,appId,agentId},key){
 const {data:app}=await api('/api/data-query/platform/applications/catalogue/'+appId);
 assert.equal(app.id,appId);
 const panel=app.panelUses[0].panelId;
 const {panel:{manifest}}=await api('/api/product-panels/'+panel);
 return {service:sharing(api,appId,agentId,key,{panel,manifest}),
   values:grantsFor(appId,agentId,key,false,installedIds(appId,panel,manifest)),
   marker:'地理 Chora 共享专用 · '+appId,postName:'Chora · '+key+' · 查看'};
}
export async function inspect({call,target,permissions},plan,roleMarker=plan.marker){
 const roleName='Chora · 成员 · '+target.id;
 const rights=await permissions();
 const roles=rights.effectiveRoles.filter(r=>r.roleName===roleName);
 assert.equal(roles.length,1);
 const role=roles[0];
 assert.equal(role.roleDesc,roleMarker);
 const members=await call('role/getRoleUsers',{id:role.id});
 assert.equal(members.length,1);
 assert.equal(members[0].userId,target.id);
 const rows=await call('post/getPostInfoPage',{pageNum:1,pageSize:50,cdt:plan.postName});
 const policies=rows.data.filter(p=>p.postName===plan.postName&&p.postType===3);
 assert.equal(policies.length,1);
 const policy=policies[0];
 assert.equal(policy.postDesc,plan.marker);
 const usage=await call('panel/governance/policies/usage',{id:policy.id});
 assert.equal(usage.roles.length,1);
 assert.equal(usage.userCount,1);
 assert((await call('role/getRolePosts',{id:role.id})).some(p=>p.postId===policy.id));
 const grants=await call('platform/governance/policy-configuration/objects',{policyId:policy.id});
 return {roleId:role.id,policyId:policy.id,fields:rights.effectiveDataPermission,
   objects:grants.map(g=>[g.target.kind,g.target.id,g.verb].join('|')).sort()};
}
export async function restore(fixture,oldPlan,next,before){
 const {call,target,replace,member,check,readRows}=fixture;
 const current=await inspect(fixture,oldPlan);
 assert.deepEqual({...current,objects:before.objects},before);
 assert(current.objects.every(x=>before.objects.includes(x)));
 console.log('native retained policy objects',current.objects.length,'of',before.objects.length);
 await call('panel/governance/policies/save',{id:before.policyId,values:{postDesc:next.marker,...next.values}});
 await call('role/saveOrUpdate',{id:before.roleId,roleName:'Chora · 成员 · '+target.id,roleType:0,roleDesc:next.marker});
 replace(next.service);
 assert.deepEqual(await inspect(fixture,next),{...before,objects:expected(next.values)});
 assert((await next.service.review(target)).view);
 await check(member,true,false);
 await readRows();
}
