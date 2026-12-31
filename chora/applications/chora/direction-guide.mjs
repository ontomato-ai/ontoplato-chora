import destination from '@turf/destination';
import distance from '@turf/distance';
import {validRule,sector} from './direction.mjs';

export function centers(state,plans){
 const {sources}=state.p;
 const rows=type=>sources.filter(s=>s.kind==='ontology'&&s.type===type).flatMap(s=>state.rows?.[s.id]??[]);
 const areas=plans.map(key=>rows('retail_plan').find(r=>r.id===key)?.area_id);
 const area=areas[0]&&areas.every(v=>v===areas[0])?areas[0]:null;
 const sites=rows('retail_flow').filter(r=>plans.includes(r.plan_id)).map(r=>({
   id:r.site_id,name:r.site_name,longitude:r.target_longitude,latitude:r.target_latitude}));
 return {area,sites:uniqueSites(sites,'方案网点')};
}
function uniqueSites(rows,kind){
 const out=new Map();
 for(const {id,name,longitude:x,latitude:y} of rows){
   if(!id||typeof name!=='string'||!name.trim())continue;
   const old=out.get(id);
   if(!validRule({center:[x,y],radius:0,parts:4})||old===null||old&&(old.x!==x||old.y!==y||old.name!==name)){
     out.set(id,null);continue;
   }
   out.set(id,{id,name,x,y,kind});
 }
 return [...out.values()].filter(Boolean);
}
export async function readStores(api,area){
 if(!area)return [];
 const rows=[];
 let total;
 for(let page=1;;page++){
   const raw=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{
     classname:'retail_store',pagenum:page,pagecount:100,filters:[{field:'area_id',operator:'eq',value:area}]}});
   const r=Array.isArray(raw.data)?raw:raw.data;
   if(!['name','id','longitude','latitude','area_id'].every(k=>r?.readable_fields?.includes(k)))return [];
   total??=r.total_count;
   if(r.cur_page!==page||!Number.isSafeInteger(total)||total!==r.total_count||!Array.isArray(r.data)||
      (!r.data.length&&total)||r.data.some(v=>v.area_id!==area))throw Error('门店数据不完整');
   rows.push(...r.data);
   if(rows.length===total)return uniqueSites(rows,'现有门店');
   if(rows.length>total||page>=r.total_page)throw Error('门店数据不完整');
 }
}
export function guideGeometry(rule,extent){
 const {center,radius,parts}=rule;
 const at=(angle,meters)=>destination(center,meters,angle,{units:'meters'}).geometry.coordinates;
 const step=360/parts;
 const ring=radius?Array.from({length:121},(_,i)=>at(i*3,radius)):[];
 const rays=Array.from({length:parts},(_,i)=>[at((i+.5)*step,radius),at((i+.5)*step,extent)]);
 const labels=Array.from({length:parts},(_,i)=>[sector(i*step,parts),at(i*step,radius+(extent-radius)*.32)]);
 return {ring,rays,labels};
}
export function attachGuide(map,{pick,cancel,picking,rule}){
 const host=map.getContainer();
 const canvas=document.createElement('canvas');
 canvas.className='chora-direction-guide';
 Object.assign(canvas.style,{position:'absolute',inset:0,width:'100%',height:'100%',zIndex:5,
   pointerEvents:picking?'auto':'none',cursor:picking?'crosshair':'default'});
 const ctx=canvas.getContext('2d');
 const xy=pt=>{const {x,y}=map.project(pt);return [x,y]};
 function line(points){
   ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...xy(p)):ctx.moveTo(...xy(p)));
   ctx.stroke();
 }
 function render(){
   const w=host.clientWidth,h=host.clientHeight,dpr=window.devicePixelRatio;
   canvas.width=w*dpr;canvas.height=h*dpr;ctx.scale(dpr,dpr);
   if(!rule)return;
   const extent=Math.max(...[[0,0],[w,0],[w,h],[0,h]].map(p=>distance(rule.center,map.unproject(p).toArray(),{units:'meters'})));
   const {ring,rays,labels}=guideGeometry(rule,extent);
   ctx.lineWidth=2;ctx.strokeStyle='#31bfee';ctx.fillStyle='rgba(49,191,238,.14)';
   if(ring.length){line(ring);ctx.fill()}
   if(extent>rule.radius){
     ctx.setLineDash([6,4]);rays.forEach(line);ctx.setLineDash([]);
     ctx.font='bold 13px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
     ctx.lineWidth=3;ctx.strokeStyle='#113049';ctx.fillStyle='white';
     for(const [name,p] of labels){ctx.strokeText(name,...xy(p));ctx.fillText(name,...xy(p))}
   }
   ctx.beginPath();ctx.arc(...xy(rule.center),6,0,Math.PI*2);ctx.fillStyle='#0864db';ctx.fill();ctx.strokeStyle='white';ctx.stroke();
 }
 function key(e){if(e.key==='Escape')cancel()}
 if(picking){
   window.addEventListener('keydown',key);
   for(const type of ['pointerdown','mousedown','touchstart','dblclick'])canvas.addEventListener(type,e=>e.stopPropagation());
   canvas.addEventListener('click',e=>{
     e.stopPropagation();const rect=canvas.getBoundingClientRect();
     pick(map.unproject([e.clientX-rect.left,e.clientY-rect.top]).toArray());
   });
 }
 host.append(canvas);render();map.on('move',render);map.on('resize',render);
 return ()=>{window.removeEventListener('keydown',key);map.off('move',render);map.off('resize',render);canvas.remove()};
}
