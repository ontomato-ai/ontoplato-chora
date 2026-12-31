export const archiveComponent='domain-package:chora-workspace:ChoraMapEditor';
export const archiveLabel='历史模拟地图 · 只读快照';
export function archiveId(ref){
 const m=/^(draft|board)-([a-f0-9]{32})$/.exec(ref);
 return m?(m[1]==='draft'?'chora-edit-':'chora-board-')+m[2]:null;
}
export function isArchive(p,actor,ref){
 return !!archiveId(ref)&&p?.id===archiveId(ref)&&p.componentId===archiveComponent&&p.visibility==='private'&&
   p.description===archiveLabel&&String(p.ownerId)===actor.id&&String(p.domainId)===actor.domainId&&
   typeof p.config?.historyArchive==='string'&&p.config.historyArchive.length>0&&
   [p.data,p.operations,p.inputs,p.outputs].every(o=>o&&Object.keys(o).length===0);
}
