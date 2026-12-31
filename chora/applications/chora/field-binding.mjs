import {canonical} from '../../src/multi/contract.mjs';
import {plain,nameOf} from '../../src/multi/model.mjs';
import {portablePlan} from '../../portable/protocol.mjs';

// Eight equal-width buckets for the compact preview. Do not aggregate samples.
export function distribution(rows,key){
 const counts=new Map();
 let count=0,mean=0,min=Infinity,max=-Infinity,numeric=true;
 for(const row of rows){
   const v=row[key];
   if(v==null||v===''||typeof v==='number'&&!Number.isFinite(v))continue;
   if(!['number','boolean','string'].includes(typeof v))continue;
   count++;counts.set(v,(counts.get(v)??0)+1);
   if(typeof v!=='number'){numeric=false;continue}
   min=Math.min(min,v);max=Math.max(max,v);mean=mean*(count-1)/count+v/count;
 }
 const result={count,missing:rows.length-count,distinct:counts.size};
 if(!count)return result;
 if(!numeric)return {...result,top:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5)};
 const bins=Array(max===min?1:8).fill(0);
 const step=(max-min)/bins.length;
 for(const [v,n] of counts){
   const i=step?Math.min(bins.length-1,Math.floor((v-min)/step)):0;
   bins[i]+=n;
 }
 return {...result,min,max,mean,bins};
}

const supported=new Set(['ChoraBar','ChoraPie','ChoraCategory','ChoraFormula','ChoraHistogram']);
export function bindingTarget(plan,field,target,active,locked){
 const src=plan.sources.find(v=>v.id===field.source);
 if(!src||!Object.hasOwn(src.display?.labels??{},field.key))throw Error('字段不可用，请重新选取。');
 if(plan.analysisRecipe)throw Error('当前分析结果需要保留计算口径，请从本体地图调整。');
 const chart=plan.nodes.find(v=>v.id===target);
 if(chart){
   if(src.id!==chart.source)throw Error('来源不同，请先建立本体关联。');
   const kind=canonical(nameOf(chart.component));
   if(!supported.has(kind)||chart.config.related)throw Error('请拖到普通柱状图、饼图、排行、直方图或数字指标。');
   if(!field.numeric&&(!['ChoraBar','ChoraPie','ChoraCategory'].includes(kind)||chart.config.initialValue!=null))
     throw Error('此组件只接受数值指标。');
   return {chart,kind};
 }
 if(!plan.maps.some(m=>m.id===target))throw Error('请拖到地图或图表。');
 const layers=plan.layers.filter(l=>l.map===target&&l.source===field.source&&l.visible!==false);
 const choose=list=>list.find(l=>l.id===active)??(list.length===1?list[0]:null);
 const columns=layers.filter(l=>l.type==='Column');
 const layer=choose(field.numeric&&columns.length?columns:layers.filter(l=>l.type==='Point'||l.type==='Column'));
 if(!layer)throw Error('请先选中该地图中同一来源的点位或柱状图层。');
 if(locked?.has(layer.id))throw Error('图层已锁定，请先解锁。');
 return {layer};
}
export function fieldPlan(plan,field,target,active,locked,newId){
 const p=plain(plan);
 const {layer,chart,kind}=bindingTarget(p,field,target,active,locked);
 const {key,label,numeric,extra}=field;
 const source=p.sources.find(v=>v.id===field.source);
 if(extra&&(!numeric||extra.source!==field.source||extra.key===key||!Object.hasOwn(source.display.labels,extra.key)))
   throw Error('请选择同一来源的另一个字段。');
 if(extra&&chart){
   if(!['ChoraBar','ChoraPie','ChoraCategory'].includes(kind)||chart.config.initialValue!=null)throw Error('请选择普通分类图表。');
   if(extra.numeric){
     if(p.links.some(l=>Object.values(l).includes(chart.id)))throw Error('请先核对图表连线。');
     chart.component='ChoraScatterPlot';chart.config={x:key,y:extra.key};
     chart.name=label+' × '+extra.label;
     return {next:portablePlan(p),chart:chart.id};
   }
   chart.config.dimension=extra.key;
 }
 if(extra&&field.style==='Heatmap')throw Error('热力图只使用一个指标。');
 if(chart){
   const c=chart.config;
   if(!numeric)c.dimension=key;
   else{
     c.measure=key;
     if(kind!=='ChoraHistogram'&&(!c.operation||c.operation==='COUNT'))c.operation='SUM';
   }
   const labels=p.sources.find(s=>s.id===chart.source).display.labels;
   const op={SUM:'合计',AVG:'平均值',MIN:'最小值',MAX:'最大值',DISTINCT:'去重数'};
   chart.name=[c.dimension&&labels[c.dimension],c.measure?labels[c.measure]+(op[c.operation]??''):'数量'].filter(Boolean).join(' · ');
   return {next:portablePlan(p),chart:chart.id};
 }
 if(numeric&&field.style&&field.style!=='Column'){
   const heat=field.style==='Heatmap';
   const added={id:newId,map:target,source:field.source,type:heat?'Heatmap':'Point',palette:'Sunset',measure:key,name:label};
   for(const k of ['x','y','key','where','equals','distanceBand','geometry','infoTitle','infoFields'])
     if(k in layer)added[k]=layer[k];
   if(field.style==='Bubble'){
     if(!(field.max>0))throw Error('气泡需要正数。');
     added.sized=true;added.size=18/Math.sqrt(field.max);
   }
   if(extra)added.label=extra.key;
   p.layers.push(added);
   return {next:portablePlan(p),layer:newId};
 }
 let result=layer;
 if(!numeric)layer.label=key;
 else{
   if(layer.type==='Point'){
     result={id:newId,map:target,source:field.source,type:'Column',autoScale:true,palette:'Sunset'};
     for(const k of ['x','y','key','where','equals','distanceBand','geometry','infoTitle','infoFields'])
       if(k in layer)result[k]=layer[k];
     p.layers.push(result);
   }
   result.measure=key;result.name=label;
   if(extra)result.label=extra.key;
   const map=p.maps.find(m=>m.id===target);
   if(!map.pitch&&!map.keepCamera)map.pitch=45;
 }
 return {next:portablePlan(p),layer:result.id};
}
