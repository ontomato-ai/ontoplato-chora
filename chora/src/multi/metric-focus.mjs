import {validGroup} from './condition-groups.mjs';
import {validCondition} from './criteria.mjs';
// Field names are always validated against the bound source. Only explicitly configured thresholds are persisted.
export const gradients={
 ember:['#5294be','#ffac54','#ff5747'],
 blue:['#8facc3','#367fd6','#c63452'],
 jade:['#8cabb8','#1b957e','#bd490c']
};
export function checkFocus(layer,source){
 const f=layer.metricFocus;
 if(f===undefined)return;
 if(f?.criteria!==undefined){
   const cs=f.criteria;
   if(!Array.isArray(cs)||cs.length<1||cs.length>4||cs.some(c=>!c||typeof c.field!=='string'||
     !Object.hasOwn(source?.display?.labels??{},c.field)||[source.key,source.x,source.y].includes(c.field)||
     !validCondition(c))||
     new Set(cs.map(c=>c.field+':'+c.order)).size!==cs.length||cs[0].field!==f.field||cs[0].order!==f.order)
     throw Error('请核对重点指标和比较方向。');
 }
 if('logic' in Object(f)&&(!f.criteria||f.logic!=='any'&&!validGroup(f.logic,f.criteria.length)))throw Error('判断方式无效');
 if(layer.type!=='Point'||!f||typeof f!=='object'||Object.keys(f).some(k=>!['field','order','theme','criteria','logic'].includes(k))||
    !['high','low'].includes(f.order)||typeof f.theme!=='string'||!Object.hasOwn(gradients,f.theme)||
    typeof f.field!=='string'||!Object.hasOwn(source?.display?.labels??{},f.field))
   throw Error('重点展示需要已绑定的点位数值、比较方向和有效配色。');
}
export function metricRange(rows,focus){
 let min=Infinity,max=-Infinity,count=0;
 for(const row of rows){
   const value=row[focus.field];
   if(!Number.isFinite(value))continue;
   min=Math.min(min,value);max=Math.max(max,value);count++;
 }
 if(!count)return null;
 const extreme=focus.order==='high'?max:min;
 const winners=rows.filter(r=>r[focus.field]===extreme);
 const fraction=row=>{
   const value=row[focus.field];
   if(!Number.isFinite(value))return null;
   if(max===min)return 0.5;
   return (focus.order==='high'?value-min:max-value)/(max-min);
 };
 return {min,max,count,extreme,winners,fraction};
}
export function metricPaint(row,focus,range){
 const t=range?.fraction(row);
 if(t==null)return {size:5,color:'#9ca3af'};
 const colors=gradients[focus.theme];
 const start=t<0.5?0:1;
 const mix=t*2-start;
 const color='#'+[1,3,5].map(i=>{
   const part=v=>parseInt(v.slice(i,i+2),16);
   return Math.round(part(colors[start])*(1-mix)+part(colors[start+1])*mix).toString(16).padStart(2,'0');
 }).join('');
 return {size:6+11*t,color};
}
