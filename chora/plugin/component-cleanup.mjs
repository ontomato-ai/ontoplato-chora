import {ensure,same} from './plan.mjs';

const stock=async api=>(await api('/api/market/installations')).installations;
const path=row=>'/api/market/installations/'+encodeURIComponent(row.instanceId);
export async function inspectComponent(api,access,rows,row){
 const refs=[];
 const ids=row.products.map(p=>p.id);
 if(rows.some(r=>Object.values(r.inputs).some(i=>i.installationId===row.instanceId||ids.includes(i.id))))refs.push('dependency');
 for(const p of row.products.filter(p=>p.kind==='COMPONENT')){
   const page=await api('/api/product-projections?'+new URLSearchParams({componentId:p.id,scope:'all',limit:'50'}));
   if(page.total!==0||!Array.isArray(page.items)||page.items.length||page.nextCursor!==null)refs.push('projection');
 }
 for(const policy of await access.directory()){
   if((await access.grants(policy.id)).some(g=>ids.includes(g.target.id))){refs.push('policy');break;}
 }
 try{
   const gate=await api(path(row)+'/uninstall-preflight',{method:'POST'});
   ensure(gate.installation.instanceId===row.instanceId,'卸载预检对象变化');
   if(!Array.isArray(gate.issues)||gate.issues.length||gate.impacts?.length)refs.push('market');
 }catch(e){
   if(e.status!==403)throw e;
   refs.push('403');
 }
 return refs;
}

export async function cleanup(api,access,target,known,remove){
 let rows=await stock(api);
 const report=[];
 for(const row of rows){
   if(target.products.some(r=>r.id===row.id)||!row.id.startsWith(target.publisher+':component-package:chora-'))continue;
   ensure(row.scope.kind==='domain'&&row.scope.domainId===target.domainId,'清理范围异常');
   const refs=await inspectComponent(api,access,rows,row);
   const key=row.id.split(':').at(-1);
   if(!known.some(r=>r.id===row.id&&r.checksum===row.checksum&&r.instanceId===row.instanceId)||
     !/^chora-(history|editor|workspace)-[a-z0-9-]+$/.test(key)||row.products.length<2||
     !row.products.every(p=>p.ownership==='installed'&&(p.kind==='DOMAIN_COMPONENT_PACKAGE'&&p.id==='domain-package:'+key||
       p.kind==='COMPONENT'&&p.id.startsWith('domain-package:'+key+':'))))refs.push('unmanaged');
   const entry={component:key,refs,deleted:false};
   report.push(entry);
   if(refs.length||!remove)continue;
   ensure(!(await inspectComponent(api,access,rows,row)).length&&same(await stock(api),rows),'清理前引用或库存变化');
   await api(path(row),{method:'DELETE'});
   rows=rows.filter(r=>r.instanceId!==row.instanceId);
   ensure(same(await stock(api),rows),'清理后库存异常');
   entry.deleted=true;
 }
 return report;
}
