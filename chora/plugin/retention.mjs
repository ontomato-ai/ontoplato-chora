import {ensure,same,matches,select} from './plan.mjs';
import {definitions,skillName} from '../geo-agent/agent-path.mjs';

// Only remove the selected domain Skill. Leave model, tools and other skills alone.
export function detached(current,domainId){
 const links=current.skills.filter(s=>s.name===skillName);
 ensure(links.length===1&&links[0].preload===true&&
   links[0].namespace?.kind==='domain'&&links[0].namespace.domainId===domainId,'Skill 绑定不唯一或跨域');
 return {...current,skills:current.skills.filter(s=>s.name!==skillName)};
}

export async function switchSkill(api,domainId,agentId,original,restore){
 const path=definitions+'/'+agentId;
 const read=()=>api(path);
 const current=await read();
 const selected=original.skills.find(s=>s.name===skillName);
 const off=detached(original,domainId);
 const next=restore?original:off;
 ensure(original.id===agentId&&selected&&same(current,restore?off:original),'智能体已变化');
 const {id,applicationId,publicationAccess,...form}=next;
 const check=await api(definitions+'/validate',{method:'POST',body:{target:{objectType:'platform:AgentDefinition',id},form}});
 ensure(check===null&&same(current,await read()),'智能体校验失败或配置变化');
 await api(path,{method:'PUT',body:form});
 ensure(same(await read(),next),'智能体写入后回读不一致');
}

export function checkInventory(rows,release,instances){
 const ordered=select(rows,release);
 ensure(ordered.length===5&&rows.length===instances.filter(Boolean).length&&
   ordered.every((r,i)=>instances[i]?matches(r,release.products[i])&&r.instanceId===instances[i]:!r),
   '安装实例或版本已变化');
 return ordered;
}

export async function removeProduct(api,release,instances,index,checkData){
 const inventory=async()=>checkInventory((await api('/api/market/installations')).installations,release,instances);
 const row=(await inventory())[index];
 ensure(row,'未找到安装实例');
 const path='/api/market/installations/'+encodeURIComponent(row.instanceId);
 const gate=await api(path+'/uninstall-preflight',{method:'POST'});
 ensure(gate.installation.instanceId===row.instanceId&&!gate.issues.length&&!gate.impacts?.length,
   '市场阻止卸载 '+row.id+' '+gate.issues.map(i=>i.code).join(' '));
 if(checkData)await checkData();
 ensure(same((await inventory())[index],row),'卸载预检期间实例已变化');
 await api(path,{method:'DELETE'});
 const remaining=instances.with(index,null);
 checkInventory((await api('/api/market/installations')).installations,release,remaining);
 return remaining;
}

// Probe all owners before the first write. References are expected at this
// point, but must be gone at the per-product preflight in removeProduct.
export async function probeRemoval(api,release,instances){
 const rows=checkInventory((await api('/api/market/installations')).installations,release,instances);
 ensure(rows.every(Boolean),'必须从完整安装开始');
 for(const [index,row] of rows.entries()){
   const gate=await api('/api/market/installations/'+encodeURIComponent(row.instanceId)+'/uninstall-preflight',{method:'POST'});
   ensure(gate.installation.instanceId===row.instanceId&&!gate.impacts?.length&&
     gate.issues.every(item=>index!==0&&item.code==='OBJECT_IN_USE'),'卸载预检失败 '+row.id);
 }
}
