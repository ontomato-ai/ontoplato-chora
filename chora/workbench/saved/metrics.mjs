import {reportTime} from '../../src/device-crossfilter.mjs';
import inside from '@turf/boolean-point-in-polygon';
import {coordinates} from '../../src/spatial-assets.mjs';

function hourlyRows(hours){
  if(!hours.size)return [];
  const times=[...hours.keys()].map(key=>Date.parse(key)).sort((a,b)=>a-b);
  const rows=[];
  for(let t=times[0];t<=times.at(-1);t+=3600000){
    const dimension=new Date(t+8*3600000).toISOString().slice(0,19)+'+08:00';
    rows.push({dimension,measure:hours.get(dimension)??0});
  }
  return rows;
}

export function liveMetrics(nodes, devices, inspections, ring) {
  const attributes=new Map(devices.map(row=>[String(row.primaryKey),row.fields]));
  const locations = new Map(devices.map(row => [String(row.primaryKey), coordinates(row.fields,{longitude:'longitude',latitude:'latitude'})]));
  const geometry = ring && {type:'Polygon', coordinates:[ring]};
  const hours = new Map(), categories = new Map(), points = [], details = [];
  for (const report of inspections) {
    const {pump_id, created_at, note, order_id} = report.fields;
    const time = reportTime(created_at);
    if (!time || !pump_id) throw Error('巡检记录缺少可读的时间或设备编号');
    const device = String(pump_id), xy = locations.get(device);
    if (geometry && (!xy || !inside(xy, geometry))) continue;
    const period = time.slice(0,13).replace(' ','T') + ':00:00+08:00';
    hours.set(period, (hours.get(period) ?? 0) + 1);
    if (!categories.has(period)) categories.set(period,new Map());
    const counts = categories.get(period);
    counts.set(device,(counts.get(device) ?? 0) + 1);
    if (xy) points.push({period,device,longitude:xy[0],latitude:xy[1]});
    details.push({report:report.primaryKey,device,period,time:time.replace(' ','T')+'+08:00',note,order:order_id,orderType:'pump_demo_order'});
  }
  const rowsByType = {
    TimeDistribution:hourlyRows(hours),
    CategoryShare:[...categories].flatMap(([period,counts])=>[...counts].map(([dimension,measure])=>({period,dimension,measure}))),
    DevicePoints:points, InspectionReports:details,
  };
  return Object.fromEntries(nodes.map(node=>{
    const fields=Object.entries(node.config).filter(([key])=>!['infoMode','infoHover','infoTitle','infoTheme','infoFields'].includes(key));
    const rows=rowsByType[node.component.split(':')[1]].map(row=>Object.fromEntries(fields.map(([role,key])=>[key,row[role]??null])));
    const columns=fields.map(([role,key])=>({key,label:({device:'设备编号',longitude:'经度',latitude:'纬度'})[role]??key}));
    if(node.component.endsWith(':DevicePoints')){
      for(const [key,label] of [['name','设备名称'],['alarm_state','告警状态']]){
        if(columns.some(c=>c.key===key)||!devices.some(d=>Object.hasOwn(d.fields,key)))continue;
        columns.push({key,label});
        for(const row of rows)row[key]=attributes.get(row[node.config.device])?.[key]??null;
      }
    }
    return [node.id,{columns,rows,truncation:null}];
  }));
}
