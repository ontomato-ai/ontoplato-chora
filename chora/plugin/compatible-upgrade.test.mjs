import test from 'node:test';
import assert from 'node:assert/strict';
import {refusedComponent} from './compatible-upgrade.mjs';
import {componentAccess} from './component-access.mjs';

test('只将市场预检对象拒绝识别为兼容候选',()=>{
 const error={stage:'/api/market/preflight',status:403,reason:'OBJECT_FORBIDDEN'};
 assert(refusedComponent(error));
 for(const change of [{stage:'/api/market/apply'},{stage:'/api/market/inspect'},{status:401},{reason:'MANAGEMENT_FORBIDDEN'},{reason:undefined}])
   assert.equal(refusedComponent({...error,...change}),false);
});

test('只迁移本应用已绑定角色的组件 USE，重复执行不重复授权，冲突策略阻断',async()=>{
 const posts=[{id:'base',postType:3,postDesc:'地理 Chora 共享专用 · app-a'},
   {id:'outside',postType:3,postDesc:'地理 Chora 共享专用 · app-b'}];
 const roles={base:['role'],mirror:[]};
 const grant=(id,verb='USE')=>({target:{kind:'COMPONENT',id},verb});
 const grants={base:[grant('map'),grant('chat'),grant('editor','EDIT')],mirror:[]};
 const writes=[];
 const api=async(url,{body:b})=>{
   const action=url.split('/').at(-1);
   if(action==='getPostInfoPage')return {data:{data:posts,totalPages:1}};
   if(action==='usage')return {data:{roles:roles[b.id].map(id=>({id})),roleCount:roles[b.id].length,userCount:roles[b.id].length}};
   if(action==='objects')return {data:grants[b.policyId]};
   writes.push(action);
   if(action==='save'&&!b.id){
     posts.push({...b.values,id:'mirror'});
     return {data:{id:'mirror'}};
   }
   if(action==='save'){
     assert.equal(b.id,'mirror');
     assert.deepEqual(b.values,{componentGrants:{newMap:'use'}});
     grants.mirror=[grant('newMap')];
   }else{
     assert.equal(action,'add-policies');
     assert.deepEqual(b,{id:'role',policyIds:['mirror']});
     roles.mirror.push(b.id);
   }
   return {data:true};
 };
 const service=componentAccess(api,'app-a',{map:'newMap',editor:'newEditor'});
 const targets=await service.sources();
 assert.deepEqual(targets,[{source:'base',ids:['newMap'],roles:['role']}]);
 await service.apply(targets[0],'1.2.9');
 await service.apply(targets[0],'1.2.9');
 assert.deepEqual(writes,['save','save','add-policies']);
 grants.mirror.push(grant('other'));
 await assert.rejects(service.apply(targets[0],'1.2.9'),/策略不一致/);
 assert.equal(writes.length,3);
});

test('持续同步新增与移除角色、变更组件和撤销来源，不改外部授权',async()=>{
 const posts=[{id:'base',postDesc:'地理 Chora 共享专用 · app',postType:3}];
 const roles={base:['a'],mirror:[]},ids={base:['map'],mirror:[]};
 const api=async(url,{body:b})=>{
   const action=url.split('/').at(-1);
   if(action==='getPostInfoPage')return {data:{data:posts,totalPages:1}};
   if(action==='objects')return {data:ids[b.policyId].map(id=>({target:{id,kind:'COMPONENT'},verb:'USE'}))};
   if(action==='usage')return {data:{roles:roles[b.id].map(id=>({id})),roleCount:roles[b.id].length,userCount:roles[b.id].length}};
   if(action==='save'&&!b.id){
     posts.push({id:'mirror',...b.values});
     return {data:{id:'mirror'}};
   }
   if(action==='save'){
     assert.equal(b.id,'mirror');
     assert.deepEqual(roles.mirror,[]);
     ids.mirror=Object.keys(b.values.componentGrants);
   }else{
     assert.deepEqual(b.policyIds,['mirror']);
     if(action==='add-policies')roles.mirror.push(b.id);
     else {assert.equal(action,'remove-policies');roles.mirror=roles.mirror.filter(r=>r!==b.id);}
   }
   return {data:true};
 };
 const service=componentAccess(api,'app',{map:'map2',history:'history2'});
 for(const group of [['a'],['a','b'],['b'],['b'],[]]){
   roles.base=group;
   if(group.length===1&&group[0]==='b')ids.base=['history'];
   await service.sync('2');
   assert.deepEqual(roles.mirror,group);
   if(group.length)assert.deepEqual(ids.mirror,ids.base.map(k=>k+'2'));
 }
 ids.mirror=['unrelated'];
 await assert.rejects(service.sync('2'),/归属异常/);
});
