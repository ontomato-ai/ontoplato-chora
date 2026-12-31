import {digest,identity,portablePlan} from '../../portable/protocol.mjs';
import {checkedRows} from '../../src/multi/data.mjs';
import {relationErrors,shape} from '../../src/multi/model.mjs';
import {validateSelection} from '../../geo-agent/selection.mjs';

import {archiveComponent,archiveLabel,archiveId,isArchive} from './archive-identity.mjs';
export {archiveComponent,archiveLabel,archiveId,isArchive};
export async function decodeArchive(p,actor,ref){
 if(!isArchive(p,actor,ref))throw Error('历史地图归属或绑定不匹配。');
 const {payload,sha256}=JSON.parse(p.config.historyArchive);
 if(typeof payload!=='string'||await digest(payload)!==sha256)throw Error('历史地图快照校验失败。');
 const item=JSON.parse(payload);
 if(item.schema!==1||item.ref!==ref||item.owner!==actor.id||item.domain!==actor.domainId||
   !Number.isSafeInteger(item.revision)||item.revision<1||await digest(item.definition)!==item.hash)
   throw Error('历史地图版本或定义不匹配。');
 const plan=portablePlan(JSON.parse(item.definition)),data=Object.create(null);
 if(plan.analysisRecipe||!plan.sources.length||Object.keys(item.rows).length!==plan.sources.length)
   throw Error('历史地图来源不完整。');
 for(const s of plan.sources){
   const rows=checkedRows(item.rows[s.id],s);
   if(s.kind!=='ontology'||!rows.length||rows.some(r=>!shape(r,s)))throw Error('历史地图坐标或范围无效。');
   data[s.id]=rows;
 }
 if(relationErrors(plan,data).length)throw Error('历史地图关联数据不匹配。');
 validateSelection({...plan,nodes:plan.nodes.filter(n=>!n.config.related)},plan,data);
 return {plan,data,revision:item.revision};
}

// Reuse only this render's first projection read. All later permission checks stay live.
export async function archiveEntry(api,ref){
 const id=archiveId(ref);
 if(!id)return {api};
 const path='/api/product-projections/'+id;
 const result=await api(path);
 if(result.projection?.componentId===archiveComponent)
   return {archive:await decodeArchive(result.projection,await identity(api),ref)};
 let pending=true;
 return {api:async(url,options)=>{
   if(pending&&url===path&&(!options?.method||options.method==='GET')){
     pending=false;
     return result;
   }
   return api(url,options);
 }};
}
