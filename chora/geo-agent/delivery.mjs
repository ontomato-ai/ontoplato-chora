import {projectColumns} from '../src/multi/source-columns.mjs';
import {focusReach,shape,byId} from '../src/multi/model.mjs';
import {checkMembers} from './membership.mjs';
import {checkConditions,commonRows} from './conditions.mjs';

// Push predicates to the existing authorized reader. Bounding boxes only narrow candidates.
// Exact membership is always recomputed on the validated graph, even if the reader ignores filters.
export function sourceFilters(source,meta,maps,inputs,zones){
 if(!maps?.length||!maps.every(m=>m.focus))return [];
 const targets=maps.map(m=>m.focus);
 if(targets.every(f=>f.source===source.id&&f.id===targets[0].id))
   return [{field:source.key,operator:'eq',value:targets[0].id}];
 const numeric=field=>meta.attrs.some(a=>a.name===field&&['double','float','decimal','number','long','int'].includes(a.type));
 if(source.geometry||!source.x||!source.y||!numeric(source.x)||!numeric(source.y)||
    !targets.every(f=>inputs.some(s=>s.id===f.source&&s.kind==='zones')))return [];
 const min=[Infinity,Infinity],max=[-Infinity,-Infinity];
 for(const f of targets){
   const zone=byId(zones,f.id);
   const geometry=zone&&shape(zone,{geometry:'geometry'});
   if(!['Polygon','MultiPolygon'].includes(geometry?.type))throw Error('边界未唯一命中或几何无效');
   const rings=geometry.type==='Polygon'?geometry.coordinates:geometry.coordinates.flat();
   for(const ring of rings)for(const point of ring)for(const i of [0,1]){
     min[i]=Math.min(min[i],point[i]);
     max[i]=Math.max(max[i],point[i]);
   }
 }
 return [source.x,source.y].flatMap((field,i)=>[
   {field,operator:'gte',value:min[i]},{field,operator:'lte',value:max[i]}]);
}

function selectedRows(p,data){
 const focused=p.maps.filter(m=>m.focus);
 if(!focused.length)return commonRows(p,data);
 if(focused.length!==p.maps.length)throw Error('不能混用限定范围和未限定范围的地图，请逐图指定范围');
 const selected=new Map(p.sources.map(s=>[s.id,new Set()]));
 const indices=new Map();
 for(const map of focused){
   const {focus}=map;
   const reach=focusReach(p,data,focus,indices);
   if(reach.get(focus.source).size!==1)throw Error('范围未唯一命中可读主键');
   checkMembers(p,data,map,reach);
   for(const s of p.sources){
     const rows=reach.get(s.id);
     if(!rows||s.kind==='tile')throw Error('无法核实来源范围 '+s.id+'，请移除该来源或核对关联');
     for(const row of rows)selected.get(s.id).add(row);
   }
 }
 return Object.fromEntries(p.sources.map(({id})=>[id,data[id].filter(r=>selected.get(id).has(r))]));
}

export function deliveryData(p,loaded){
 checkConditions(p,loaded.data);
 const raw=selectedRows(p,loaded.data);
 const data=p.sources.some(s=>s.display?.derived?.length)?projectColumns(p,raw):raw;
 const datasets={};
 for(const s of p.sources){
   if(s.kind==='tile')continue;
   const columns=s.kind==='zones'?['id','name','geometry'].map(key=>({key,label:key})):loaded.datasets[s.id].columns;
   const extra=(s.display?.derived??[]).filter(d=>!columns.some(c=>c.key===d.as)&&
     data[s.id].some(row=>Object.hasOwn(row,d.as))).map(({as:key})=>({key,label:s.display.labels?.[key]??key}));
   datasets[s.id]={columns:[...columns,...extra],rows:data[s.id],truncation:null};
 }
 return {...loaded,data,datasets};
}
