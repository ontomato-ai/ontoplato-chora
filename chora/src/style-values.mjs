import {Bold,Prism,Safe,Sunset,TealRose} from '../vendor/cartocolor/carto.mjs';

export const scales={Bold,Prism,Safe,Sunset,TealRose};
export const chartKinds={Pie:'饼图',Bar:'柱状图',Category:'分类列表'};
export const mapKinds={points:'点位',heat:'热力',grid:'四边形网格 · Quadbin',hex:'六边形网格 · H3',column:'三维柱状',arcs:'飞线',regions:'区域设色'};
export const backgrounds={local:'浅色',positron:'Positron 配色',dark:'Dark Matter 配色',voyager:'Voyager 配色'};
export const defaults={chartKind:'Pie',mapKind:'points',palette:'Bold',background:'local'};
export const ranges={speed:['飞线速度',0.25,4,0.25,1],width:['飞线宽度',1,12,1,5],height:['飞线弧高',0,2,0.05,0.55],scale:['柱高倍率',0.25,3,0.25,1],depth:['网格高度',0,500,25,0]};
export const effects=Object.fromEntries(Object.entries(ranges).map(([k,v])=>[k,v[4]]));
// Preserve the existing effect-overlay display scale (Web Mercator, 512 px tiles).
export function columnDimensions(latitude,zoom,maximum){
  const meters=40075017*Math.cos(latitude*Math.PI/180)/(512*2**zoom);
  return {radius:8*meters,height:95*meters/(maximum||1)};
}
export const customPattern=/^#[\da-f]{6},#[\da-f]{6},#[\da-f]{6}$/i;
export function styleColors(name,count){
  if(typeof name==='string'&&customPattern.test(name)){
    const [a,b,c]=name.split(',');
    return [a,mix(a,b),b,mix(b,c),c];
  }
  if(!Object.hasOwn(scales,name))throw Error('未知的 CARTO 色板');
  const palette=scales[name];
  const max=Math.max(...Object.keys(palette).map(Number).filter(Number.isFinite));
  const colors=palette[Math.min(max,Math.max(3,count))];
  return name==='Sunset'||name==='TealRose'?colors:colors.slice(0,-1);
}
function mix(a,b){
  return '#'+[1,3,5].map(i=>Math.round((parseInt(a.slice(i,i+2),16)+parseInt(b.slice(i,i+2),16))/2).toString(16).padStart(2,'0')).join('');
}
export function objectColors(name,rows,key,measure,byValue=false){
  const colors=styleColors(name,rows.length);
  const numeric=(byValue||!['Bold','Prism','Safe'].includes(name))&&measure&&rows.every(r=>Number.isFinite(r[measure]));
  let lo=Infinity,hi=-Infinity;
  if(numeric)for(const r of rows){lo=Math.min(lo,r[measure]);hi=Math.max(hi,r[measure])}
  if(name==='TealRose'&&lo<0&&hi>0){hi=Math.max(-lo,hi);lo=-hi}
  return new Map(rows.map((r,i)=>{
    const n=numeric?Math.round((hi===lo?0.5:(r[measure]-lo)/(hi-lo))*(colors.length-1)):i%colors.length;
    return [String(r[key]),colors[n]];
  }));
}
export function readEffects(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('效果参数无效');
  for(const [key,v] of Object.entries(input)){
    const range=Object.hasOwn(ranges,key)&&ranges[key];
    if(!range||!Number.isFinite(v)||v<range[1]||v>range[2])throw Error('效果参数超出范围');
  }
  return {...effects,...input};
}
export function parseDisplay(raw){
  const {chartKind,mapKind,palette,background,options}=JSON.parse(raw);
  if(!Object.hasOwn(chartKinds,chartKind)||!Object.hasOwn(mapKinds,mapKind)||!Object.hasOwn(backgrounds,background)||typeof palette!=='string')throw Error('样式名称无效');
  styleColors(palette,5);
  return {chartKind,mapKind,palette,background,options:readEffects(options)};
}
