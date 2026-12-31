import distance from '@turf/distance';
import {shape,spatialIndex,byId} from '../src/multi/model.mjs';
import {describe} from '../src/multi/features.mjs';
import {instant} from '../src/multi/model.mjs';
import {beijingHour} from '../src/multi/source-columns.mjs';
import {geometryAnalysis,objects} from './geometry.mjs';
import {routing} from './routing.mjs';
import {statistics} from './statistics.mjs';

function coordinate(v){
 const p=shape({g:{type:'Point',coordinates:v}},{geometry:'g'});
 if(!p)throw Error('需要 WGS84 经纬度');
 return p.coordinates;
}
const meters=(a,b)=>distance(coordinate(a),coordinate(b),{units:'meters'});
export function calculate({sources,data},q){
 if(!q||typeof q!=='object'||typeof q.op!=='string')throw Error('缺少空间运算名称');
 if(['area','buffers','intersection','union','coverage','blindSpots'].includes(q.op))
   return geometryAnalysis({sources,data},q);
 if(['route','tour','isochrone'].includes(q.op))return routing({sources,data},q);
 if(['clusters','hotspots','sites'].includes(q.op))return statistics({sources,data},q);
 if(q.op==='nearestEach'){
   const input=objects({sources,data},q.from,'Point',q.ids),other=objects({sources,data},q.to??q.from,'Point',q.targetIds);
   return input.map(a=>{
     let closest=Infinity,ids=[];
     for(const b of other){
       if((!q.to||q.from===q.to)&&a.id===b.id)continue;
       const d=meters(a.geometry.coordinates,b.geometry.coordinates);
       if(d<closest){closest=d;ids=[b.id]}else if(d===closest)ids.push(b.id);
     }
     return {id:a.id,ids,meters:ids.length?closest:null};
   });
 }
 const {op,from,to,radius,center}=q;
 if(op==='distance')return {meters:meters(q.a,q.b)};
 const s=byId(sources,from),target=byId(sources,to);
 if(!s)throw Error('分析来源不存在');
 const rows=data[from];
 if(op==='nearest'||op==='buffer'){
   if(op==='buffer'&&(!Number.isFinite(radius)||radius<0))throw Error('请指定非负半径，单位米');
   coordinate(center);
   const found=rows.flatMap(row=>{
     const g=shape(row,s);
     if(g?.type!=='Point')return [];
     const value=meters(center,g.coordinates);
     return op==='nearest'||value<=radius?[{id:row[s.key],meters:value}]:[];
   }).sort((a,b)=>a.meters-b.meters);
   return op==='nearest'?found.filter(a=>a.meters===found[0]?.meters):found;
 }
 if(op==='intersects'||op==='regions'){
   const index=spatialIndex(rows,s);
   if(op==='intersects'){
     const g=shape(q,{geometry:'geometry'});
     if(!g)throw Error('缺少有效选区');
     return index(g).map(row=>row[s.key]);
   }
   if(!target)throw Error('缺少区域来源');
   return data[to].map(r=>{
     const g=shape(r,target);
     if(!g?.type.endsWith('Polygon'))throw Error('需要有效面几何');
     const ids=index(g).map(row=>row[s.key]);
     return {id:r[target.key],count:ids.length,ids};
   });
 }
 if(['H3','Quadbin'].includes(op)){
   const layer={id:'cells',source:from,type:op,resolution:q.resolution};
   if(op==='H3'&&q.resolution!==undefined&&(!Number.isInteger(q.resolution)||q.resolution<0||q.resolution>15))throw Error('H3 分辨率无效');
   const items=describe({sources},layer,{cells:{rows}},{},10).data;
   return items.map(d=>({id:d.key,count:d.ids.length,ids:d.ids,...q.includeGeometry?{geometry:d.geometry}:{}}));
 }
 if(op==='hours'){
   if(!s.time)throw Error('缺少时间字段');
   const bins=new Map();
   for(const row of rows){
     const raw=row[s.time],hour=beijingHour(raw);
     if(!hour||!Number.isFinite(instant(raw)))throw Error('无效时间');
     bins.set(hour,(bins.get(hour)??0)+1);
   }
   return Object.fromEntries([...bins].sort());
 }
 throw Error('未知空间运算');
}
