import {joinPath} from './join-path.mjs';
import {inspectSources} from './map-choice.mjs';
import {combinedData} from './combined-map.mjs';
import {liveStamp,checkNext} from '../src/multi/observations.mjs';
import {digest,identity} from '../portable/protocol.mjs';

export function selections(config,directory){
 const names=new Map(directory);
 function source(item){
   if(!item||!names.has(item.type)||Object.hasOwn(item,'cue'))throw Error('请从当前目录选择来源，只填 type，不填 cue');
   return {...item,cue:names.get(item.type)};
 }
 if(!Array.isArray(config)||!config.length)throw Error('需要非空图层数组');
 return config.map(item=>{
   const layer=source(item);
   let out=layer;
   for(const edge of joinPath(item)){
     out.join=source(edge);
     out=out.join;
   }
   return layer;
 });
}
export function checkSpatialRequest(layers,question){
 if(/(?:半径|周边|周围|范围内)\s*\d+(?:\.\d+)?\s*(?:公里|千米|米)|\d+(?:\.\d+)?\s*(?:公里|千米|米)(?:以?内|范围内)/.test(question)&&
   /数量|匹配|多少|关联/.test(question)&&!layers.some(l=>joinPath(l).some(j=>j.op==='radius')))
   throw Error('请核对距离统计，需使用两个点来源和 radius 关联，不能用预先汇总字段替代');
}
// Transcendental functions vary in the last bits between JS engines. Bind
// both inputs (including the selected endpoint) instead of the derived length.
export function evidence(plan,data,layers){
 const result={...data};
 plan.sources.forEach(({id},i)=>{
   if(layers[i].join?.op==='nearest')result[id]=data[id].map(({distanceM,...raw})=>raw);
 });
 return result;
}
export async function design(api,config,question,signal){
 if(!question||JSON.stringify(config).length>40000)throw Error('无效制图请求');
 const layers=selections(config,await inspectSources(api,[]));
 checkSpatialRequest(layers,question);
 const title=[...new Set(layers.map(l=>l.cue))].join(' · ');
 const {plan,data,counts}=await combinedData(api,{layers},title,signal,question);
 const summary=plan.sources.map(({id,name},i)=>{
   const layer=plan.layers.find(l=>l.source===id);
   const {view,widgets,join}=layers[i];
   const rows=data[id];
   return {name,read:counts[id],shown:rows.length,...join?{related:join.cue,...join.join?.join?{path:joinPath({join}).map(j=>j.cue)}:{},...join.join?{via:join.join.cue}:{},pairs:rows.reduce((n,r)=>n+r.matchCount,0)}:{},
     components:['ChoraMap',view?.component??'Chora'+layer.type+'Layer',...widgets.flatMap(w=>[w.component,...w.panel?[w.panel]:[]])]};
 });
 const facts={summary,hash:await digest(JSON.stringify({plan,data:evidence(plan,data,layers)}))};
 const stamp=liveStamp(plan,data);
 if(stamp){
   if(!/实时|动态更新|自动更新|自动刷新|持续更新|持续刷新|live|auto.?refresh/i.test(question))
     throw Error('请核对原话，未请求自动更新时不填 live');
   const owner=await identity(api);
   facts.live={stamp,binding:await digest(JSON.stringify({config,plan,owner,question}))};
 }
 return {plan,data,facts,config};
}

export function verifyDesign(original,next,version){
 if(version===2&&!original?.live&&!next?.live&&JSON.stringify(original)===JSON.stringify(next))return;
 const a=original?.live,b=next?.live;
 if(version!==3||!a||!b||!Number.isFinite(Date.parse(a.stamp))||a.binding!==b.binding||
   !checkNext(a.stamp,b.stamp)&&original.hash!==next.hash)throw Error('来源已变化');
}
export function profile(rows,fields,question){
 return fields.map(([field,label,type,key])=>{
   const values=new Set(rows.map(r=>r[field]).filter(v=>v!=null&&v!==''));
   const mentioned=[...values].filter(v=>typeof v==='string'&&v.length>1&&question.includes(v));
   const numeric=values.size>0&&[...values].every(Number.isFinite);
   const completeNumeric=numeric&&rows.every(r=>Number.isFinite(r[field]));
   return {field,label,type,key,distinct:values.size,numeric,completeNumeric,...mentioned.length?{mentioned}:{}};
 });
}
