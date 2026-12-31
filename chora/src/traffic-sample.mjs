import {stations} from './data.mjs';

// Synthetic two-hour observations. Row totals reproduce the station sample's daily volumes.
export const hours=['08:00','10:00','12:00','14:00','16:00','18:00'];
export const categories=['commute','campus','leisure'];
const profiles=[
  ['中关村','commute',[36,12,0,0,8,28]],['五道口','campus',[0,12,22,19,10,0]],
  ['苏州街','leisure',[0,0,8,10,14,16]],['海淀黄庄','commute',[32,8,0,0,8,24]],
  ['知春里','commute',[25,5,0,0,5,20]],['人民大学','campus',[0,9,12,10,8,0]],
  ['北京大学东门','campus',[0,12,20,21,14,0]],['知春路','leisure',[0,0,10,12,16,20]]
];
export const traffic=profiles.map(([name,category,volumes])=>{
  const station=stations.find(s=>s.name===name);
  if(!station||volumes.length!==hours.length||volumes.reduce((a,b)=>a+b,0)!==station.value)throw Error('Invalid station profile: '+name);
  return {...station,category,volumes};
});
export const bins=[{key:'low',label:'0–39',min:0,max:40},{key:'medium',label:'40–59',min:40,max:60},{key:'high',label:'60–79',min:60,max:80},{key:'top',label:'80+',min:80,max:Infinity}];
export function summarize({category,from,to,binKey}){
  const rows=traffic.map(row=>({...row,value:row.volumes.slice(from,to+1).reduce((a,b)=>a+b,0)}));
  const inCategory=row=>category===null||row.category===category;
  const inBin=(row,bin)=>!bin||(row.value>=bin.min&&row.value<bin.max);
  const activeBin=bins.find(b=>b.key===binKey);
  const points=rows.filter(row=>row.value>0&&inCategory(row)&&inBin(row,activeBin));
  const arcs=points.filter(row=>row.name!==stations[0].name).map(row=>({source:stations[0].position,target:row.position,name:stations[0].name+' → '+row.name,value:row.value}));
  return {points,arcs,total:points.reduce((a,b)=>a+b.value,0),
    pie:categories.map(key=>rows.filter(r=>r.category===key&&inBin(r,activeBin)).reduce((s,r)=>s+r.value,0)),
    timeline:hours.map((_,i)=>rows.filter(r=>inCategory(r)&&inBin(r,activeBin)).reduce((s,r)=>s+r.volumes[i],0)),
    histogram:bins.map(b=>({...b,count:rows.filter(r=>r.value>0&&inCategory(r)&&inBin(r,b)).length}))};
}
