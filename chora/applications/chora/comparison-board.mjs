import {comparisonName} from './comparison-name.mjs';
import {emptyPlan,plain} from '../../src/multi/model.mjs';
import {comparisonReason,comparisonStatus} from '../../src/multi/scheme-comparison.mjs';

export function comparisonBoard(results,schemes,sync){
 const subjects=results.map(({plan,subject})=>plan.sources.find(s=>s.id===subject.id));
 const plan=emptyPlan(comparisonName(subjects));
 plan.maps=[];
 const data={};
 results.forEach((result,i)=>{
   const x=plain(result.plan),prefix=i?'right_':'left_',rename=id=>prefix+id;
   const root=x.sources.find(s=>s.id===result.subject.id),map=x.maps[0],point=x.layers.find(l=>l.id==='points');
   const side='方案 '+schemes[i].number;
   plan.maps.push({...map,id:rename(map.id),name:side,source:rename(map.source??root.id),syncGroup:sync?'schemeComparison':undefined});
   for(const s of x.sources){
     data[rename(s.id)]=result.data[s.id];
     s.id=rename(s.id);
     for(const d of s.display.derived??[]){
       d.source=rename(d.source);
       d.path=d.path.map(step=>({...step,source:rename(step.source)}));
     }
     plan.sources.push(s);
   }
   root.display.labels[comparisonStatus]='命中范围';
   root.display.labels[comparisonReason]='命中依据';
   for(const r of x.relations)plan.relations.push({...r,from:rename(r.from),to:rename(r.to)});
   const pointId=rename(point.id),source=root.id,field=point.label??root.key;
   const metricFields=point.metricFocus.criteria.map(c=>({field:c.field,label:root.display.labels[c.field]}));
   const infoFields=JSON.stringify([...metricFields,{field:comparisonReason,label:'命中依据'}]);
   plan.layers.push({...point,id:pointId,map:rename(map.id),source,name:side+' · 对象',infoFields});
   plan.layers.push({id:rename('exclusive'),map:rename(map.id),source,name:side+' · 独有命中',type:'Point',
     color:i?'#b94b10':'#1769bf',stroke:'#ffffff',size:10,where:comparisonStatus,equals:'仅本侧命中',click:false,infoHover:'off'});
   const widgets=x.nodes.map(n=>({...n,id:rename(n.id),name:side+' · '+n.name,source,conditionLayer:pointId}));
   const filter={id:rename('search'),source,name:side+' · 对象筛选',component:'ChoraTextControl',side:'top',config:{dimension:field}};
   const table={id:rename('explain'),source,name:side+' · 命中依据',component:'ChoraTable',side:'bottom',config:{
     targetLayer:pointId,rowKey:root.key,displayColumns:JSON.stringify([field,comparisonStatus,comparisonReason])}};
   plan.nodes.push(filter,...widgets,table);
 });
 plan.schemeComparison={sides:['left_points','right_points'],sync};
 for(const prefix of ['left_','right_']){
   const targets=[...plan.layers,...plan.nodes].filter(x=>x.id.startsWith(prefix)).map(x=>x.id);
   for(const id of [prefix+'search',prefix+'points',prefix+'explain',...plan.nodes.filter(n=>n.id.startsWith(prefix)&&n.component==='ChoraBar').map(n=>n.id)])
     plan.filterBindings.push({from:id,scope:'targets',targets});
 }
 return {plan,data};
}
