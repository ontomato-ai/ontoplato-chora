import distance from '@turf/distance';
import {calculate} from '../spatial.mjs';
import {processGeometry,hierarchy} from '../../src/analysis/geometry.mjs';

const pt=d=>[d.longitude,d.latitude];
const byId=rows=>new Map(rows.map(d=>[d.id,d]));
const sum=(a,fn)=>a.reduce((s,v)=>s+fn(v),0);
const pts=a=>a.map(d=>({id:d.id,geometry:{type:'Point',coordinates:pt(d)}}));
const meters=(a,b)=>distance(pt(a),pt(b),{units:'meters'});
const assert=(v,msg)=>{if(!v)throw Error(msg)};
const coverage=[2,3,5,11,15,16,17,18,19,20,21,22,24,30,47,52,54,59,60];
const areas=[1,6,7,9,10,23,25,26,27,29,38,49,51,56,57,58];
const network=[14,31,32,33,34,37,50,55];
const subset=(n,...list)=>list.includes(n);
export function entry(n){
 return coverage.includes(n)?'coverage':areas.includes(n)?'areas':network.includes(n)?'network':
   subset(n,35,36,46)?'air':'selection';
}
export function sourcesFor(n){
 if(!Number.isInteger(n)||n<1||n>60)throw Error('专题编号无效');
 if(n===14)return ['hub','flow'];
 if(subset(n,42,47,55))return ['power','line'];
 if(subset(n,4,28,40,41,45,53))return n===40?['device','eventLog']:['device'];
 if(entry(n)==='network')return ['road','outline',...n===37?['vehicle','track']:[]];
 const city=['outline','road','zone'];
 if(entry(n)==='air')return [...city,'monitor','air'];
 if(subset(n,1,10,26,27,29,38,49,51))return [...city,'facility',...n===1?['monitor']:[]];
 if(subset(n,23,25,57,58))return city;
 return [...city,'store',...subset(n,8,12,13,17,18,39,48,56)?[]:['demand']];
}
function sourceContext(data){
 const sources=Object.entries(data).map(([id,rows])=>({id,key:'id',...('geometry'in rows[0]?{geometry:'geometry'}:{x:'longitude',y:'latitude'})}));
 return (op,from,params={})=>calculate({sources,data},{op,from,...params});
}
function cityView(data){
 const city={};
 if(data.outline)city.outline=data.outline[0].geometry;
 if(data.zone)city.zones=data.zone;
 if(data.road)city.roads=data.road.filter(d=>d.kind!=='支路').map(d=>[d.geometry.coordinates[0],d.geometry.coordinates.at(-1),+(d.kind==='快速路')]);
 return city;
}
function demandView(data){
 const indices=new Map(data.zone.map((d,i)=>[d.id,i]));
 return data.demand.map(d=>{
  const idx=indices.get(d.zone_id);
  assert(idx!==undefined&&d.orders>=0&&d.people>=0&&d.nearest_m>=0&&d.second_m>=d.nearest_m,'需求归属、数值或距离不完整。');
  return [...pt(d),d.orders,d.people,idx,d.nearest_m,d.second_m,d.id];
 });
}
function verifyDistances(data){
 for(const q of data.demand){
  let a=Infinity,b=Infinity;
  for(const d of data.centers){
   const m=meters(q,d);
   if(m<a){b=a;a=m}else if(m<b)b=m;
  }
  // The two registered fields are rounded to millimetres when the simulated table is produced.
  assert(+a.toFixed(3)===q.nearest_m&&+b.toFixed(3)===q.second_m,'最近店距离已变化，请先重新核实覆盖数据。');
 }
}
function service(data,calc,radii){
 verifyDistances(data);
 const cover=radii.map(radius=>{
  const {geometry,areaM2,coveredM2,blindM2,coverage,uncovered}=calc('coverage','outline',{to:'centers',radius});
  const rows=data.demand.filter(d=>d.nearest_m<=radius);
  return {geometry,areaM2,coveredM2,blindM2,coverage,uncovered,radius,disks:calc('buffers','centers',{radius}),
    points:rows.length,overlap:rows.filter(v=>v.second_m<=radius).length,orders:sum(rows,d=>d.orders),people:sum(rows,d=>d.people)};
 });
 return {cover,totals:{points:data.demand.length,orders:sum(data.demand,d=>d.orders),people:sum(data.demand,d=>d.people)}};
}
function pairs({demand,options},radius){
 const missing=demand.filter(v=>v.nearest_m>radius),index=byId(missing);
 const gains=options.map(s=>({id:s.id,rent:s.rent,ids:missing.filter(q=>meters(s,q)<=radius).map(d=>d.id)}));
 const plans=[];
 for(const [i,g] of gains.entries())for(const h of [null,...gains.slice(i+1)]){
  const ids=[...new Set([...g.ids,...h?.ids??[]])];
  plans.push({keys:h?[g.id,h.id]:[g.id],rent:g.rent+(h?.rent??0),gain:sum(ids,id=>index.get(id).orders),ids});
 }
 return plans.sort((a,b)=>b.gain-a.gain||a.rent-b.rent);
}
function areaGroup(zone,calc){
 const sorted=[...zone].sort((a,b)=>b.people-a.people);
 const focus=sorted.find(v=>v.services>5);
 assert(focus,'无符合演示范围的社区。');
 const ring=z=>z.geometry.coordinates[0];
 const shares=z=>ring(z).filter(p=>ring(focus).some(q=>p[0]===q[0]&&p[1]===q[1])).length>=2;
 const join=[focus,...sorted.filter(z=>z!==focus&&shares(z)).slice(0,3)].map(d=>d.id);
 assert(join.length===4,'缺少相邻的社区面。');
 return {focus:focus.id,join,joined:calc('union','zone',{ids:join})};
}
function coverageView(n,data,calc,settings){
 if(n===47)return {energy:data.power,line:data.line};
 const {centers,options}=data;
 if(subset(n,17,18))return {centers,options,nearest:calc('nearestEach','options',{to:'centers'})};
 const d=demandView(data);
 const out={d,centers,options};
 if(n===30){
  out.greedy=calc('sites','demand',{to:'options',radius:1000,measure:'orders',limit:5}).selected;
  assert(out.greedy.length===5,'候选点不足以生成五轮结果。');
  out.totals={orders:sum(data.demand,r=>r.orders)};
  return out;
 }
 Object.assign(out,service(data,calc,settings.radii));
 if(n===2)out.store=data.store;
 if(subset(n,15,16,52))out.plans=pairs(data,800);
 if(n===24){
  const {join,joined}=areaGroup(data.zone,calc);
  out.join=join;out.joinArea=joined.areaM2;
  out.cut=out.cover.map(v=>sourceContext({zone:data.zone,gap:[{id:'g',geometry:v.uncovered}]})('intersection','zone',{ids:join,to:'gap'}));
 }
 return out;
}
function areaView(n,data,calc,settings){
 if(subset(n,6,7,9)){
  const op=n===7?'Quadbin':'H3',resolution=settings.resolution;
  const bins=calc(op,'demand',{resolution,includeGeometry:true}),index=byId(data.demand);
  for(const v of bins)v.orders=sum(v.ids,id=>index.get(id).orders);
  assert(sum(bins,d=>d.count)===index.size,'网格成员与输入点数不一致。');
  return {d:demandView(data),bins,centers:data.centers};
 }
 if(n===56)return {centers:data.centers,hull:[4000,5000].map(maxEdge=>processGeometry(pts(data.centers),{op:'concave',maxEdge})[0])};
 if(n===57)return {simple:[60,150,300].map(tolerance=>processGeometry(data.outline,{op:'simplify',tolerance})[0])};
 if(n===58)return {fill:hierarchy(data.outline,{grid:'H3',gridAction:'fill',resolution:settings.resolution})};
 const out={...areaGroup(data.zone,calc),areas:calc('area','zone')};
 if(data.facility){
  const regions=calc('regions','facility',{to:'zone'}),index=byId(data.facility);
  assert(sum(regions,v=>v.count)===index.size&&regions.every((d,i)=>d.count===data.zone[i].services&&d.ids.every(id=>index.get(id)?.zone_id===d.id)),'设施落区与关联记录不一致。');
  out.facility=data.facility;
 }
 if(n===1)out.monitor=data.monitor;
 if(n===29)out.db=calc('clusters','facility',{radius:380,minPoints:7});
 return out;
}
function transport(n,data,calc,settings){
 const {start,end,origin,stops}=settings.network;
 const p={startField:'start_node',endField:'end_node',bidirectional:true,cost:'seconds',start};
 const result={links:data.road};
 if(subset(n,32,33,50))result.routes=['morning_s','day_s','evening_s','night_s'].map(secondsField=>{
  const q={...p,secondsField};
  return {best:calc('route','road',{...q,end}),short:calc('route','road',{...q,end,cost:'meters'}),
    tour:calc('tour','road',{...q,stops,returnToStart:true})};
 });
 if(n===34)result.iso=settings.minutes.map(t=>calc('isochrone','road',{...p,start:origin,seconds:t*60,secondsField:'morning_s'}));
 return result;
}
function tracks(data){
 const fleet=data.vehicle;
 const index=new Map(fleet.map(d=>[d.id,[]]));
 for(const d of data.track)index.get(d.vehicle_id)?.push(d);
 const step=data.track.length/fleet.length;
 assert(Number.isInteger(step),'逐车采样数不一致。');
 const track=[];let start;
 for(const v of fleet){
  const rows=index.get(v.id).sort((a,b)=>a.frame-b.frame);
  assert(rows.length===step,'车队轨迹不完整。');
  start??=Date.parse(rows[0].observed_at);
  for(const [i,d] of rows.entries()){
   const code=['行驶','卸货','异常停留'].indexOf(d.state);
   assert(code>=0&&d.frame===i&&Date.parse(d.observed_at)===start+10000*i,'轨迹时间、编号或状态不一致。');
   track.push([...pt(d),code]);
  }
 }
 return {fleet,track,step,start};
}
function air(data){
 const sites=data.monitor,index=new Map(sites.map((d,i)=>[d.id,i])),size=sites.length;
 let start=Infinity;
 for(const d of data.air)start=Math.min(start,Date.parse(d.observed_at));
 const values=new Array(data.air.length),events=new Array(data.air.length);
 for(const d of data.air){
  const h=(Date.parse(d.observed_at)-start)/3600000,j=index.get(d.site_id),i=h*size+j;
  assert(j!==undefined&&Number.isInteger(h)&&i>=0&&i<values.length&&values[i]===undefined&&d.pm25>=0,'站点时序重复、缺失或数值无效。');
  values[i]=d.pm25;events[i]=+(d.event!=='常态');
 }
 assert(values.length===size*30*24&&(start+28800000)%86400000===0,'模拟时序须为完整的北京时间自然月样本（连续 30 天）。');
 return {sites,values,events,start};
}
function extraView(n,data,calc,settings){
 if(n===14){
  const hubs=byId(data.hub);
  assert(data.flow.every(v=>hubs.has(v.origin)&&hubs.has(v.dest)&&v.tons>=0),'货运端点或数值不完整。');
  return {hub:data.hub,flow:data.flow};
 }
 if(subset(n,42,55)){
  const power=data.power,line=data.line;
  return {power,line,...n===55?{project:processGeometry(pts(power),{op:'transform'})}:{}};
 }
 if(n===37)return tracks(data);
 if(entry(n)==='network')return transport(n,data,calc,settings);
 if(entry(n)==='air')return air(data);
 if(data.device){
  if(n===40){
   const ids=byId(data.device);
   assert(data.eventLog.every(h=>Number.isFinite(Date.parse(h.observed_at))&&ids.has(h.asset_id)),'明细时间或对象关联无效。');
  }
  return {nodes:data.device,log:data.eventLog,...n===28?{hot:calc('hotspots','device',{measure:'load_pct',radius:165})}:{}};
 }
 return data.demand?{d:demandView(data)}:{store:data.store,centers:data.centers};
}
export function compute(n,rows,profile,settings){
 const data={...rows};
 for(const role of sourcesFor(n))assert(Array.isArray(data[role])&&data[role].length,'专题来源为空，无法计算。');
 if(data.store){
  data.centers=data.store.filter(s=>s.brand===profile.brand&&s.status==='营业');
  data.options=data.store.filter(s=>s.brand===profile.brand&&s.status==='候选');
  assert(data.centers.length===55&&data.options.length===14,'营业和候选门店的范围已变化。');
 }
 if(data.power)data.power=[...data.power].sort((a,b)=>+(b.kind==='汇集站')-+(a.kind==='汇集站'));
 if(data.device)assert(data.device.every(d=>profile.assets.states.includes(d.status)),'出现未登记的对象状态。');
 const calc=sourceContext(data);
 const common={n,label:profile.label,scene:profile.views[n-1].scene,entry:entry(n),settings,...data.device?{assets:profile.assets}:{},...cityView(data)};
 const extra=entry(n)==='coverage'?coverageView(n,data,calc,settings):
  entry(n)==='areas'?areaView(n,data,calc,settings):extraView(n,data,calc,settings);
 return {...common,...extra};
}
