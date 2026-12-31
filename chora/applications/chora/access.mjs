import {isArchive} from './archive-identity.mjs';
import {identity} from '../../portable/current-user.mjs';
import {canAnalyze} from './maps.mjs';
import {virtualComparisonField} from '../../src/multi/scheme-comparison.mjs';

// Checked against portable/protocol.mjs in access.test.mjs without loading the editor in history.
import {viewerId as publishedViewerId,domainViewer} from '../../portable/viewer-id.mjs';
export {publishedViewerId};
// Consult the same projection as openLive. A delivery URL or a cached catalogue is not a grant.
export async function mapAccess(api,ref,components){
 if(components&&Object.hasOwn(components,'published-map')&&components['published-map']!==domainViewer)
   throw Error('正式地图查看器绑定不一致。');
 const match=/^(live|board)-([a-f0-9]{32})$/.exec(ref);
 if(!match)throw Error('正式地图编号无效。');
 const id=match[1]==='board'?'chora-board-'+match[2]:'chora-map-'+match[2]+'-live';
 const denied={view:false,analysis:false,owner:false};
 try{
   const [{projection},actor]=await Promise.all([api('/api/product-projections/'+id),identity(api)]);
   if(isArchive(projection,actor,ref))return {view:true,analysis:true,owner:true};
   if(projection?.id!==id||String(projection.domainId)!==actor.domainId||projection.componentId!==publishedViewerId)return denied;
   const owner=String(projection.ownerId)===actor.id;
   if(!owner&&projection.config?.definition){
     const view=JSON.parse(projection.config.definition);
     const plan=view.analysisRecipe?.base??view;
     const sources=plan.sources;
     const classNames=[...new Set(sources.map(s=>s.type))];
     if(classNames.length){
       const reply=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames}});
       const classes=(reply.data??reply).classes;
       for(const s of sources){
         const fields=new Set(classes.find(c=>c.className===s.type)?.attrs?.map(a=>a.name));
         const derived=new Set((s.display.derived??[]).map(d=>d.as));
         if(!fields.has(s.key)||!Object.keys(s.display.labels).every(k=>
           fields.has(k)||derived.has(k)||virtualComparisonField(plan,s,k)))return denied;
       }
     }
   }
   return {view:true,analysis:owner||await canAnalyze(api,ref),owner};
 }catch(error){
   if([401,403,404].includes(error.status??error.http))return denied;
   throw error;
 }
}
