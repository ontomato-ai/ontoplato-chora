import {plain} from '../../src/multi/model.mjs';
import {checkPath,neighbors} from '../../src/multi/metric-path.mjs';
import {aggregations} from '../../src/multi/criteria.mjs';
import {h} from 'vue';
import {picker} from './data-choice.mjs';

export function availableSteps(plan,graph,root,path){
 const used=[root,...path.map(step=>step.source)];
 const types=used.map(id=>plan.sources.find(s=>s.id===id)?.type);
 return neighbors(graph,types).flatMap(step=>plan.sources.filter(s=>s.type===step.source&&!used.includes(s.id)&&
   Object.hasOwn(s.display.labels,step.key)).map(source=>({...step,source:source.id})));
}
function edgeFor(previous,step){
 return step.many?{from:previous,to:step.source,left:step.field,right:step.key}:
   {from:step.source,to:previous,left:step.key,right:step.field};
}
const sameEdge=(a,b)=>a.kind==='key'&&['from','to','left','right'].every(key=>a[key]===b[key]);
export function pathOptions(plan,graph,root,metric,maxDepth=4){
 const result=[],queue=[[]];
 for(const prefix of queue){
   if(prefix.length>=maxDepth||queue.length>250)break;
   for(const step of availableSteps(plan,graph,root,prefix)){
     const path=[...prefix,step],source=plan.sources.find(s=>s.id===step.source);
     if(graph.metrics[source.type]?.some(a=>a.name===metric)&&Object.hasOwn(source.display.labels,metric))result.push(path);
     if(queue.length<250)queue.push(path);
   }
 }
 return result;
}
export function invalidPaths(plan,graph){
 return plan.sources.flatMap(source=>(source.display.derived??[]).filter(metric=>metric.kind==='path'&&
   metric.path.some((step,i)=>!availableSteps(plan,graph,source.id,metric.path.slice(0,i)).some(candidate=>
     ['source','field','key','many'].every(k=>candidate[k]===step[k]))))
   .map(metric=>({source,metric})));
}
export function revisePath(plan,sourceId,alias,path,value,operation,graph){
 const next=plain(plan),source=next.sources.find(s=>s.id===sourceId);
 const index=source?.display.derived?.findIndex(d=>d.as===alias&&d.kind==='path')??-1;
 if(index<0||!path.length)throw Error('请选择已绑定的多级指标和完整路径。');
 const old=source.display.derived[index].path;
 const invalid=old.flatMap((step,i)=>availableSteps(plan,graph,sourceId,old.slice(0,i)).some(s=>
   ['source','field','key','many'].every(k=>s[k]===step[k]))?[]:[edgeFor(old[i-1]?.source??sourceId,step)]);
 next.relations=next.relations.filter(r=>!invalid.some(edge=>sameEdge(r,edge)));
 for(const [i,step] of path.entries()){
   const allowed=availableSteps(next,graph,sourceId,path.slice(0,i));
   if(!allowed.some(s=>s.source===step.source&&s.key===step.key&&s.field===step.field&&s.many===step.many))
     throw Error('路径已变化，请选择当前可读关系。');
   const previous=path[i-1]?.source??sourceId;
   const edge=edgeFor(previous,step);
   if(!next.relations.some(r=>r.kind==='key'&&Object.keys(edge).every(k=>r[k]===edge[k])))
     next.relations.push({...edge,kind:'key',direction:'both'});
 }
 const target=next.sources.find(v=>v.id===path.at(-1).source),many=path.some(s=>s.many);
 if(!graph.metrics[target.type]?.some(a=>a.name===value))throw Error('请选择可读数值指标。');
 const derived={kind:'path',field:source.key,source:target.id,path,value,as:alias,...many?{op:operation}:{}};
 checkPath(next,source,derived);
 source.display.derived[index]=derived;
 source.display.labels[alias]=target.display.labels[value]+' · '+(many?aggregations[operation]:'所属对象');
 return next;
}

export function pathEditor({plan,graph,current,write,confirm}){
 const {source,alias,path,value,operation}=current;
 const owner=id=>plan.sources.find(s=>s.id===id);
 const target=owner(path.at(-1)?.source);
 const steps=availableSteps(plan,graph,source,path);
 const recommended=pathOptions(plan,graph,source,current.preferred??value);
 const opts=target?(graph.metrics[target.type]??[]).filter(v=>Object.hasOwn(target.display.labels,v.name)):[];
 const many=path.some(s=>s.many);
 const button=(name,onClick,disabled=false)=>h('button',{type:'button',onClick,disabled},name);
 return h('section',{class:'rc-path', 'aria-label':'调整关系路径'},[
   h('strong',owner(source).display.labels[alias]),
   h('div',{class:'rc-pair'},[source,...path.map(s=>s.source)].map((id,i)=>
     button((i?'→ ':'')+(owner(id).name||id),()=>write({...current,path:path.slice(0,i),value:'',operation:''}),i===path.length))),
   recommended.length?picker({name:'推荐关系路径',label:'推荐关系路径',headers:['业务路径','取值方式'],
     list:()=>recommended.map((steps,i)=>({id:String(i),cells:[[source,...steps.map(s=>s.source)].map(id=>owner(id).name||id).join(' → '),steps.some(s=>s.many)?'需确认聚合':'直接取值']})),
     change:i=>write({...current,path:recommended[i],value:current.preferred??value,operation:''})}):null,
   steps.length?picker({name:'追加关系',label:'追加关系',headers:['业务对象','关系字段','方向'],list:()=>steps.map((s,i)=>({
     id:String(i),cells:[owner(s.source).name||s.source,s.field+' → '+s.key,s.many?'明细':'所属对象']
   })),change:i=>write({...current,path:[...path,steps[i]],value:'',operation:''})}):null,
   target?picker({name:'末端数值',value,label:target.display.labels[value]||'选择末端数值',headers:['可读指标','字段'],
     list:()=>opts.map(a=>({id:a.name,cells:[a.attrDesc||a.name,a.name]})),change:value=>write({...current,value})}):null,
   many?h('label',['汇总方式',h('select',{'aria-label':'汇总方式',value:operation,onChange:e=>write({...current,operation:e.target.value})},
     [h('option',{value:''},'请选择'),...Object.entries(aggregations).map(([key,name])=>h('option',{value:key},name))])]):null,
   button('验证并预览关系',confirm,!path.length||!value||many&&!operation)
 ]);
}
