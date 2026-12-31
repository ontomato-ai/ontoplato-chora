import {neighbors} from '../../src/multi/metric-path.mjs';

// Only reuse a metric already verified and bound to this plan. Never join by label.
export function linkedField(p,field,target,active){
 const chart=p.nodes.find(n=>n.id===target);
 const layers=p.layers.filter(l=>l.map===target&&l.visible!==false&&['Point','Column'].includes(l.type));
 const ids=new Set(chart?[chart.source]:layers.map(l=>l.source));
 if(ids.has(field.source)||!field.numeric)return field;
 const preferred=layers.find(l=>l.id===active)?.source;
 const matches=p.sources.filter(s=>ids.has(s.id)&&(!preferred||preferred===s.id)).flatMap(s=>
   (s.display?.derived??[]).filter(d=>['parentValue','rollup','path'].includes(d.kind)&&d.source===field.source&&d.value===field.key)
    .map(d=>({...field,source:s.id,key:d.as,label:s.display.labels[d.as],linked:true})));
 if(matches.length!==1||field.extra)throw Error('请在目标图层选择已关联指标，或点「关联指标」核对路径与汇总方式。');
 return matches[0];
}

// Breadth-first search. Equal shortest routes remain ambiguous even downstream.
export function suggestions(graph,root){
 const queue=[root],paths=new Map([[root,[]]]),ambiguous=new Set();
 for(const id of queue){
   const path=paths.get(id);
   for(const step of neighbors(graph,[id])){
     const next=step.source;
     if(!paths.has(next)){
       paths.set(next,[...path,step]);queue.push(next);
       if(ambiguous.has(id))ambiguous.add(next);
     }else if(paths.get(next).length===path.length+1)ambiguous.add(next);
   }
 }
 return queue.slice(1).filter(id=>!ambiguous.has(id)&&graph.metrics[id]?.length).map(id=>paths.get(id));
}
