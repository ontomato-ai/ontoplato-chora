import {ensure,same,select,sha256} from './plan.mjs';
import {checkInventory,removeProduct} from './retention.mjs';
import {definitions} from '../geo-agent/agent-path.mjs';
import {journalFile} from '../portable/edit-journal.mjs';

const inventory=async api=>(await api('/api/market/installations')).installations;
const file=(app,key)=>'/api/application-files/'+encodeURIComponent(app)+'/files/'+journalFile('chora-edit-'+key)+'?use=workbench';

// Diagnostics only. Never infer permission to delete a subset from these results.
export async function inspectRemoval(api,release){
 const before=await inventory(api);
 const ids=select(before,release).map(r=>r?.instanceId);
 ensure(ids.every(Boolean)&&new Set(ids).size===5,'需要完整且唯一的五项安装');
 const rows=checkInventory(before,release,ids);
 const report=[];
 for(const row of rows){
   try{
     const gate=await api('/api/market/installations/'+encodeURIComponent(row.instanceId)+'/uninstall-preflight',{method:'POST'});
     ensure(gate.installation.instanceId===row.instanceId,'预检实例变化');
     report.push({id:row.id,issues:gate.issues.map(i=>i.code),impacts:gate.impacts?.length??0});
   }catch(e){
     if(e.status!==403)throw e;
     report.push({id:row.id,status:403,code:e.code});
   }
 }
 ensure(same(checkInventory(await inventory(api),release,ids),rows),'预检期间库存变化');
 return report;
}

async function readState(api,agentId,keys){
 const agent=await api(definitions+'/'+encodeURIComponent(agentId));
 ensure(agent.id===agentId,'智能体不符');
 const maps=[];
 for(const key of keys){
   for(const id of ['chora-edit-'+key,'chora-map-'+key+'-live']){
     const {projection:p}=await api('/api/product-projections/'+id);
     ensure(p.id===id&&p.editable&&p.visibility==='private'&&Number.isSafeInteger(p.revision)&&p.revision>0,'地图不可验证');
     maps.push(p);
   }
 }
 return {maps,agentHash:await sha256(JSON.stringify(agent))};
}

function application(row){
 const apps=row.products.filter(p=>p.kind==='APPLICATION');
 ensure(apps.length===1&&apps[0].id,'应用身份异常');
 return apps[0].id;
}

export async function checkpoint(api,release,agentId,keys){
 ensure(keys.length&&keys.every(k=>/^[a-f0-9]{32}$/.test(k))&&new Set(keys).size===keys.length,'地图清单异常');
 const rows=await inventory(api);
 const instances=select(rows,release).map(r=>r?.instanceId);
 ensure(instances.every(Boolean)&&new Set(instances).size===5,'安装不完整');
 const app=application(checkInventory(rows,release,instances)[0]);
 const state=await readState(api,agentId,keys);
 ensure(state.maps.every(p=>String(p.domainId)===release.domainId),'地图跨域');
 const journals=[];
 for(const key of keys){
   const data=await api(file(app,key));
   ensure(data.path===journalFile('chora-edit-'+key)&&Array.isArray(data.items)&&data.items.length>0,'编辑历史缺失');
   journals.push(data);
 }
 return {release,instances,app,agentId,keys,state,journals};
}

// Explicit application-only maintenance. Never remove projections, Skill or components.
export async function detachApplication(api,backup){
 const {release,agentId,keys,instances}=backup;
 ensure(same(await checkpoint(api,release,agentId,keys),backup),'备份后内容变化');
 await removeProduct(api,release,instances,0,async()=>{
   ensure(same(await checkpoint(api,release,agentId,keys),backup),'预检期间数据变化');
 });
}

// Repeatable after interruption. A different existing journal must never be replaced.
export async function recoverApplication(api,backup,install,newInstance){
 const {release,instances,app,agentId,keys,state,journals}=backup;
 const stable=async()=>ensure(same(await readState(api,agentId,keys),state),'地图修订或智能体变化');
 await stable();
 if(!newInstance){
   checkInventory(await inventory(api),release,instances.with(0,null));
   newInstance=(await install()).instanceId;
 }
 ensure(newInstance&&newInstance!==instances[0],'需要新实例');
 const next=instances.with(0,newInstance);
 const rows=checkInventory(await inventory(api),release,next);
 const id=application(rows[0]);
 ensure(id!==app,'应用未更换');
 await stable();
 for(const [index,key] of keys.entries()){
   const path=file(id,key);
   const current=await api(path,{optional:true});
   if(current===null)await api(path,{method:'PUT',body:journals[index],createFile:true});
   ensure(same(await api(path),journals[index]),'历史存在冲突，保留现场');
 }
 const restored=await checkpoint(api,release,agentId,keys);
 ensure(same(restored,{...backup,instances:next,app:id}),'重装后快照不一致');
 return restored;
}
