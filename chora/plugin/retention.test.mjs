import test from 'node:test';
import assert from 'node:assert/strict';
import {checkInventory,probeRemoval,detached,removeProduct,switchSkill} from './retention.mjs';

const skill={name:'chora-spatial',namespace:{kind:'domain',domainId:'local'},preload:true};
const other={name:'other'};
const agent={id:'agent',skills:[other,skill],enabled:true};
const products=Array.from({length:5},(_,i)=>({id:'p'+i,version:'1',checksum:'original'}));
const release={products,domainId:'local'};
const rows=products.map((p,i)=>({...p,instanceId:String(i),scope:{kind:'domain',domainId:'local'}}));
const instances=rows.map(r=>r.instanceId);

test('保留其他技能和配置，拒绝跨域、重复和缺失绑定',()=>{
 assert.deepEqual(detached(agent,'local'),{...agent,skills:[other]});
 assert.equal(agent.skills.length,2);
 assert.throws(()=>detached(agent,'different'));
 for(const skills of [[],[skill,skill],[{...skill,preload:false}]])assert.throws(()=>detached({skills},'local'));
});
test('预检期间智能体发生变化时禁止写入',async()=>{
 let changed=false;
 const api=async(path,opts)=>{
   assert.notEqual(opts?.method,'PUT');
   if(path.endsWith('/validate')){changed=true;return null}
   return changed?{...agent,enabled:false}:agent;
 };
 await assert.rejects(switchSkill(api,'local','agent',agent,false),/变化/);
});
test('库存必须逐项匹配域、实例、版本和摘要',()=>{
 assert.deepEqual(checkInventory(rows,release,instances),rows);
 for(const delta of [{instanceId:'replacement'},{version:'2'},{checksum:'changed'},{scope:{kind:'domain',domainId:'other'}}]){
   assert.throws(()=>checkInventory(rows.with(1,{...rows[1],...delta}),release,instances));
 }
 assert.throws(()=>checkInventory([...rows,rows[0]],release,instances));
});
test('存在引用或预检后实例变化均不得发出卸载请求',async()=>{
 for(const blocked of [true,false]){
   let prepared=false;
   const api=async(path,opts)=>{
     assert.notEqual(opts?.method,'DELETE');
     if(path.endsWith('/uninstall-preflight')){
       prepared=true;
       return {installation:rows[0],issues:blocked?[{code:'OBJECT_IN_USE'}]:[]};
     }
     return {installations:prepared?rows.slice(1):rows};
   };
   await assert.rejects(removeProduct(api,release,instances,0),blocked?/OBJECT_IN_USE/:/实例/);
 }
});
test('组件预检 403 时整组在第一项删除之前停止',async()=>{
 const calls=[];
 const api=async(path,opts)=>{
   calls.push(opts?.method??'GET');
   if(!opts)return {installations:rows};
   if(path.endsWith('/0/uninstall-preflight'))return {installation:rows[0],issues:[]};
   throw Object.assign(Error('OBJECT_FORBIDDEN'),{status:403});
 };
 await assert.rejects(probeRemoval(api,release,instances),e=>e.status===403);
 assert.deepEqual(calls,['GET','POST','POST']);
});
