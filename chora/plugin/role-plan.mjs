import {ensure,matches,select,same} from './plan.mjs';
import {componentAccess} from './component-access.mjs';
import {binding} from './catalog.mjs';

export function verifyRoles(tasks,inventory){
 const {target,ids,installed}=tasks.at(-1);
 const active=select(inventory,target);
 ensure(tasks.every(t=>same(t.ids,ids)&&t.target.domainId===target.domainId)&&
   active.every((r,i)=>matches(r,target.products[i])&&(!installed||installed[i]===r.instanceId))&&
   same(binding(active[0]),ids)&&active.slice(1).every(r=>
   Object.values(active[0].inputs).some(i=>i.inputType==='PACKAGE'&&i.installationId===r.instanceId)),'当前应用或依赖变化');
}
export async function syncRoles(api,tasks,inventory){
 verifyRoles(tasks,inventory);
 const latest=tasks.at(-1);
 let count=0;
 for(const task of tasks.toReversed()){
   if(!Object.keys(task.mapping).length)continue;
   const access=componentAccess(api,task.ids.appId,task.mapping);
   const n=await access.sync(task.target.version,task!==latest);
   if(task===latest)count=n;
 }
 return count;
}
