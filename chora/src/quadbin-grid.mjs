import {geometryToCells, cellToBoundary, bigIntToHex} from 'quadbin';

export const gridLevels=[8,10,12,14,16,18];
export const defaultGridLevel=14;

// Web Mercator has a finite latitude range even for otherwise valid WGS84 points.
const validPoint=({latitude,longitude})=>Number.isFinite(latitude)&&Math.abs(latitude)<=85.05112878&&
  Number.isFinite(longitude)&&Math.abs(longitude)<=180;
export function quadbinCells(points,level){
  if(!gridLevels.includes(level))throw new RangeError('Unsupported Quadbin resolution');
  const cells=new Map(),located=new Map();
  for(const point of points){
    if(!validPoint(point))continue;
    const {id,longitude,latitude}=point;
    let hex=located.get(id);
    if(!hex){
      const [index]=geometryToCells({type:'Point',coordinates:[longitude,latitude]},BigInt(level));
      hex=bigIntToHex(index);located.set(id,hex);
      if(!cells.has(hex))cells.set(hex,{geometry:cellToBoundary(index),ids:new Set()});
    }
    cells.get(hex).ids.add(id);
  }
  return Array.from(cells,([quadbin,c])=>({quadbin,geometry:c.geometry,ids:[...c.ids]}));
}

// Preserve the original workflow's distinct object and related-record counts.
export function aggregateGrid(rows,level,includeIds=false){
  const reports=new Map(),points=[];
  for(const {device,inspection} of rows){
    if(!device||!validPoint(device))continue;
    points.push(device);
    if(inspection?.id){
      if(!reports.has(device.id))reports.set(device.id,new Set());
      reports.get(device.id).add(inspection.id);
    }
  }
  return quadbinCells(points,level).map(({quadbin,geometry,ids})=>({
    quadbin,devices:ids.length,reports:new Set(ids.flatMap(id=>[...reports.get(id)??[]])).size,geometry,
    ...includeIds?{ids}:{}
  }));
}
export function gridGeoJSON(cells){
  return {type:'FeatureCollection',features:cells.map(({geometry,...properties})=>({type:'Feature',geometry,properties}))};
}
