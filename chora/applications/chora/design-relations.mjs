import {plain,uid} from '../../src/multi/model.mjs';
import {aggregations} from '../../src/multi/criteria.mjs';
import {pathOptions,revisePath} from './recovery-paths.mjs';

const norm=value=>String(value).normalize('NFKC').replace(/\s/g,'').replace(/(?<=\p{L}\d)\.(?=\d)/gu,'').toLowerCase();
const stem=label=>label.split(/[（(]/)[0];
const caption=label=>[label,stem(label),stem(label.split(' · ').at(-1))];
export function requestedMetrics(text){
 const out=[];
 const re=/([\p{L}\p{N}._·\s-]+?)(?=不低于|不高于|不超过|高于|低于|大于|小于|超过|至少|至多|[<>≤≥])/gu;
 for(const match of text.matchAll(re)){
   const raw=match[1].trim().replace(/^(?:(?:不低于|不高于|不超过|高于|低于|大于|小于|超过|至少|至多)\s*)?[-+]?\d+(?:\.\d+)?\s*(?:且|或|并且|同时)\s*/,'').replace(/^(?:(?:同时|突出|关注|且|或|和)\s*)+/,'');
   if(raw&&!out.includes(raw))out.push(raw);
 }
 return out;
}
export function preparedOptions(plan,root,graph,text){
 const source=plan.sources.find(s=>s.id===root);
 if(!source)throw Error('请选择要搭建的点位来源。');
 const pool=plain(plan);
 for(const item of graph.sources.filter(s=>!pool.sources.some(t=>t.type===s.type))){
   const entry=plain(item);
   if(!/^[a-zA-Z][\w-]*$/.test(entry.id)||pool.sources.some(s=>s.id===entry.id))entry.id=uid('source');
   pool.sources.push(entry);
 }
 const requests=[];
 for(const name of requestedMetrics(text)){
   const key=norm(name);
   if(Object.entries(source.display.labels).some(([field,label])=>[field,...caption(label)].some(v=>norm(v)===key)))continue;
   const options=[];
   for(const target of pool.sources.filter(s=>s.id!==root)){
     for(const a of graph.metrics[target.type]??[]){
       const label=a.attrDesc||target.display.labels[a.name]||a.name;
       if(![a.name,...caption(label),target.type+stem(label)].some(v=>norm(v)===key))continue;
       for(const path of pathOptions(pool,graph,root,a.name).filter(path=>path.at(-1).source===target.id))
         options.push({path,value:a.name,label,target:target.id,many:path.some(s=>s.many)});
     }
   }
   if(!options.length)throw Error('未找到「'+name+'」可读的本体指标。请使用字段或业务名称。');
   requests.push({name,options});
 }
 if(!requests.length)throw Error('请核对条件中的字段、比较方向和数值。');
 return {pool,requests};
}
export function bindRequests(plan,root,graph,decision,choices,text){
 let next=plain(plan);
 const replacements=[];
 for(const [index,req] of decision.requests.entries()){
   const chosen=choices[index],option=req.options[chosen?.index];
   if(!option||option.many&&!Object.hasOwn(aggregations,chosen.operation))throw Error('请确认路径和聚合方式。');
   for(const step of option.path)if(!next.sources.some(s=>s.id===step.source))
     next.sources.push(plain(decision.pool.sources.find(s=>s.id===step.source)));
   const source=next.sources.find(s=>s.id===root);
   const alias=uid('related');
   (source.display.derived??=[]).push({kind:'path',as:alias,path:[]});
   source.display.labels[alias]=option.label;
   next=revisePath(next,root,alias,option.path,option.value,chosen.operation,graph);
   const bound=next.sources.find(s=>s.id===root);
   // Keep the name unique even when the same field is available through multiple paths.
   const label=stem(option.label)+' · '+(option.many?aggregations[chosen.operation]:'所属对象')+' '+(index+1);
   bound.display.labels[alias]=label;
   replacements.push({name:req.name,label});
 }
 for(const r of replacements)text=text.replaceAll(r.name,r.label);
 return {next,text};
}
