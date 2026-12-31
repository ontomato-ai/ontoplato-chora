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
