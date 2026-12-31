import {aggregate} from '../widget-values.mjs';
import {instant} from './model.mjs';
const offset=8*3600000;
export function bucket(time,step='hour',next=false){
  const d=new Date(time+offset);
  d.setUTCSeconds(0,0);
  if(step!=='minute')d.setUTCMinutes(0);
  if(['day','week','month'].includes(step))d.setUTCHours(0);
  if(step==='week')d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);
  if(step==='month')d.setUTCDate(1);
  if(next){
    if(step==='month')d.setUTCMonth(d.getUTCMonth()+1);
    else d.setUTCMinutes(d.getUTCMinutes()+({minute:1,hour:60,day:1440,week:10080})[step]);
  }
  return +d-offset;
}
export function groups(rows,cfg,time){
  if(!cfg.dimension)throw Error('请绑定分类或时间字段');
  if(rows.length&&!rows.some(row=>Object.hasOwn(row,cfg.dimension)))throw Error('当前来源缺少字段 '+cfg.dimension+'，请检查绑定或权限');
  const result=new Map();
  for(const row of rows){
    const value=row[cfg.dimension];
    const name=time?bucket(instant(value),cfg.stepSize):String(value??'');
    if(time?!Number.isFinite(name):!name)continue;
    if(!result.has(name))result.set(name,[]);
    result.get(name).push(row);
  }
  const operation=cfg.operation||(cfg.measure?'SUM':'COUNT');
  return [...result].map(([name,list])=>({name,value:aggregate(list,cfg.measure,operation)}))
    .filter(v=>v.value!=null).sort((a,b)=>time?a.name-b.name:b.value-a.value);
}
export function comparativeGroups(rows,cfg){
  if(!cfg.dimension||!cfg.series)throw Error('请绑定分类和比较系列字段');
  if(rows.length&&(!rows.some(r=>Object.hasOwn(r,cfg.dimension))||!rows.some(r=>Object.hasOwn(r,cfg.series))))
    throw Error('当前来源缺少比较字段，请检查绑定或权限');
  const operation=cfg.operation||(cfg.measure?'SUM':'COUNT');
  const seriesOrder=[],dimOrder=[],buckets=new Map();
  for(const row of rows){
    const s=String(row[cfg.series]??''),d=String(row[cfg.dimension]??'');
    if(!s||!d)continue;
    if(!seriesOrder.includes(s))seriesOrder.push(s);
    if(!dimOrder.includes(d))dimOrder.push(d);
    const key=s+'\0'+d;
    if(!buckets.has(key))buckets.set(key,[]);
    buckets.get(key).push(row);
  }
  const out=[];
  for(const s of seriesOrder){
    for(const d of dimOrder){
      const list=buckets.get(s+'\0'+d);
      const value=list?aggregate(list,cfg.measure,operation):operation==='COUNT'?0:null;
      if(value!=null)out.push({series:s,name:d,value});
    }
  }
  return out;
}

// A line across a gap must fall back to zero for hourly row counts. Mark
// only its edges so a long time span cannot allocate an unbounded array.
export function hourlyCountLine(series){
  const hour=60*60*1000,line=[];
  for(const item of series){
    const previous=line.at(-1);
    if(previous&&item.name-previous.name>hour){
      line.push({name:previous.name+hour,value:0});
      if(item.name-previous.name>2*hour)line.push({name:item.name-hour,value:0});
    }
    line.push(item);
  }
  return line;
}

// Keep the existing aggregate per time bucket. A bucket shared by several
// storms cannot be assigned to one of them without changing that aggregate.
export function pressureSeries(values,rows,cfg,field){
  if(!field||!values.length)return values;
  const names=new Map();
  for(const row of rows){
    const stamp=bucket(instant(row[cfg.dimension]),cfg.stepSize);
    if(!Number.isFinite(stamp))continue;
    const name=row[field];
    if(typeof name!=='string'||!(/^[\p{L}\p{N} ._-]+$/u.test(name))||!name.trim())return values;
    if(names.has(stamp)&&names.get(stamp)!==name)return values;
    names.set(stamp,name);
  }
  return values.map(d=>({...d,category:names.get(d.name)+'（百帕）'}));
}
