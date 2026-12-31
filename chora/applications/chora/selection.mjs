import {gridDifference} from './grid-difference.mjs';
import {compareRows} from '../../src/multi/attention.mjs';
import {insights} from './insights.mjs';
import {spatialIndex,tiles} from '../../src/multi/model.mjs';

// Cap only the public page summary. The component keeps the full list in memory.
const maxEvidence=30, maxText=96;
const text=v=>typeof v==='string'?v.replace(/[\u0000-\u001f]/g,' ').slice(0,maxText):'';
const key=v=>typeof v==='string'&&v.length<=maxText?v:Number.isSafeInteger(v)?String(v):null;
const states=['告警','离线','检修','在线'];
const pickStatus=v=>states.includes(v)?v:'未知';

export function mockOrders(raw,domain){
  if(!raw)return null;
  let data;
  try{data=JSON.parse(raw)}catch{return null}
  if(data?.domain!==String(domain)||data.kind!=='模拟工单'||data.type!=='atlas_device'||!Array.isArray(data.orders))return null;
  if(data.orders.some(o=>!o||!/^SIM-\d+$/.test(o.id)||!/^A\d+$/.test(o.device)||
    ![o.kind,o.subject,o.status].every(v=>text(v)&&text(v)===v)))return null;
  if(new Set(data.orders.map(o=>o.id)).size!==data.orders.length)return null;
  return data.orders;
}
function filtersFor(state){
  const labels=[];
  for(const f of state.filters.values()){
    if(f.kind==='draw')continue;
    const source=state.p.sources.find(s=>s.id===f.source);
    const name=source?.display?.labels?.[f.field]||f.field||f.owner;
    const values=f.values??f.bounds;
    labels.push({name:text(name),label:text(f.label),type:f.kind||'筛选',
      ...(Array.isArray(values)?{values:values.slice(0,maxEvidence).map(v=>text(String(v))),total:values.length}:{})});
  }
  return labels;
}
function groupFor(state,layer,draws){
  if(layer.visible===false||tiles(layer.type))return;
  const source=state.p.sources.find(s=>s.id===layer.source);
  const view=state.views.value[layer.id];
  if(!view||!source?.geometry&&!(source?.x&&source?.y))return;
  const draw=draws.find(d=>d.owner===layer.map);
  if(!draw)return;
  const rows=spatialIndex(view.rows,source)(draw.geometry);
  const info={map:layer.map,layer:layer.id,name:layer.name||layer.id,count:rows.length};
  return {source,layer,rows,info};
}
export function groupsFor(state){
  if(Object.values(state.loading).some(Boolean)||Object.keys(state.errors).length)return [];
  const draws=[...state.filters.values()].filter(f=>f.kind==='draw'&&f.geometry?.type==='Polygon');
  if(!draws.length)return [];
  return state.p.layers.map(layer=>groupFor(state,layer,draws)).filter(Boolean);
}
export function selectionRows(state){
  return groupsFor(state).map(g=>g.info);
}
function objectFor(group,row,orders){
  const {source,layer}=group;
  const id=key(row[source.key]);
  const device=source.kind==='ontology'&&source.type==='atlas_device'&&source.key==='id'&&/^A\d+$/.test(id);
  const kind=device?text(row.kind):'';
  const matches=device&&kind&&orders?orders.filter(o=>o.device===id&&o.kind===kind):[];
  const status=device?pickStatus(row.status):null;
  return {row,layer,id,kind,device,status,orders:matches,alert:status==='告警'||status==='离线',
    building:device?text(row.building):'',name:text(row.name)||id||'缺少标识'};
}
function countsFor(items){
  return Object.fromEntries([...states,'未知'].map(status=>[status,items.filter(x=>x.status===status).length]));
}
function facts(items,enabled){
  const devices=items.filter(x=>x.device);
  const ids=new Set(devices.map(d=>d.id));
  const distinct=[...new Map(devices.map(d=>[d.id,d])).values()];
  const orders=distinct.flatMap(o=>o.orders);
  const available=enabled&&distinct.length>0&&distinct.every(d=>d.kind);
  const alerts=distinct.filter(d=>d.alert);
  return {deviceCount:ids.size,byStatus:countsFor(distinct),alertOrOffline:alerts.length,
    alertIds:alerts.slice(0,maxEvidence).map(x=>x.id),alertIdsLimited:alerts.length>maxEvidence,
    workOrders:available?{kind:'模拟工单',total:orders.length,items:orders.map(({id,device,subject,status})=>({id,device,subject,status}))}
      :{kind:'未绑定工单，无法判断'}};
}
function evidence(item){
  const {id,kind,status,building,layer,name}=item;
  return item.device?{id,kind,status,building}:{id,name,layer:layer.id};
}
// Compare only unambiguous layer pairs. Point and arc representations can share rows.
function selectionDifferences(maps,groups){
 if(maps.length!==2)return [];
 const [left,right]=maps.map(m=>groups.filter(g=>g.layer.map===m.id));
 const same=(a,b)=>a.source.id===b.source.id&&a.layer.type===b.layer.type&&
   a.layer.where===b.layer.where&&a.layer.equals===b.layer.equals;
 return left.flatMap(a=>{
   const matches=right.filter(b=>same(a,b));
   if(matches.length!==1||left.filter(b=>same(a,b)).length!==1)return [];
   const b=matches[0];
   return [{type:a.layer.type,leftLayer:a.layer.id,rightLayer:b.layer.id,
     leftCount:a.info.count,rightCount:b.info.count,rightMinusLeft:b.info.count-a.info.count}];
 });
}
export function focusCounts(layer,rows){
  const focus=layer.metricFocus;
  if(layer.visible===false||layer.type!=='Point'||!Array.isArray(rows)||!focus?.criteria?.length)return {};
  const {valid,hits}=compareRows(rows,focus.criteria,focus.logic);
  return {criteriaCounts:{valid:valid.length,matched:hits.length}};
}
export function selectionReport(state,orders){
  const groups=groupsFor(state);
  const items=groups.flatMap(g=>g.rows.map(row=>objectFor(g,row,orders)));
  const layers=state.p.layers.map(l=>({id:l.id,name:text(l.name),map:l.map,visible:l.visible!==false,
    type:l.type,count:state.views.value[l.id]?.rows.length??null,
    ...focusCounts(l,state.views.value[l.id]?.rows),
    ...(l.where?{field:l.where,equals:text(String(l.equals))}:{})}));
  const filters=filtersFor(state);
  const context=insights(state);
  const grids=gridDifference(state,groups,context.choices);
  const summary={...context,gridComparison:grids?.summary,title:text(state.p.title),active:state.active?.value,layers,filters,
    selectionDifferences:selectionDifferences(state.p.maps,groups),
    rows:groups.map(g=>g.info),drawn:groups.length>0,
    objects:items.slice(0,maxEvidence).map(evidence),objectsLimited:items.length>maxEvidence,
    ...facts(items,orders!==null)};
  return {items,summary,grids};
}
