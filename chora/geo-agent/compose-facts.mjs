import {requestedDays,dayOf} from './business-days.mjs';
export function chatReport({layers,status}){
 return {marker:'ChoraComposeReady',核算结果:layers.map(l=>{
   const facts=['原始主记录 '+l.inputRows+' 条','展示 '+l.features+' 条'];
   if(l.matches!==undefined)facts.push('展示记录中命中 '+l.matched+' 条','业务关联 '+l.matches+' 对');
   return {图层:l.type,业务统计:facts.join('，'),地图缓存:'MVT 和 PNG 各 '+l.pairs+' 个',组件:l.components};
 }),status};
}

export function composeLimit(results){
 const attempts=results.map(r=>JSON.stringify(r)??'');
 return attempts.some(r=>r.includes('ChoraComposeReady'))||attempts.filter(r=>r.includes('ChoraComposeRejected')).length>=2;
}

// The title is owned by the user's request, never by an individual source.
export function sourceChoices(question,choices){
 if(!Array.isArray(choices)||!choices.length)throw Error('缺少图层');
 const titles=[...question.normalize('NFKC').matchAll(/《([^《》\n]+)》/g)];
 return choices.map(layer=>{
   if(!Object.hasOwn(layer,'title'))return layer;
   const {title,...source}=layer;
   if(titles.length!==1||titles[0][1].trim()!==title)throw Error('草稿标题与本轮原话不一致');
   return source;
 });
}

// Return a bounded account of selected measures, never a complete business row.
export function extremes(rows,measure,operation){
 const valid=rows.filter(r=>Number.isFinite(r[measure]));
 if(!valid.length)return {missing:rows.length,records:[]};
 const value=valid.reduce((a,r)=>(operation==='MIN'?Math.min:Math.max)(a,r[measure]),valid[0][measure]);
 const records=valid.filter(r=>r[measure]===value);
 return {value,missing:rows.length-valid.length,ties:records.length,records:records.slice(0,3)};
}
function relatedCounts(source,rows){
 const names=Object.entries(source.display.labels).filter(([,label])=>label==='名称');
 const name=names.length===1?names[0][0]:null;
 return ['MIN','MAX'].map(operation=>{
   const {records,...stats}=extremes(rows,'matchCount',operation);
   return {source:source.name,measure:'matchCount',operation,...stats,
     zero:rows.filter(r=>r.matchCount===0).length,
     examples:name?records.map(r=>r[name]).filter(x=>typeof x==='string'&&x.length<=80):[]};
 });
}
export function comparisons(plan,data,question,point,config=[]){
 const output=[];
 for(const [i,source] of plan.sources.entries()){
   const rows=data[source.id],nodes=plan.nodes.filter(n=>n.source===source.id);
   if(config[i]?.join?.op==='radius')output.push(...relatedCounts(source,rows));
   const time=nodes.find(n=>n.component==='ChoraPlayback')?.config.period;
   const cfg=nodes.find(n=>n.component==='ChoraComparativeFormula')?.config;
   if(cfg?.measure&&['MIN','MAX'].includes(cfg.operation)){
     const groups=new Set(rows.map(r=>r[cfg.dimension]).filter(x=>typeof x==='string'&&x.length>1&&question.includes(x)));
     for(const group of [...groups].slice(0,8)){
       const {measure,operation}=cfg;
       const {records,...stats}=extremes(rows.filter(r=>r[cfg.dimension]===group),measure,operation);
       output.push({source:source.name,group,measure,operation,...stats,examples:records.map(r=>({point:point(r,source),time:time?r[time]:undefined}))});
     }
   }
 }
 return output;
}

// Bound the response, not the population used for the denominator.
const groupLimit=8;
export function groupedStats(rows,{dimension,operation='COUNT',measure}){
 if(!dimension||!['COUNT','SUM','AVG','MIN','MAX'].includes(operation)||operation!=='COUNT'&&!measure)return;
 const groups=new Map();
 let missing=0,total=0,negative=false;
 for(const row of rows){
   const group=row[dimension],v=operation==='COUNT'?1:row[measure];
   if(group==null||group===''||!Number.isFinite(v)){missing++;continue}
   const g=groups.get(group)??{group,count:0,sum:0,min:v,max:v};
   g.count++;g.sum+=v;g.min=Math.min(g.min,v);g.max=Math.max(g.max,v);
   groups.set(group,g);total+=v;negative||=v<0;
 }
 if(!groups.size||!Number.isFinite(total))return;
 const additive=['SUM','COUNT'].includes(operation)&&!negative&&total>0;
 const ordered=[...groups.values()].map(g=>{
   const value=({COUNT:g.count,SUM:g.sum,AVG:g.sum/g.count,MIN:g.min,MAX:g.max})[operation];
   return {group:g.group,value,...additive?{percent:Math.round(value/total*10000)/100}:{}};
 }).sort((a,b)=>b.value-a.value);
 const first=ordered[0],last=ordered.at(-1);
 return {dimension,operation,measure,missing,groups:ordered.length,...additive?{total}:{},
   leading:ordered.slice(0,groupLimit),maximumTies:ordered.filter(v=>v.value===first.value).length,
   minimum:last.value,spread:first.value-last.value};
}
export function businessStats(plan,data,config,question=""){
 const output=[];
 for(const [i,source] of plan.sources.entries()){
   const rows=data[source.id],used=new Set();
   output.push(...compareSeries(plan.nodes,rows,source));
   const time=plan.nodes.find(n=>n.source===source.id&&n.component==='ChoraTimeSeries')?.config;
   if(time?.measure&&['MAX','MIN'].includes(time.operation)){
     for(const day of requestedDays(question).slice(0,groupLimit)){
       const daily=rows.filter(row=>dayOf(row[time.dimension])===day);
       const {records,...stats}=extremes(daily,time.measure,time.operation);
       output.push({source:source.name,day,measure:time.measure,operation:time.operation,count:daily.length,...stats,
         examples:records.map(r=>({time:r[time.dimension],x:r[source.x],y:r[source.y]}))});
     }
   }
   for(const n of plan.nodes.filter(n=>n.source===source.id)){
     if(n.component==='ChoraRange'){
       const measure=n.config.measure;
       for(const operation of ['MIN','MAX']){
         const {records,...facts}=extremes(rows,measure,operation);
         output.push({source:source.name,measure,operation,...facts});
       }
     }
     if(!['ChoraCategory','ChoraPie','ChoraBar','ChoraCategoryControl'].includes(n.component))continue;
     const spec=n.config;
     if(spec.measure&&!spec.operation)continue;
     const key=JSON.stringify([spec.dimension,spec.operation??'COUNT',spec.measure]);
     if(used.has(key)||used.size>=3)continue;
     used.add(key);
     const facts=groupedStats(rows,spec);
     if(facts)output.push({source:source.name,...facts});
   }
   const layer=plan.layers.find(l=>l.source===source.id);
   const dim=Object.entries(source.display?.labels??{}).find(([,label])=>label.endsWith('名称'))?.[0];
   if(layer?.measure&&dim&&new Set(rows.map(r=>r[dim])).size===rows.length){
     const facts=groupedStats(rows,{dimension:dim,measure:layer.measure,operation:'MAX'});
     if(facts)output.push({source:source.name,...facts});
   }
   if(config[i]?.join?.op==='nearest'){
     const {records,...stats}=extremes(rows,'distanceM','MAX');
     const label=Object.entries(source.display.labels).find(([,l])=>l==='名称')?.[0];
     output.push({source:source.name,measure:'distanceM',operation:'MAX',...stats,
       examples:records.map(r=>({name:label?r[label]:undefined,targetName:namedEndpoint(plan,data,config[i].join.type,r),nearestX:r.nearestX,nearestY:r.nearestY}))});
   }
 }
 return output;
}

export function namedEndpoint(plan,data,type,row){
 if(row.matchCount!==1||!Number.isFinite(row.nearestX)||!Number.isFinite(row.nearestY))return;
 const target=plan.sources.find(s=>s.type===type&&s.x&&s.y);
 const key=target&&Object.entries(target.display.labels).find(([,label])=>label==='名称')?.[0];
 if(!key)return;
 const hits=data[target.id].filter(r=>r[target.x]===row.nearestX&&r[target.y]===row.nearestY);
 if(hits.length===1&&typeof hits[0][key]==='string')return hits[0][key];
}

function compareSeries(nodes,rows,source){
 const cfg=nodes.find(n=>n.source===source.id&&['ChoraComparativeCategory','ChoraComparativePie'].includes(n.component))?.config;
 if(!cfg)return [];
 const groups=new Map();
 for(const row of rows){
   const value=row[cfg.series];
   if(value==null||value==='')continue;
   if(!groups.has(value))groups.set(value,[]);
   groups.get(value).push(row);
 }
 return [...groups].slice(0,groupLimit).map(([series,list])=>({
   source:source.name,seriesField:cfg.series,series,seriesCount:groups.size,
   ...groupedStats(list,{...cfg,operation:cfg.operation??(cfg.measure?'SUM':'COUNT')})
 }));
}
