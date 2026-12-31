import test from 'node:test';
import assert from 'node:assert/strict';
import {historyAccess} from './history-access.mjs';
import {historyPackage} from './history-package.mjs';

const app='app-'+'a'.repeat(36);
function fixture(){
 const base={roleDesc:'地理 Chora 共享专用 · '+app,roleType:0};
 const roles=['1','2','3','4','5','6'].map(id=>({...base,id,roleName:'Chora · 成员 · '+id}));
 roles[1].roleType=1;
 roles[2].roleDesc='其他';
 const links=new Set(['old']);
 let policy,objects=[];
 const grant=(kind,id,verb='USE')=>({target:{kind,id},verb});
 const api=async(path,{body}={})=>{
   if(path.endsWith('/getCur'))return {data:{id:'owner',domainId:'d'}};
   if(path.includes('/product-projections/'))return {projection:{id:'chora-history-reader',ownerId:'owner',domainId:'d',componentId:historyPackage.componentId,visibility:'private'}};
   if(path.endsWith('purpose=navigation'))return {data:[{id:app,ownerUserId:'owner'}]};
   if(path.endsWith('/snapshot'))return {data:{roleGrants:[{roleId:'4'}]}};
   if(path.endsWith('getRoleInfoPage'))return {data:{data:roles,totalPages:1}};
   if(path.endsWith('getPostInfoPage'))return {data:{data:policy?[policy]:[],totalPages:1}};
   if(path.endsWith('getRoleUsers'))return {data:body.id==='5'?[]:[{userId:body.id}]};
   if(path.endsWith('getEffectivePermissions'))return {data:{effectiveRoles:[{id:body.userId}],objectGrants:body.userId==='6'?[]:[
     grant('ENTRY',app+'/workbench','ENTER'),grant('PANEL','chora-spatial-workbench'),grant('PROJECTION','chora-workspace-history')]}};
   if(path.endsWith('getRolePosts'))return {data:[...links].map(postId=>({postId}))};
   if(path.endsWith('/objects'))return {data:objects};
   if(path.endsWith('/usage'))return {data:{roles:[],userCount:0}};
   if(path.endsWith('policies/save')){
     if(!body.id)policy={...body.values,id:'new'};
     else{
       assert.deepEqual(body.values,{projectionGrants:{'chora-history-reader':'use'},componentGrants:{'domain-package:chora-history:ChoraHistory':'use'}});
       objects=[grant('COMPONENT',historyPackage.componentId),grant('PROJECTION','chora-history-reader')];
     }
     return {data:policy};
   }
   if(path.endsWith('-policies')){
     assert.deepEqual(body,{id:'1',policyIds:['new']});
     if(path.endsWith('/add-policies'))links.add('new');
     else links.delete('new');
     return {kind:'success'};
   }
   throw Error('unexpected '+path);
 };
 return {service:historyAccess(api,app),links,roles};
}
test('仅现有专用角色及工作台使用者可补两个使用权，重跑和撤回保留原策略',async()=>{
 const {service,links}=fixture();
 const before=await service.inspect();
 assert.deepEqual(before.targets,[{id:'1',policies:['old']}]);
 assert.equal(await service.apply(before),1);
 assert.equal(await service.apply(before),0);
 assert.equal(await service.apply(before,true),1);
 assert.deepEqual([...links],['old']);
});
test('已有授权发生变化时中止，保留并行修改',async()=>{
 const {service,links}=fixture();
 const before=await service.inspect();
 links.add('changed');
 await assert.rejects(service.apply(before),/原授权已变化/);
 assert.deepEqual([...links],['old','changed']);
});
