import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpoint,detachApplication,inspectRemoval,recoverApplication} from './continuity.mjs';

const keys=['a'.repeat(32),'b'.repeat(32)];
const release={domainId:'local',products:Array.from({length:5},(_,i)=>({id:'p'+i,version:'1',checksum:'original'}))};
function fixture(){
 const rows=release.products.map((p,i)=>({...p,instanceId:String(i),scope:{kind:'domain',domainId:'local'},
   products:i?[]:[{kind:'APPLICATION',id:'old'}]}));
 const data={rows,revision:3,files:new Map(),writes:[],agent:{id:'agent'},calls:0};
 const api=async(path,opts={})=>{
   if(path==='/api/market/installations')return {installations:data.rows};
   if(path.endsWith('/uninstall-preflight')){
     data.calls++;
     if(data.preflight)return data.preflight(path);
     return {installation:rows[0],issues:[]};
   }
   if(opts.method==='DELETE'){
     data.writes.push(path);
     data.rows=rows.slice(1);
     return;
   }
   if(path.endsWith('/agent'))return {...data.agent};
   if(path.startsWith('/api/product-projections/'))return {projection:{id:path.split('/').at(-1),
     domainId:'local',editable:true,visibility:'private',revision:data.revision}};
   const file=path.split('/files/')[1].split('?')[0];
   if(path.includes('/old/'))return {path:file,items:[{text:'entry'}]};
   if(opts.method==='PUT'){
     assert(opts.createFile);
     assert(!data.files.has(file));
     data.writes.push(path);
     data.files.set(file,opts.body);
     if(data.interrupt)throw Error('response lost');
   }
   return data.files.get(file)??null;
 };
 const install=async()=>{
   const app={...rows[0],instanceId:'new',products:[{kind:'APPLICATION',id:'new-app'}]};
   data.rows=[app,...data.rows];
   return app;
 };
 return {data,api,install};
}
test('原版五项预检收集 403 和引用冲突，不修改库存',async()=>{
 const {data,api}=fixture();
 data.preflight=path=>{
   const row=data.rows.find(r=>path.endsWith('/'+r.instanceId+'/uninstall-preflight'));
   if(['1','2','3'].includes(row.instanceId))throw Object.assign(Error(),{status:403});
   return {installation:row,issues:row.instanceId==='4'?[{code:'OBJECT_IN_USE'}]:[]};
 };
 const report=await inspectRemoval(api,release);
 assert.equal(report.filter(r=>r.status===403).length,3);
 assert.deepEqual(report[4].issues,['OBJECT_IN_USE']);
 assert.equal(data.writes.length,0);
});
test('预检期间地图变化中止删除，重复地图编号无效',async()=>{
 const {data,api}=fixture();
 await assert.rejects(checkpoint(api,release,'agent',[keys[0],keys[0]]));
 const snap=await checkpoint(api,release,'agent',keys);
 data.preflight=()=>{data.revision++;return {installation:data.rows[0],issues:[]}};
 await assert.rejects(detachApplication(api,snap),/变化/);
 assert.equal(data.writes.length,0);
});
test('两图恢复首份写回丢失响应后只补第二份，重复恢复不写入',async()=>{
 const {data,api,install}=fixture();
 const snap=await checkpoint(api,release,'agent',keys);
 await detachApplication(api,snap);
 data.interrupt=true;
 await assert.rejects(recoverApplication(api,snap,install),/response lost/);
 data.interrupt=false;
 const next=await recoverApplication(api,snap,null,'new');
 assert.deepEqual(next.state,snap.state);
 assert.deepEqual(await recoverApplication(api,snap,null,'new'),next);
 assert.equal(data.writes.length,3);
 data.files.set(snap.journals[0].path,{items:[]});
 await assert.rejects(recoverApplication(api,snap,null,'new'),/冲突/);
 assert.equal(data.writes.length,3);
});
test('修订重置、智能体变更或新实例不符时拒绝恢复',async()=>{
 const {data,api,install}=fixture();
 const snap=await checkpoint(api,release,'agent',keys);
 await detachApplication(api,snap);
 data.revision=1;
 await assert.rejects(recoverApplication(api,snap,install),/变化/);
 data.revision=3;
 data.agent.changed=true;
 await assert.rejects(recoverApplication(api,snap,install),/变化/);
 delete data.agent.changed;
 await install();
 await assert.rejects(recoverApplication(api,snap,null,'other'),/实例/);
 assert.equal(data.writes.length,1);
});
