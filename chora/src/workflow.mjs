import {readBoundaries,regionCounts} from './region-analysis.mjs';
import {aggregateGrid,defaultGridLevel,gridLevels} from './quadbin-grid.mjs';
import {reportMinute} from './device-crossfilter.mjs';
export const ports={device:[],inspection:[],join:['device','inspection'],filter:['source'],grid:['source'],map:['source'],pie:['source'],time:['source'],region:['source']};
export const deviceFields={id:'id',name:'name',alarm_state:'status',latitude:'latitude',longitude:'longitude'};
export const inspectionFields={id:'id',pump_id:'device',created_at:'time',note:'note',order_id:'order'};
export const columns=[...Object.keys(deviceFields).map(k=>'device.'+k),...Object.keys(inspectionFields).map(k=>'inspection.'+k)];
export const newFlow=()=>({version:1,nodes:{},left:'id',right:'pump_id',field:'device.id',value:''});
export function sources(target,port){
  if(target==='join')return [port];
  if(target==='grid'||target==='region')return ['device','join','filter'];
  if(target==='map')return ['device','inspection','join','filter','grid','region'];
  if(target==='filter')return ['device','inspection','join'];
  return ['device','inspection','join','filter'];
}
export function validFlow(f){
  if(f?.boundaries!==undefined){try{readBoundaries(f.boundaries)}catch{return false}}
  return f?.version===1&&(f.gridLevel===undefined||gridLevels.includes(f.gridLevel))&&f.nodes&&Object.hasOwn(deviceFields,f.left)&&Object.hasOwn(inspectionFields,f.right)&&columns.includes(f.field)&&typeof f.value==='string'&&f.value.length<=160&&Object.entries(f.nodes).every(([k,n])=>Object.hasOwn(ports,k)&&n&&[n.x,n.y].every(v=>Number.isFinite(v)&&v>=0&&v<=80)&&n.inputs&&Object.entries(n.inputs).every(([p,s])=>ports[k].includes(p)&&sources(k,p).includes(s)&&Object.hasOwn(f.nodes,s)));
}
export function cell(row,key){
  const [side,field]=key.split('.');
  return row[side]?.[(side==='device'?deviceFields:inspectionFields)[field]];
}
export const bucketOf=(row,bucket)=>reportMinute(row.inspection?.time)?.slice(0,{minute:16,hour:13,day:10}[bucket]);
export function executeFlow(d,devices,inspections,category=null,start='',end='',regionId=null){
  const f=d.workflow,n=f.nodes,out={};
  const input=(k,p='source')=>out[n[k]?.inputs[p]]||[];
  out.device=n.device?devices.map(device=>({device})):[];
  out.inspection=n.inspection?(inspections||[]).map(inspection=>({inspection})):[];
  const index=new Map();out.join=[];
  for(const {inspection} of input('join','inspection')){
    const key=inspection[inspectionFields[f.right]];
    if(key==null||key==='')continue;
    if(!index.has(key))index.set(key,[]);index.get(key).push(inspection);
  }
  for(const {device} of input('join','device')){
    for(const inspection of index.get(device[deviceFields[f.left]])||[])out.join.push({device,inspection});
  }
  out.filter=input('filter').filter(r=>!f.value||String(cell(r,f.field)??'')===f.value);
  const regionMap=n.map?.inputs?.source==='region';
  const chosen=regionMap&&f.boundaries?.features.find(feature=>feature.id===regionId);
  const membership=chosen?regionCounts(input('region'),{features:[chosen]}).matched:null;
  const deviceIds=membership&&new Set(membership.map(r=>r.device.id));
  const inRegion=r=>!deviceIds||deviceIds.has(r.device?.id??r.inspection?.device);
  const shown=[...d.layout.left,...d.layout.right];
  const matchesCategory=r=>category===null||!shown.includes('pie')||!d.publish.pie||cell(r,'device.'+d.pieField)===category;
  const inRange=r=>{const b=bucketOf(r,d.bucket);return b&&(!start||b>=start)&&(!end||b<=end)};
  const timeDevices=new Set(input('time').filter(inRange).map(r=>r.device?.id??r.inspection?.device));
  const matchesTime=r=>!(start||end)||!shown.includes('time')||!d.publish.time||timeDevices.has(r.device?.id);
  const unique=rows=>[...new Map(rows.filter(r=>r.device).map(r=>[r.device.id,r.device])).values()];
  const spatialRows=key=>input(key).filter(r=>matchesCategory(r)&&matchesTime(r)&&
    (!r.inspection||!(start||end)||!shown.includes('time')||!d.publish.time||inRange(r)));
  const gridRows=spatialRows('grid');
  const regions=regionCounts(spatialRows('region'),n.region?f.boundaries:null);out.region=regions.areas;
  out.grid=aggregateGrid(gridRows,f.gridLevel??defaultGridLevel);
  const gridMap=n.map?.inputs?.source==='grid';
  const map=unique(regionMap?regions.matched.filter(inRegion):gridMap?gridRows:input('map').filter(r=>matchesTime(r)&&matchesCategory(r)));
  const pie=unique(input('pie').filter(r=>inRegion(r)&&matchesTime(r)));
  const inspectionsById=new Map();
  for(const r of input('time').filter(r=>inRegion(r)&&matchesCategory(r))){
    if(r.inspection&&bucketOf(r,d.bucket))inspectionsById.set(r.inspection.id,r.inspection);
  }
  const reports=[...inspectionsById.values()].map(r=>({...r,minute:bucketOf({inspection:r},d.bucket)}));
  const aggregate=(rows,key)=>{const counts=new Map();for(const row of rows){const v=key(row);counts.set(v,(counts.get(v)||0)+1)}return [...counts].map(([value,count])=>({value,count}))};
  out.map=regionMap?out.region:gridMap?out.grid:map.map(device=>({device}));out.pie=aggregate(pie,r=>r[deviceFields[d.pieField]]);out.time=aggregate(reports,r=>r.minute).sort((a,b)=>a.value.localeCompare(b.value));
  return {out,map,pie,reports,grid:regionMap?out.region:gridMap?out.grid:[]};
}
