import {destinationPoint,greatCircleMeters,initialBearingDeg,isGeoPoint,wrapLon} from '../../../vendor/gev/geoDistance.js';
import {groupSeries,until} from '../motion.mjs';

export function eventsOf(feed){
  const rows=feed.features.map(({id,geometry,properties:p})=>{
    const [lon,lat,depth]=geometry.coordinates;
    if(!isGeoPoint({lon,lat})||!id||!Number.isFinite(p.time))throw Error('事件时间或坐标无效');
    return {id,lon,lat,depth,mag:p.mag,place:p.place||id,time:new Date(p.time).toISOString(),t:p.time};
  });
  groupSeries(rows,{foreign:'id',fields:[]},{x:'lon',y:'lat'},{},'time');
  return rows.sort((a,b)=>a.t-b.t);
}
// Synthetic civil journeys use the same UTC interval as the public event feed.
export function journey({id,kind,name,stops},start,end){
  if(!(end>start)||stops.length<2)throw Error('演示行程缺少时间范围或端点');
  const nodes=stops.map(([lon,lat])=>({lat,lon}));
  if(!nodes.every(isGeoPoint))throw Error('行程坐标无效');
  const segments=nodes.slice(1).map((b,i)=>{
    const a=nodes[i];
    return {a,length:greatCircleMeters(a,b),course:initialBearingDeg(a.lat,a.lon,b.lat,b.lon)};
  });
  const meters=segments.reduce((n,s)=>n+s.length,0);
  if(!meters)throw Error('演示行程长度为零');
  const samples=Array.from({length:241},(_,i)=>{
    let distance=meters*i/240;
    let j=0;
    while(j<segments.length-1&&distance>segments[j].length)distance-=segments[j++].length;
    const {a,course}=segments[j];
    const p=destinationPoint(a.lat,a.lon,course,distance);
    return {id,lon:wrapLon(p.lon),lat:p.lat,time:new Date(start+(end-start)*i/240).toISOString()};
  });
  const points=groupSeries(samples,{foreign:'id',fields:[]},{x:'lon',y:'lat'},{},'time').groups.get(id);
  return {id,kind,name,meters,points};
}
export function frame(route,t){
  const {points}=route;
  const i=Math.min(points.length-2,Math.max(0,until(points,t)-1));
  const a=points[i],b=points[i+1],f=Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t)));
  return {lon:wrapLon(a.x+wrapLon(b.x-a.x)*f),lat:a.y+(b.y-a.y)*f,
    heading:initialBearingDeg(a.y,a.x,b.y,b.x),i};
}
