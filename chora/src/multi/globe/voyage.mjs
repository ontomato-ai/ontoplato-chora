import {shipChoices} from './ship-types.mjs';
import {samplesOf} from '../observations.mjs';

export const rates=[1,5,20,60,300,900];
const models=Object.keys(shipChoices);
const options=['model','samples','typeField','trail','timeline','rate','cursor','selected','follow','scale','width','gapMs','director'];
export function checkVoyage(layer,source){
  const v=layer.voyage;
  if(v===undefined)return;
  const field=k=>v[k]===undefined||v[k]===''||typeof v[k]==='string'&&Object.hasOwn(source.display?.labels??{},v[k]);
  if(!v||layer.type!=='Point'||!source.key||!source.x||!source.y||
    Object.keys(v).some(k=>!options.includes(k))||!models.includes(v.model)||
    !['trail','timeline','follow','director'].every(k=>v[k]===undefined||typeof v[k]==='boolean')||
    !field('samples')||!field('typeField')||((v.timeline||v.trail)&&!v.samples)||
    v.gapMs!==undefined&&(!Number.isSafeInteger(v.gapMs)||v.gapMs<=0)||
    v.rate!==undefined&&!rates.includes(v.rate)||v.cursor!==undefined&&!Number.isSafeInteger(v.cursor)||
    v.selected!==undefined&&typeof v.selected!=='string'&&!Number.isSafeInteger(v.selected)||
    v.scale!==undefined&&(!Number.isFinite(v.scale)||v.scale<0.1||v.scale>8)||
    v.width!==undefined&&(!Number.isFinite(v.width)||v.width<1||v.width>12))
    throw Error('请核对船舶模型、轨迹字段和时间轴配置');
}

// Keep sample batches sparse. Never synthesize a report in a missing batch.
export function batches(rows,source,field){
  const byTime=new Map();
  for(const row of rows){
    if(row[field]==null||row[field]==='')continue;
    for(const [time,x,y,cog,sog] of samplesOf(row[field])){
      if(!byTime.has(time))byTime.set(time,[]);
      const fix={...row,[source.x]:x,[source.y]:y};
      if('cog' in row)fix.cog=cog??null;
      if('sog' in row)fix.sog=sog??null;
      byTime.get(time).push(fix);
    }
  }
  return [...byTime].sort(([a],[b])=>a-b).map(([time,rows])=>({time,rows}));
}

// Merge asynchronous clocks for drawing only. Never extrapolate beyond a measured pair.
export function mobileFrames(rows,source,field,gapMs){
  const series=rows.map(row=>({row,points:samplesOf(row[field]),i:0}));
  const times=[...new Set(series.flatMap(s=>s.points.map(p=>p[0])))].sort((a,b)=>a-b);
  if(times.length*rows.length>500000)throw Error('移动回放帧过多，请缩小时间或对象范围');
  for(const {points} of series){
    if(points.some(p=>(p.length===6)!==(points[0].length===6)))throw Error('请核对同一对象的高度采样');
  }
  return times.map(time=>{
    const visible=[],positions=new Map(),bearings=new Map();
    for(const s of series){
      const {points,row}=s;
      while(points[s.i+1]?.[0]<=time)s.i++;
      const a=points[s.i],b=points[s.i+1];
      if(time<a[0])continue;
      const linked=b&&b[0]-a[0]<=gapMs&&Math.abs(a[1]-b[1])<180;
      if(time!==a[0]&&!linked)continue;
      const f=linked?(time-a[0])/(b[0]-a[0]):0;
      const at=i=>f?a[i]+(b[i]-a[i])*f:a[i];
      const p=[at(1),at(2)];
      if(a.length===6)p.push(at(5));
      const key=row[source.key];
      positions.set(key,p);
      if(a[3]!=null)bearings.set(key,a[3]);
      else if(linked)bearings.set(key,Math.atan2((b[1]-a[1])*Math.cos(a[2]*Math.PI/180),b[2]-a[2])*180/Math.PI);
      visible.push({...row,[source.x]:p[0],[source.y]:p[1]});
    }
    return {time,rows:visible,positions,bearings};
  });
}
