import test from 'node:test';
import assert from 'node:assert/strict';
import {syncRoles} from './role-plan.mjs';

function fixture(){
 const scope={kind:'domain',domainId:'domain'};
 const inventory=['app','reader','editor','workspace','skill'].map(id=>({
   id,scope,version:'1',checksum:id,instanceId:'instance-'+id
 }));
 inventory[0].products=[{kind:'APPLICATION',id:'app'}];
 inventory[0].inputs=[{inputType:'AGENT',id:'agent',scope},
   ...inventory.slice(1).map(p=>({inputType:'PACKAGE',installationId:p.instanceId}))];
 const target={version:'1',domainId:'domain',products:structuredClone(inventory)};
 const task={ids:{appId:'app',agentId:'agent'},target,installed:inventory.map(r=>r.instanceId),mapping:{}};
 return {task,inventory};
}

test('新装无镜像时核对五项产品，无权限写入',async()=>{
 const {task,inventory}=fixture();
 assert.equal(await syncRoles(assert.fail,[task],inventory),0);
});

test('服务遇跨域、依赖漂移、实例替换或历史归属变化时停止授权',async()=>{
 for(const mutate of [
   (t,r)=>r[1].scope.domainId='elsewhere',
   (t,r)=>r[1].checksum='other',
   (t,r)=>r[2].instanceId='other',
   (t,r)=>r[0].inputs.pop(),
   t=>t.ids.appId='other',
   t=>t.target.domainId='other'
 ]){
   const {task,inventory}=fixture();
   task.mapping={viewer:'versioned'};
   const prior=structuredClone(task);
   mutate(prior,inventory);
   let calls=0;
   await assert.rejects(syncRoles(()=>calls++,[prior,task],inventory),/跨域|依赖变化/);
   assert.equal(calls,0);
 }
});
