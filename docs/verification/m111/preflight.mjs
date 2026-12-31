import {domain} from '../m15/local.mjs';
import {validate,state,select} from '../../../chora/plugin/plan.mjs';
import assert from 'node:assert/strict';
export async function inspect(side){
 const {api,domainId}=await domain(side);
 const catalog=await api('/api/market/bundles/catalog.json');
 validate(catalog,domainId);
 const rows=(await api('/api/market/installations')).installations;
 const release=state(catalog,rows);
 assert(release);
 for(const row of select(rows,release)){
   try{
   const result=await api('/api/market/installations/'+encodeURIComponent(row.instanceId)+'/uninstall-preflight',{method:'POST'});
   assert.equal(result.installation.instanceId,row.instanceId);
   console.log(row.id,result.issues.map(x=>x.code),result.impacts?.map(x=>x.code));
   }catch(e){
     if(e.status!==403||e.code!=='OBJECT_FORBIDDEN')throw e;
     console.log(row.id,e.status,e.code);
   }
 }
}
await inspect(process.argv[2]);
