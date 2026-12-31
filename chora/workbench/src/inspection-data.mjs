import inside from '@turf/boolean-point-in-polygon';
import {pointFeatures} from '../../src/point-data.mjs';
import {chartSeries,periodShare} from '../../src/metric-series.mjs';

export function linkedInspection(plan){
  const find=(...types)=>plan.nodes.find(n=>types.includes(n.component.split(':')[1]));
  const trend=find('TimeDistribution'),rank=find('CategoryShare','CategoryList');
  const map=find('ChoraFeatureSelection','DevicePoints'),table=find('InspectionReports');
  if(!trend||!rank||!map||!table||!table.config.period)return false;
  const linked=(from,to,port)=>plan.links.some(l=>l.from===from.id+'.selection'&&l.to===to.id+'.'+port);
  const extra=plan.nodes.filter(n=>![trend,rank,map,table].includes(n));
  if(!extra.every(n=>n.component.endsWith(':ChoraStyleControl')||
    (n.component.endsWith(':Formula')&&n.config.operation==='COUNT'&&n.dataset===table.dataset)))return false;
  return [map,table].every(n=>linked(trend,n,'selectedPeriod')&&linked(rank,n,'selectedDevice'))?{trend,rank,map,table}:false;
}

export function inspectionData(nodes,metrics){
  const {trend,rank,map,table}=nodes;
  const points=pointFeatures(metrics[map.id],map.config);
  const hours=chartSeries(metrics[trend.id],trend.config,true);
  const counts=periodShare(metrics[rank.id],rank.config,null);
  if(points.error||hours.error||counts.error)throw Error('请检查巡检时间、设备编号与坐标列绑定');
  const fields=table.config;
  const reports=metrics[table.id].rows.map(row=>({...row,[fields.device]:String(row[fields.device])}));
  return {points:points.features,invalid:points.invalid,fields,reports,
    ids:counts.series.map(row=>row.key),hours:hours.series.map(row=>row.instant),
    partial:Object.values(metrics).some(m=>m.truncation)};
}

export function scopeInspection(data,{ring,period,picked}){
  const {points,fields:f,reports,hours,ids}=data;
  const polygon=ring&&{type:'Polygon',coordinates:[ring]};
  const visible=polygon?points.filter(p=>inside(p.geometry.coordinates,polygon)):points;
  const keys=new Set(visible.map(p=>p.properties.device));
  const counts=new Map(ids.filter(id=>!polygon||keys.has(id)).map(id=>[id,0]));
  const series=new Map(hours.map(t=>[t,0]));
  const rows=[],inScope=[];
  for(const row of reports){
    const id=row[f.device], time=Date.parse(row[f.period]);
    if(polygon&&!keys.has(id))continue;
    if(!picked||id===picked)series.set(time,(series.get(time)??0)+1);
    if(period&&!(time>=period[0]&&time<=period[1]))continue;
    inScope.push(row);
    counts.set(id,(counts.get(id)??0)+1);
    if(!picked||id===picked)rows.push(row);
  }
  const context=visible.filter(p=>!period||counts.get(String(p.properties.device))>0);
  const features=context.filter(p=>!picked||String(p.properties.device)===picked);
  return {context,inScope,features,rows,counts,series:[...series].sort(([a],[b])=>a-b).map(([name,value])=>({name,value}))};
}
