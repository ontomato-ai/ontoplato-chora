import {objectId,validateTracking} from '../../src/multi/tracking.mjs';
import {boardCards,reading} from '../../portable/dashboard.mjs';
import {groupsFor} from './selection.mjs';

import {identityOf} from './object-identities.mjs';
const numberOrNull=n=>n===null||Number.isFinite(n);
const validText=t=>typeof t==='string'&&!!t.trim()&&!/[\u0000-\u001f]/.test(t);
function validPoint(p){
 return Array.isArray(p)&&p.length===3&&validText(p[0])&&p.slice(1).every(Number.isFinite)&&Math.abs(p[1])<=180&&Math.abs(p[2])<=90;
}
export function validateObjects(o){
 const n=o.sides?.length;
 const list=(a,test)=>Array.isArray(a)&&a.length===n&&a.every(test);
 const validSide=rows=>Array.isArray(rows)&&rows.every(validPoint)&&new Set(rows.map(r=>r[0])).size===rows.length;
 if(o.schema!==2||![1,2].includes(n)||!validText(o.key)||!validText(o.label)||
   !list(o.sides,validSide)||!list(o.links,validText)||!list(o.plans,validText)||
   !list(o.sources,validText)||!list(o.measures,validTextOrNull)||
   !list(o.values,(vs,i)=>Array.isArray(vs)&&vs.length===o.sides[i].length&&vs.every(numberOrNull))||
   !Array.isArray(o.metrics)||!o.metrics.every(m=>validText(m?.name)&&validText(m.id)&&Number.isInteger(m.side)&&m.side>=0&&m.side<n&&numberOrNull(m.value)))
   throw Error('历史对象快照不完整，无法比较。');
 if(o.tracking!==undefined&&!list(o.tracking,(t,i)=>
   validText(t?.key)&&validText(t.join)&&Array.isArray(t.ids)&&t.ids.length===o.sides[i].length&&
   t.ids.every(validText)&&new Set(t.ids).size===t.ids.length&&Array.isArray(t.metrics)&&
   t.metrics.every(m=>validText(m?.field)&&Array.isArray(m.values)&&m.values.length===t.ids.length&&m.values.every(numberOrNull))&&
   new Set(t.metrics.map(m=>m.field)).size===t.metrics.length))
   throw Error('对象追踪快照不完整。');
 return o;
}
function validTextOrNull(s){return s===null||validText(s)}

function sideFor(state,map,groups){
 const layers=state.p.layers.filter(l=>l.map===map.id&&l.visible!==false&&l.type==='Point');
 if(!layers.length||new Set(layers.map(l=>l.source)).size!==1)return;
 const source=state.p.sources.find(s=>s.id===layers[0].source);
 if(!source?.key||!source.x||!source.y||source.kind!=='ontology')return;
 const rule=state.p.tracking?.sides.find(v=>v.map===map.id);
 const identity=rule?{...identityOf(source),key:rule.key}:identityOf(source);
 const fields=new Set(layers.map(l=>l.measure).filter(k=>k&&k!=='$count'));
 const measure=rule?rule.metrics[0]??null:fields.size===1?[...fields][0]:null;
 const points=new Map(),drawn=state.filters.has(map.id+':draw');
 for(const layer of layers){
   const rows=drawn?groups.find(g=>g.layer.id===layer.id)?.rows:state.views.value[layer.id]?.rows;
   if(!rows)return;
   for(const r of rows){
     const id=r[identity.key];
     if((!validText(id)&&!Number.isSafeInteger(id))||r[source.key]==null)return;
     const p=[String(id),r[source.x],r[source.y]];
     const v=measure?r[measure]??null:null;
     if(!validPoint(p)||!numberOrNull(v))return;
     const prev=points.get(p[0]);
     if(prev&&(prev.pk!==r[source.key]||prev.v!==v||prev.p[1]!==p[1]||prev.p[2]!==p[2]))return;
     if(rule&&rule.metrics.some(k=>!Object.hasOwn(r,k)||!numberOrNull(r[k])))throw Error('追踪指标不可读。');
     points.set(p[0],{p,v,pk:r[source.key],r});
   }
 }
 const list=[...points.values()];
 const tracking=rule?{key:rule.key,join:rule.join,ids:list.map(({r})=>objectId(r[rule.join])),
   metrics:rule.metrics.map(field=>({field,values:list.map(({r})=>r[field])}))}:undefined;
 return {source,identity,measure,points:list,tracking};
}
export function objectSnapshot(state,info){
 if(state.p.tracking)validateTracking(state.p);
 const groups=groupsFor(state),maps=state.p.maps;
 const parts=maps.map(m=>sideFor(state,m,groups));
 if(!parts.length||parts.length>2||parts.some(p=>!p))return;
 const keys=parts.map(p=>p.identity.type+'.'+p.identity.key);
 const tracking=state.p.tracking?parts.map(p=>p.tracking):undefined;
 if(!tracking&&new Set(keys).size!==1)return;
 const metrics=[];
 for(const node of boardCards(state.p)){
   const matches=parts.flatMap((p,i)=>p.source.id===node.source?[i]:[]);
   const side=matches.length===1?matches[0]:maps.findIndex(m=>m.id===node.side);
   if(!matches.includes(side))continue;
   const {value}=reading(node,state.views.value);
   metrics.push({name:node.name||node.id,id:node.id,side,value});
 }
 return validateObjects({schema:2,key:tracking?'tracking.'+[...new Set(tracking.map(t=>t.key))].join(' / '):keys[0],
   ...(tracking?{tracking}:{}),label:parts.every(p=>p.identity.label===parts[0].identity.label)?parts[0].identity.label:'对象',
   sources:parts.map(p=>p.source.type),plans:maps.map(m=>m.name||m.id),links:info.maps.map(m=>m.linkage),
   sides:parts.map(p=>p.points.map(r=>r.p)),values:parts.map(p=>p.points.map(r=>r.v)),
   measures:parts.map(p=>p.measure),metrics});
}

export function trackingSpec(o){
 return JSON.stringify(o.tracking?.map(t=>[t.key,t.join,...t.metrics.map(m=>m.field)]));
}
export function changedValues(a,b,i){
 const fields=o=>o.tracking?.[i].metrics??(o.measures[i]?[{field:o.measures[i],values:o.values[i]}]:[]);
 const old=new Map(a.sides[i].map(([id],j)=>[id,j])),previous=fields(a);
 return fields(b).flatMap(({field,values},n)=>b.sides[i].flatMap(([id],j)=>{
   if(!old.has(id))return [];
   const before=previous[n].values[old.get(id)],after=values[j];
   return before===after?[]:[{id,field,before,after}];
 }));
}
