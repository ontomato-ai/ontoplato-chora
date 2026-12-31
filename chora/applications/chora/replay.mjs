import {choose,currentLink} from './quick-link.mjs';
import {keySelector} from '../../src/multi/model.mjs';

const point=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&Math.abs(v[1])<=90;
const scalar=v=>typeof v==='string'||typeof v==='boolean'||Number.isFinite(v);
function check(ok){
 if(!ok)throw Error('历史地图状态不完整或与当前发布版不兼容，请查看最新地图。');
}
function ring(v){
 check(Array.isArray(v)&&v.length>=4&&v.every(point)&&v[0].every((x,i)=>v.at(-1)[i]===x));
 return v;
}
function camera(v){
 check(point(v?.center)&&[v.zoom,v.pitch,v.bearing].every(Number.isFinite));
 return {center:v.center,zoom:v.zoom,pitch:v.pitch,bearing:v.bearing};
}
function filter(s,[key,f]){
 const {owner,source,field,label,kind,values,text,bounds,time,range}=f;
 check(s.p.sources.some(a=>a.id===source)&&typeof label==='string');
 if(kind==='view'){
   check(key===owner+':view'&&s.runtime.has(owner));
   return [key,{owner,source,kind,label,geometry:{type:'Polygon',coordinates:[ring(f.geometry.coordinates[0])]}}];
 }
 const node=[...s.p.nodes,...s.p.layers].find(n=>n.id===owner&&n.source===source);
 check(node&&(key===owner||key==='pick')&&typeof field==='string'&&
   !['__proto__','prototype','constructor'].includes(field));
 const base={owner,source,field,label,...kind==='pick'?{kind}:{}};
 if(Array.isArray(f.bins)){
   check(f.bins.every(b=>Number.isFinite(b.low)&&Number.isFinite(b.high)&&b.low<=b.high));
   return [key,{...base,bins:f.bins.map(({low,high,closed})=>({low,high,closed:!!closed}))}];
 }
 if(Array.isArray(values)){
   check(values.every(scalar));
   if(node.config&&keySelector(node))check(values.length===1&&s.rows[source]?.some(row=>row[field]===values[0]));
   return [key,{...base,values}];
 }
 if(typeof text==='string')return [key,{...base,text}];
 check(Array.isArray(range)&&range.length===2&&range.every(v=>v===null||Number.isFinite(v)));
 check(!bounds||Array.isArray(bounds)&&bounds.length===2&&bounds.every(scalar));
 return [key,{...base,bounds,time:!!time,range:[range[0]??-Infinity,range[1]??Infinity]}];
}
function canRestoreView(s,ref){
 return s.adapters.readOnly||(!s.edit?.value&&/^[\w-]+\.[\w-]+\.[a-f0-9]{8}-[a-f0-9]{3}\.[a-f0-9]{64}$/.test(ref));
}
export function captureView(s,ref,revision){
 if(!canRestoreView(s,ref)||!s.p.maps.every(m=>s.runtime.has(m.id)))return null;
 const maps=s.p.maps.map(({id})=>{
   const rt=s.runtime.get(id),link=currentLink(s,id);
   return {id,camera:camera(rt.camera()),drawing:rt.selection(),mode:link.current};
 });
 // The published revision supplies the default choices and custom bindings.
 const filters=[...s.filters].filter(([,f])=>f.kind!=='draw');
 return JSON.parse(JSON.stringify({schema:1,ref,revision,maps,filters}));
}
export function checkedView(s,ref,revision,view){
 check(canRestoreView(s,ref)&&view?.schema===1&&view.ref===ref&&view.revision===revision);
 check(Array.isArray(view.maps)&&view.maps.length===s.p.maps.length&&Array.isArray(view.filters));
 const filters=view.filters.map(entry=>filter(s,entry));
 const maps=view.maps.map(({id,camera:v,drawing,mode},i)=>{
   check(id===s.p.maps[i].id&&s.runtime.has(id));
   check(['custom','global','targets','highlight','view'].includes(mode));
   if(drawing){
     check(['rectangle','polygon'].includes(drawing.kind));
     ring(drawing.ring);
   }
   return {id,v:camera(v),drawing,mode};
 });
 return {maps,filters};
}

export function applyView(s,ref,revision,view){
 const {maps,filters}=checkedView(s,ref,revision,view);
 s.reset();s.localRules.clear();
 for(const {id,v,mode} of maps){
   if(mode!=='custom')choose(s,id,mode);
   s.runtime.get(id).sync(v,true);
 }
 for(const [key,f] of filters){
   s.filters.set(key,f);
   if(f.kind==='view')s.runtime.get(f.owner).viewport.value=true;
 }
 for(const {id,drawing} of maps)if(drawing)s.runtime.get(id).restoreSelection(drawing);
}
