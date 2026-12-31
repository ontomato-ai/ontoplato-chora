import {coordinates} from './spatial-assets.mjs';

export function pointFeatures(metric,config,selected,selectedDevice){
  const keys=new Set(metric.columns.map(c=>c.key));
  const required=[config.device,config.longitude,config.latitude];
  if(required.some(k=>!keys.has(k))||new Set(required).size!==3||
    (config.period&&!keys.has(config.period))||(selected!=null&&selected!==''&&!config.period))return {error:true};
  const devices=new Map();let invalid=0;
  for(const row of metric.rows){
    if(selected!=null&&selected!==''&&row[config.period]!==selected)continue;
    if(selectedDevice!=null&&String(row[config.device])!==selectedDevice)continue;
    const id=row[config.device],position=coordinates(row,config);
    if(!position||!['number','string'].includes(typeof id)||!String(id).trim()){invalid++;continue}
    if(devices.has(id))continue;
    devices.set(id,{type:'Feature',properties:{device:id},geometry:{type:'Point',coordinates:position}});
  }
  return {features:[...devices.values()],invalid};
}
