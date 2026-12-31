import {emptyPlan,validId} from '../../src/multi/model.mjs';
import {compareRows} from '../../src/multi/attention.mjs';
import {businessPlan} from '../../portable/business-focus.mjs';
import {designIntent} from './field-design.mjs';
import {bindRequests,preparedOptions,requestedMetrics} from './design-relations.mjs';

const fold=value=>value.normalize('NFKC').toLowerCase().replace(/\s|(?<=\p{L}\d)\.(?=\d)/gu,'');
const caption=value=>value.split(/[（(，,]/)[0];
const names=metric=>[metric.name,caption(metric.attrDesc||metric.name)];

function normalizedRequest(question,graph){
 const candidates=Object.values(graph.metrics).flat().flatMap(names).filter(Boolean);
 let text=question;
 for(const term of requestedMetrics(question)){
   const match=candidates.filter(n=>fold(term).endsWith(fold(n))).sort((a,b)=>b.length-a.length)[0];
   if(!match)throw Error('未找到「'+term+'」，请核对业务指标名称。');
   // Preserve the comparison and unit. Use the catalogue name only for binding.
   const suffix=[...term].findIndex((_,i)=>fold(term.slice(i))===fold(match));
   if(suffix<0)throw Error('请核对指标名称。');
   const prefix=term.slice(0,suffix);
   text=text.replace(term,prefix?prefix.replace(/且$|或$/,'')+'，'+match:match);
 }
 return text;
}

export function initialChoices(question,graph){
 const cleaned=normalizedRequest(question.replace(/(?:并|和|、)?(?:生成|展示|做出|画出)?(?:排名|图表|榜单)/g,''),graph);
 const roots=[];
 for(const source of graph.sources.filter(s=>s.x&&s.y&&validId(s.id))){
   const subject=source.name?.split(/[，,]/)[0].trim().slice(0,32);
   const p=emptyPlan(subject?subject+'地图':'指标地图');
   p.sources=[source];
   p.maps[0].source=source.id;
   const label=Object.keys(source.display.labels).find(k=>/^(?:name|名称|站点名称)$/i.test(k)||source.display.labels[k]==='名称');
   p.layers=[{id:'points',name:subject||'点位分布',source:source.id,map:'map',type:'Point',...label?{label,infoTitle:label}:{}}];
   try{
     const decision=preparedOptions(p,source.id,graph,cleaned);
     for(const req of decision.requests)req.options=req.options.sort((a,b)=>a.path.length-b.path.length).slice(0,25);
     roots.push({source,plan:p,decision});
   }catch(error){if(!/未找到|请核对条件/.test(error.message))throw error}
 }
 if(!roots.length)throw Error('当前可读本体里没有同时满足这些指标的位置对象与关系。');
 const target=question.match(/(?:一张|一份|一幅)([^，。，]{2,30}?)地图/)?.[1];
 const matched=target?roots.filter(r=>fold(r.source.name).includes(fold(target))):[];
 return {text:cleaned,roots:matched.length?matched:roots};
}

export async function initialPreview(root,graph,text,question,choices,read){
 const {next,text:bound}=bindRequests(root.plan,root.source.id,graph,root.decision,choices,text);
 const {data}=await read(next);
 const source=next.sources[0],rows=data[source.id]??[];
 const field=source.display.derived[0].as;
 const intent=designIntent({p:next,active:{value:'points'},data:{value:data}},
   {source:source.id,key:field,label:source.display.labels[field],numeric:true},bound);
 if(!intent.criteria?.length)throw Error('请核对输入的指标、汇总方式和比较条件。');
 const {valid,hits}=compareRows(rows,intent.criteria,intent.logic);
 const plan=businessPlan(next,{...intent,text:question}).next;
 return {plan,data,total:rows.length,valid:valid.length,matched:hits.length,
   subject:{type:source.type,key:source.key,id:source.id,label:next.layers[0].label},
   hitObjects:hits.map(row=>({key:row[source.key],label:row[next.layers[0].label]??row[source.key]})),
   statistics:intent.criteria.map(c=>{
     const values=rows.map(row=>row[c.field]).filter(Number.isFinite);
     return {label:source.display.labels[c.field],count:values.length,low:values.reduce((a,b)=>Math.min(a,b),Infinity),
       high:values.reduce((a,b)=>Math.max(a,b),-Infinity)};
   })};
}
