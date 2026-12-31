import {aggregations} from './criteria.mjs';

// The same verified parent/child metadata drives both the picker and the first question.
export function neighbors(graph,visited){
 const here=visited.at(-1),steps=[];
 for(const r of graph.relations){
   if(r.via||![r.parent.type,r.child.type].includes(here))continue;
   const many=r.parent.type===here;
   const target=many?r.child.type:r.parent.type;
   if(visited.includes(target))continue;
   const parent=graph.sources.find(s=>s.type===r.parent.type);
   const other=graph.sources.find(s=>s.type===target);
   if(!other?.key||!parent?.key||parent.key!==r.parent.field)continue;
   steps.push({source:target,field:many?r.parent.field:r.child.field,key:many?r.child.field:r.parent.field,many});
 }
 return steps;
}
export function checkPath(plan,source,spec){
 const path=spec.path;
 if(!source.key||source.key!==spec.field||source.kind!=='ontology'||!Array.isArray(path)||!path.length||path.at(-1)?.source!==spec.source||
   path.length>=plan.sources.length)throw Error('请检查关联路径和末端对象。');
 const seen=new Set([source.id]);
 let current=source;
 for(const step of path){
   const target=plan.sources.find(s=>s.id===step?.source);
   if(target?.kind!=='ontology'||typeof step.many!=='boolean'||Object.keys(step).some(k=>!['source','field','key','many'].includes(k))||
     seen.has(target.id)||!target.key||!current.key||
     !Object.hasOwn(current.display.labels,step.field)||!Object.hasOwn(target.display.labels,step.key)||
     (step.many?current.key!==step.field:target.key!==step.key)||
     !plan.relations.some(r=>r.kind==='key'&&(step.many?
       r.from===current.id&&r.left===step.field&&r.to===target.id&&r.right===step.key:
       r.to===current.id&&r.right===step.field&&r.from===target.id&&r.left===step.key)))
     throw Error('关联路径重复或主外键不可用，请重新选择。');
   seen.add(target.id);current=target;
 }
 if(!Object.hasOwn(current.display.labels,spec.value)||spec.as===source.key||
    (path.some(s=>s.many)?!Object.hasOwn(aggregations,spec.op):spec.op!==undefined))
   throw Error('请核对可读指标和明细汇总方式。');
}
export function pathReader(plan,source,rows,spec){
 checkPath(plan,source,spec);
 const indexes=spec.path.map(step=>{
   const target=plan.sources.find(s=>s.id===step.source);
   const groups=new Map(),seen=new Set();
   for(const row of rows[step.source]??[]){
     const id=row[target.key],key=row[step.key];
     if(id==null||seen.has(id))throw Error('关联对象主键缺失或重复。');
     seen.add(id);
     if(key==null)continue;
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push(row);
   }
   return groups;
 });
 return row=>{
   let frontier=new Set([row]);
   for(const [i,step] of spec.path.entries()){
     const keys=new Set([...frontier].map(r=>r[step.field]));
     frontier=new Set();
     for(const key of keys)for(const target of indexes[i].get(key)??[])frontier.add(target);
     if(!frontier.size)break;
   }
   return [...frontier];
 };
}
export function pathValue(read,spec){
 return row=>{
   const values=read(row).map(r=>r[spec.value]).filter(v=>v!=null);
   if(!values.length)return null;
   if(!values.every(Number.isFinite))throw Error('关联指标不是有效数值。');
   if(spec.op==='MAX')return values.reduce((a,b)=>Math.max(a,b));
   if(spec.op==='MIN')return values.reduce((a,b)=>Math.min(a,b));
   const sum=values.reduce((a,b)=>a+b,0);
   if(!Number.isFinite(sum))throw Error('汇总超出数值范围。');
   return spec.op==='AVG'?sum/values.length:sum;
 };
}
