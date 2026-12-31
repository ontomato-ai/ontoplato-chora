import {latLngToCell,cellToBoundary} from 'h3-js';
import inside from '@turf/boolean-point-in-polygon';
import {coordinates} from './spatial-assets.mjs';
import {aggregateGrid} from './quadbin-grid.mjs';
import {gridResolution} from './grid-resolution.mjs';
import {readBoundaries} from './region-analysis.mjs';

export function areaCells(kind,features,zoom,boundaries){
  if(kind==='regions')return boundaries.features.map(({geometry,properties})=>{
    const ids=features.filter(f=>inside(f,geometry)).map(f=>String(f.properties.device));
    return {geometry,name:properties.name,devices:ids.length,ids};
  });
  if(kind==='grid'){
    const level=gridResolution('Quadbin',zoom);
    return aggregateGrid(features.map(f=>{
      const [longitude,latitude]=f.geometry.coordinates;
      return {device:{id:String(f.properties.device),longitude,latitude}};
    }),level,true);
  }
  const resolution=gridResolution('H3',zoom);
  const cells=new Map();
  for(const f of features){
    const [lon,lat]=f.geometry.coordinates,key=latLngToCell(lat,lon,resolution);
    if(!cells.has(key))cells.set(key,[]);
    cells.get(key).push(String(f.properties.device));
  }
  return Array.from(cells,([key,ids])=>({ids,devices:ids.length,geometry:{type:'Polygon',coordinates:[cellToBoundary(key,true)]}}));
}

export function effectData(kind,features,{rows=[],cfg={},all=rows,counts}={}){
  if(kind==='regions'){
    if(cfg.measure&&(!rows.every(r=>Number.isFinite(r[cfg.measure]))||new Set(rows.map(r=>String(r[cfg.device]))).size!==rows.length))
      throw Error('区域指标需要每个对象一行有效数值');
    const inputs=new Set(all.map(r=>r[cfg.boundaries]).filter(v=>v!=null));
    if(!cfg.boundaries||inputs.size!==1)throw Error('区域设色需要绑定同一份 GeoJSON FeatureCollection 边界文本列');
    try{return readBoundaries(JSON.parse([...inputs][0]))}
    catch{throw Error('请检查区域边界、唯一编号和多边形闭合情况')}
  }
  if(kind!=='column'&&kind!=='arcs')return;
  if(kind==='arcs'&&(!cfg.targetLongitude||!cfg.targetLatitude))throw Error('飞线需要绑定终点经度、终点纬度列');
  const indexed=new Map();
  for(const row of counts&&kind==='column'?[]:rows){
    const id=String(row[cfg.device]);
    if(indexed.has(id))throw Error('柱状和飞线需要每个对象一行，请先按主键汇总');
    indexed.set(id,row);
  }
  return features.map(f=>{
    const id=String(f.properties.device),source=f.geometry.coordinates,row=indexed.get(id);
    if(kind==='column'){
      const value=counts?counts.get(id):cfg.measure?row?.[cfg.measure]:1;
      if(!Number.isFinite(value)||value<0)throw Error('三维柱高需要非负有限数值');
      return {id,source,value};
    }
    const target=coordinates(row,{longitude:cfg.targetLongitude,latitude:cfg.targetLatitude});
    if(!target||target.every((n,i)=>n===source[i]))throw Error('请检查飞线终点坐标，起终点不能重合');
    return {id,source,target};
  });
}
