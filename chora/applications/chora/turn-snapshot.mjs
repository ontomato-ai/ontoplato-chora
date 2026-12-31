import {objectSnapshot,validateObjects} from './object-snapshot.mjs';
import {boardCards,pairsFor,reading} from '../../portable/dashboard.mjs';
import {insights} from './insights.mjs';
import {groupsFor} from './selection.mjs';
import {gridDifference} from './grid-difference.mjs';

const key='retail_flow.grid_id';
const pair=v=>Array.isArray(v)&&v.length===2;
const point=([id,x,y])=>typeof id==='string'&&/^G[0-9]+$/.test(id)&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90;

export function checkSnapshot(v){
 if(v?.schema===2)return validateObjects(v);
 const validSide=a=>Array.isArray(a)&&a.every(p=>Array.isArray(p)&&p.length===3&&point(p))&&new Set(a.map(p=>p[0])).size===a.length;
 if(v?.schema!==1||v.key!==key||!pair(v.sides)||!v.sides.every(validSide)||
   !pair(v.plans)||!pair(v.links)||![...v.plans,...v.links].every(s=>typeof s==='string'&&s.length>0)||
   !Array.isArray(v.metrics)||!v.metrics.every(m=>typeof m?.name==='string'&&pair(m.values)&&
     m.values.every(n=>n===null||Number.isFinite(n))&&['','百分点'].includes(m.unit)))
   throw Error('历史对象快照不完整，无法比较。');
 return v;
}

export function snapshot(s){
 if(![1,2].includes(s.p.maps.length))return;
 const info=insights(s);
 if(info.issue||info.limited)return;
 if(s.p.tracking)return objectSnapshot(s,info);
 const grid=gridDifference(s,groupsFor(s),info.choices);
 if(!grid?.focus)return grid?undefined:objectSnapshot(s,info);
 const items=grid.focus('all').items;
 const sides=s.p.maps.map(m=>{
   const points=new Map();
   for(const {layer,row} of items){
     if(layer.map!==m.id)continue;
     const id=row.grid_id,p=[id,row.longitude,row.latitude],old=points.get(id);
     if(!point(p)||old&&(old[1]!==p[1]||old[2]!==p[2]))return null;
     points.set(id,p);
   }
   return [...points.values()];
 });
 if(sides.includes(null))return;
 const metrics=pairsFor(s.p,boardCards(s.p)).map((nodes,i)=>({
   name:info.metrics[i].name,unit:info.metrics[i].unit||'',
   values:nodes.map(node=>reading(node,s.views.value).value??null)
 }));
 return checkSnapshot({schema:1,key,sides,plans:grid.summary.plans,links:info.maps.map(m=>m.linkage),metrics});
}

export function setsOf(v,joined=false){
 const [a,b=new Set()]=v.sides.map((rows,i)=>new Set(joined&&v.tracking?v.tracking[i].ids:rows.map(p=>p[0])));
 return {leftOnly:[...a].filter(id=>!b.has(id)),common:[...a].filter(id=>b.has(id)),rightOnly:[...b].filter(id=>!a.has(id))};
}

// Same grid id with a different recorded origin is retained, never an addition.
export function movedOrigins(before,after){
 const previous=new Map(before.map(p=>[p[0],p]));
 return after.flatMap(p=>{
   const old=previous.get(p[0]);
   return old&&(old[1]!==p[1]||old[2]!==p[2])?[[old,p]]:[];
 });
}

export function recordedPoints(objects,ids,side){
 const wanted=new Set(ids);
 if(![0,1,2].includes(side)||wanted.size!==ids.length)return null;
 const sides=checkSnapshot(objects).sides.map((rows,i)=>side===2||side===i?rows.filter((p,j)=>wanted.has(side===2&&objects.tracking?objects.tracking[i].ids[j]:p[0])):[]);
 if(side===2&&objects.tracking){
   const all=new Set(objects.tracking.flatMap(t=>t.ids));
   return ids.every(id=>all.has(id))?sides:null;
 }
 return new Set(sides.flat().map(p=>p[0])).size===ids.length?sides:null;
}
