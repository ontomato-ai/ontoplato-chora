import buffer from '@turf/buffer';
import area from '@turf/area';
import difference from '@turf/difference';
import union from '@turf/union';
import intersect from '@turf/intersect';
import {featureCollection} from '@turf/helpers';
import {shape,feature} from '../src/multi/model.mjs';

export function checkedGeometry(value,kind){
  const geometry=shape({g:value},{geometry:'g'});
  if(!geometry||kind&&!geometry.type.endsWith(kind))throw Error('请提供有效 WGS84 '+(kind??'GeoJSON')+' 几何');
  return geometry;
}
export function positive(value,name){
  if(!Number.isFinite(value)||value<=0)throw Error(name+'必须是正数');
  return value;
}
export function objects(loaded,id,kind,ids){
  const source=loaded.sources.find(s=>s.id===id);
  if(!source?.key||!Array.isArray(loaded.data[id]))throw Error('缺少已授权空间来源或主键');
  if(ids!==undefined&&(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length))throw Error('请提供非空且不重复的对象编号');
  const requested=ids&&new Set(ids),seen=new Set(),result=[];
  for(const row of loaded.data[id]){
    const key=row[source.key];
    if(requested&&!requested.has(key))continue;
    if(key==null||key===''||seen.has(key))throw Error('缺少唯一对象主键');
    seen.add(key);
    const geometry=checkedGeometry(shape(row,source),kind);
    if(geometry.type.endsWith('Polygon'))positive(area(feature(geometry)),'面积');
    result.push({id:key,row,geometry});
  }
  if(requested&&result.length!==requested.size)throw Error('部分对象不存在或不可读');
  if(!result.length)throw Error('没有可计算的对象');
  return result;
}
function dissolve(items){
  const fs=items.map(o=>feature(o.geometry));
  const result=fs.length===1?fs[0]:union(featureCollection(fs));
  if(!result)throw Error('面合并失败');
  positive(area(result),'面积');
  return result;
}
export function disks(items,radius){
  positive(radius,'半径（米）');
  return items.map(({id,geometry})=>{
    const result=buffer(feature(geometry),radius,{units:'meters'});
    if(!result)throw Error('缓冲区构造失败，请检查几何和半径');
    return {id,geometry:result.geometry,areaM2:area(result)};
  });
}
export function geometryAnalysis(loaded,q){
  const items=objects(loaded,q.from,q.op==='buffers'?undefined:'Polygon',q.ids);
  if(q.op==='buffers')return disks(items,q.radius);
  if(q.op==='area')return items.map(({id,geometry})=>({id,areaM2:positive(area(feature(geometry)),'面积'),geometry}));
  const base=dissolve(items);
  if(q.op==='union')return {geometry:base.geometry,areaM2:area(base)};
  const other=objects(loaded,q.to,q.radius==null?'Polygon':'Point',q.targetIds);
  const mask=dissolve(q.radius==null?other:disks(other,q.radius));
  const pair=featureCollection([base,mask]);
  const covered=intersect(pair);
  const areaM2=area(base),coveredM2=covered?area(covered):0;
  if(q.op==='intersection')return {geometry:covered?.geometry??null,areaM2:coveredM2};
  const gap=difference(pair);
  const blindM2=gap?area(gap):0;
  return {geometry:q.op==='blindSpots'?gap?.geometry??null:covered?.geometry??null,
    areaM2,coveredM2,blindM2,coverage:coveredM2/areaM2,uncovered:gap?.geometry??null};
}
