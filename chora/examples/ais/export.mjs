import {credit} from './ais.mjs';
import {route} from './plan.mjs';

// A position may recur in multiple API responses. Count the reporting instant just once per MMSI.
export function exportTracks(frames){
  const ids=new Set(frames.flatMap(f=>f.rows.map(r=>r.mmsi)));
  const summary={ships:ids.size,observations:0,multipleReports:0,withDisplacement:0};
  const features=[];
  for(const mmsi of ids){
    const {fixes,paths}=route(frames,mmsi);
    summary.observations+=fixes.length;
    if(fixes.length<2)continue;
    summary.multipleReports++;
    const coordinates=paths[0];
    if(paths.length!==1||coordinates.length!==fixes.length)throw Error('航迹点与观测记录不一致');
    const [lon,lat]=coordinates[0];
    if(!coordinates.some(([x,y])=>x!==lon||y!==lat))continue;
    const {name,category}=fixes.at(-1);
    features.push({type:'Feature',id:mmsi,geometry:{type:'LineString',coordinates},properties:{
      mmsi,name,category,reports:fixes.length,reportedUTC:fixes.map(r=>new Date(r.reported).toISOString()),
      sogKn:fixes.map(r=>r.sog)
    }});
  }
  summary.withDisplacement=features.length;
  return {summary,tracks:{type:'FeatureCollection',attribution:{...credit,
    changes:credit.changes+' 相同 MMSI 按报告时间连接，只保留有坐标变化的序列。'},features}};
}
