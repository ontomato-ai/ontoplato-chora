import {styleColors,defaults} from './style-values.mjs';
import {formatCardNumber} from './widget-values.mjs';

// Overlapping measures cannot identify a unique record. Keep all matching visible source keys.
export function scatterSelection(rows,key,{x,y},pair,previous){
  if(!key||!Array.isArray(pair)||pair.length!==2||!pair.every(Number.isFinite))return;
  const values=rows.filter(r=>r[x]===pair[0]&&r[y]===pair[1]).map(r=>r[key]);
  if(!values.length||values.some(v=>v==null))return;
  if(previous?.field===key&&previous.values?.length===values.length){
    const selected=new Set(previous.values);
    if(values.every(v=>selected.has(v)))return null;
  }
  return {field:key,values};
}

// Metric rows for comparisons carry one value per series and category.
export function chartProperties(kind,metric,cfg,selected,choose){
  const columns=new Set(metric.columns.map(c=>c.key));
  const keys=kind==='ScatterPlot'?[cfg.x,cfg.y]:[cfg.dimension,cfg.measure];
  if(['ComparativePie','ComparativeCategory'].includes(kind))keys.push(cfg.series);
  if(keys.some(k=>!columns.has(k)))throw Error('请检查指标列绑定');
  if(!metric.rows.length)throw Error('当前没有记录');
  if(kind==='ScatterPlot'){
    const data=metric.rows.map(r=>[r[cfg.x],r[cfg.y]]);
    if(data.some(pair=>!pair.every(Number.isFinite)))throw Error('散点坐标必须为有限数值');
    return {data,animation:false};
  }
  const groups=new Map();
  for(const row of metric.rows){
    const name=row[cfg.dimension],value=row[cfg.measure],series=keys.length===3?row[cfg.series]:'';
    if(typeof name!=='string'||typeof series!=='string'||!Number.isFinite(value))throw Error('请提供分类文本和有限数值');
    if(kind==='ComparativePie'&&value<0)throw Error('饼图数值须为非负数');
    if(!groups.has(series))groups.set(series,new Map());
    const group=groups.get(series);
    if(group.has(name))throw Error('每组的分类必须唯一，请先汇总指标');
    group.set(name,value);
  }
  const first=groups.values().next().value;
  const labels=[...first.keys()];
  if(kind==='Bar')return {xAxisData:labels,yAxisData:[...first.values()],animation:false,filterable:true,
    selectedBars:labels.flatMap((label,i)=>selected.includes(label)?[i]:[]),onSelectedBarsChange:indices=>choose(indices.map(i=>labels[i]))};
  if(kind==='ComparativeFormula')return {formatter:formatCardNumber,data:labels.map(label=>({label,value:first.get(label)})),animated:false};
  const data=[...groups.values()].map(group=>{
    if(group.size!==labels.length||labels.some(name=>!group.has(name)))throw Error('比较组须提供相同分类，缺失值请在指标中处理');
    return labels.map(name=>({name,value:group.get(name)}));
  });
  // CARTO's three default swatches leave subsequent progress bars without a color.
  const palette=styleColors(cfg.palette??defaults.palette,data.length);
  const colors=data.map((_,i)=>palette[i%palette.length]);
  return {data,...kind==='ComparativeCategory'?{colors}:{},names:[...groups.keys()],animation:false,selectedCategories:selected,
    ...(kind==='ComparativePie'?{onCategorySelected:choose}:{onSelectedCategoriesChange:choose})};
}

// CARTO reuses the inner radius for every series after the first.
// Keep the original dimension as the selection key in every small multiple.
export function pieGroups(props){
  return props.names.map((name,i)=>({...props,names:[name],data:[props.data[i]],height:'144px'}));
}
