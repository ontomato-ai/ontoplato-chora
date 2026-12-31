import {pathReader,pathValue} from './metric-path.mjs';
import {relatedMetric} from './related-metric.mjs';
import {beijingTime} from '../beijing-time.mjs';

const text=value=>typeof value==='string'&&value.trim().length>0;
const labels=value=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.values(value).every(text);
export function checkDisplay(display){
  if(display===undefined)return;
  if(!display||typeof display!=='object'||Array.isArray(display)||
    Object.keys(display).some(key=>!['labels','summary','derived'].includes(key))||
    ['labels','summary'].some(key=>key in display&&!labels(display[key]))||
    !Array.isArray(display.derived??[]))throw Error('来源展示配置无效');
  const names=new Set();
  for(const item of display.derived??[]){
    if(!item||!text(item.as)||!text(item.field)||names.has(item.as)||Object.hasOwn(Object.prototype,item.as))
      throw Error('派生列名称重复或无效');
    names.add(item.as);
    if(item.kind==='path'&&Array.isArray(item.path)&&[item.source,item.value].every(text)&&
       Object.keys(item).every(k=>['kind','as','field','value','source','op','path'].includes(k)))continue;
    if(item.kind==='hour')continue;
    if(item.kind==='label'&&labels(item.values))continue;
    if(['parentValue','rollup'].includes(item.kind)&&[item.source,item.key,item.value].every(text)&&
       (item.kind==='rollup'?['AVG','MAX','MIN','SUM'].includes(item.op):item.op===undefined)&&
       Object.keys(item).every(k=>['kind','field','key','as','source','value','op'].includes(k)))continue;
    if(item.kind==='lookup'&&[item.source,item.key,item.value].every(text))continue;
    throw Error('派生列映射无效');
  }
}
export const beijingHour=value=>{
  const time=beijingTime(value);
  return time?time.slice(0,13).replace(' ','T')+':00:00+08:00':null;
};
function lookup(plan,source,rows,spec){
  const other=plan.sources.find(s=>s.id===spec.source);
  if(!other||!plan.relations.some(r=>r.kind==='key'&&(
    r.from===other.id&&r.left===spec.key&&r.to===source.id&&r.right===spec.field||
    r.direction==='both'&&r.to===other.id&&r.right===spec.key&&r.from===source.id&&r.left===spec.field
  )))return null;
  const values=new Map(),seen=new Set();
  for(const row of rows[other.id]??[]){
    const id=row[spec.key];
    if(id==null||seen.has(id))return null;
    seen.add(id);
    if(Object.hasOwn(row,spec.value))values.set(id,row[spec.value]);
  }
  return values.size?key=>values.get(key)??null:null;
}
export function projectColumns(plan,rows){
  const result={};
  for(const source of plan.sources){
    const list=rows[source.id]??[];
    const transforms=(source.display?.derived??[]).map(spec=>{
      if(spec.kind==='path')return {...spec,read:pathValue(pathReader(plan,source,rows,spec),spec)};
      const convert=['rollup','parentValue'].includes(spec.kind)?relatedMetric(plan,source,rows,spec):spec.kind==='lookup'?lookup(plan,source,rows,spec):
        spec.kind==='hour'?beijingHour:value=>Object.hasOwn(spec.values,value)?spec.values[value]:value;
      return {...spec,convert};
    });
    result[source.id]=!transforms.length?list:list.map(row=>{
      const extra={};
      for(const {field,as,convert,read} of transforms){
        if(read){extra[as]=read(row);continue}
        if(convert&&Object.hasOwn(row,field)&&!Object.hasOwn(row,as))extra[as]=convert(row[field]);
      }
      return {...row,...extra};
    });
  }
  return result;
}
