import assert from 'node:assert/strict';

export const matches=(row,p)=>row.id===p.manifest.id&&row.version===p.manifest.version&&row.checksum===p.manifest.checksum;

export function transitions(rows,domainId,{items,journal},phase){
 assert(['old','next'].includes(phase));
 assert.equal(journal.domainId,domainId);
 assert.equal(items.length,5);
 assert.equal(journal.products.length,items.length);
 assert.equal(new Set(items.map(item=>item.id)).size,items.length);
 const steps=[];
 for(const [i,item] of items.entries()){
   assert.equal(item.id,journal.products[i].id);
   const selected=rows.filter(r=>r.id===item.id);
   assert.equal(selected.length,1);
   const [from]=selected;
   assert.equal(from.instanceId,journal.products[i].instanceId);
   assert.equal(from.scope.domainId,domainId);
   if(matches(from,item[phase]))continue;
   assert(matches(from,item[phase==='old'?'next':'old']),'检测到其他版本，拒绝覆盖');
   steps.push({from,bytes:item[phase].bytes});
 }
 return phase==='old'?steps.reverse():steps;
}

export function previewSteps(steps,phase,appId){
 // Preflight the old app in install only after restoring its required inputs.
 if(phase==='old'&&steps.length>1)return steps.filter(step=>step.from.id!==appId);
 return steps;
}
