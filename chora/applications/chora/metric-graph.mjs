import {neighbors,checkPath} from '../../src/multi/metric-path.mjs';
import {aggregations} from '../../src/multi/criteria.mjs';
import {plain} from '../../src/multi/model.mjs';

export function connect(plan,id,graph,steps,value,op,order){
 const p=plain(plan),layer=p.layers.find(l=>l.id===id);
 const root=p.sources.find(s=>s.id===layer.source);
 if(p.analysisRecipe||!steps.length)throw Error('请从本体点位地图选择关联。');
 let current=root;
 const visited=[root.type],path=[];
 for(const step of steps){
   const next=neighbors(graph,visited).find(n=>n.source===step.source);
   if(!next)throw Error('未找到唯一可读关联。');
   visited.push(next.source);
   const found=p.sources.filter(s=>s.type===next.source);
   if(found.length>1)throw Error('地图有多个同类型来源，请先明确来源。');
   const target=found[0]??plain(graph.sources.find(s=>s.type===next.source));
   if(!found.length){
     while(p.sources.some(s=>s.id===target.id))target.id+='_';
     p.sources.push(target);
   }
   path.push({...next,source:target.id});
   const [from,to,left,right]=next.many?[current.id,target.id,next.field,next.key]:[target.id,current.id,next.key,next.field];
   if(!p.relations.some(r=>r.from===from&&r.to===to&&r.left===left&&r.right===right&&r.kind==='key'))
     p.relations.push({from,to,left,right,kind:'key',direction:'both'});
   current=target;
 }
 if(!graph.metrics[current.type].some(a=>a.name===value))throw Error('请选择可读数值。');
 const many=path.some(n=>n.many);
 let as='linked_metric';
 while(Object.hasOwn(root.display.labels,as))as+='_';
 const d={kind:'path',path,field:root.key,source:current.id,value,as,...many?{op}:{}};
 checkPath(p,root,d);
 (root.display.derived??=[]).push(d);
 root.display.labels[as]=current.name+' · '+(many?aggregations[op]:'')+current.display.labels[value];
 const focus=layer.metricFocus,criteria=[...focus?.criteria??[],{field:as,order}];
 if(criteria.length>4||typeof focus?.logic==='object')throw Error('请先简化已有分组或减少条件，再加入关联指标。');
 layer.metricFocus={field:criteria[0].field,order:criteria[0].order,criteria,theme:focus?.theme??'blue',...focus?.logic?{logic:focus.logic}:{}};
 return p;
}
