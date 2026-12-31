import {compareRows} from '../../src/multi/attention.mjs';
import {displayConditions} from '../../src/multi/condition-groups.mjs';
import {metricTitle} from '../../src/metric-title.mjs';
import {identityOf} from './object-identities.mjs';
import {beijingTime} from '../../src/beijing-time.mjs';
import {groupsFor} from './selection.mjs';

const clean=value=>String(value??'').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/gu,' ').trim().slice(0,96);
const position=p=>Array.isArray(p)&&p.length===3&&typeof p[0]==='string'&&!!p[0]&&
 Number.isFinite(p[1])&&Math.abs(p[1])<=180&&Number.isFinite(p[2])&&Math.abs(p[2])<=90;

function layerRows(state,objects,layer,source,side,layers,draws){
 const rows=state.views.value[layer.id]?.rows;
 if(!Array.isArray(rows))return;
 const key=objects?.tracking?.[side]?.key??identityOf(source).key;
 const byId=new Map(rows.map(r=>[String(r[key]),r]));
 if(!key||byId.size!==rows.length||rows.some(r=>r[key]==null))return;
 const selected=draws.find(g=>g.layer.id===layer.id);
 const snapshot=objects?.schema===2&&layers.length===1?objects.sides[side]:null;
 const points=selected?.rows??(snapshot?snapshot.map(([id])=>byId.get(id)):rows);
 if(points.some(r=>!r))return;
 return {rows,key,points,snapshot};
}

function observedTime(value){
 const text=beijingTime(value);
 return text?text.replace(/:00$/,'')+'（北京时间）':clean(value);
}
function explainLayer(layer,data,source,side,i){
 const {rows,key,points}=data;
 const focus=layer.metricFocus,listed=!focus?.criteria?.length;
 const criteria=listed?(layer.measure&&layer.measure!=='$count'?[{field:layer.measure}]:[]):focus.criteria;
 const {valid,hits,limits}=listed?{valid:[],hits:[],limits:[]}:compareRows(rows,criteria,focus.logic);
 const complete=new Set(valid),matches=new Set(hits);
 const fields=criteria.map(({field,order,op,baseline},j)=>({
   name:metricTitle(clean(source.display?.labels?.[field]))?.replace(/^pm(25|10)$/i,(_,n)=>n==='25'?'PM2.5':'PM10')||'指标'+(j+1),
   sign:op==='ge'?'≥':op==='le'?'≤':order==='high'?'>':'<',
   base:op?'':baseline==='mean'?'均值':'中位数',limit:limits[j]??(op&&Number.isFinite(criteria[j].limit)?criteria[j].limit:null)
 }));
 const labels=fields.map(({name,sign,base,limit})=>name+' '+sign+' '+base+(limit??'未确定'));
 const rule=listed?'':displayConditions(labels,focus.logic);
 const logic=listed?'':displayConditions(fields.map((_,j)=>'指标'+(j+1)),focus.logic);
 const counts=[0,0,0],groups=[[],[],[]];
 const time=source.time??(Object.hasOwn(source.display?.labels??{},'observed_at')?'observed_at':null);
 for(const [index,row] of points.entries()){
   const status=listed?0:!complete.has(row)?2:matches.has(row)?0:1;
   const point=source.x&&source.y?[String(row[key]),row[source.x],row[source.y]]:data.snapshot?.[index];
   if(!position(point))return;
   const name=clean(row[layer.infoTitle]??row.name??row[source.key])||'点位'+(index+1);
   const values=criteria.map(({field})=>Number.isFinite(row[field])?row[field]:null);
   counts[status]++;
   groups[status].push({index:index+1,name,values,point,...time&&row[time]!=null?{time:observedTime(row[time])}:{}});
 }
 return {side,mapIndex:i,map:layer.map,layer:layer.id,source:layer.source,
   title:clean(layer.name)||clean(source.name)||'点图层',listed,rule,logic,fields,counts,groups};
}

export function pointProof(state,objects){
 if(objects&&objects.schema!==2||objects&&objects.sides.length!==state.p.maps.length||
   Object.values(state.loading??{}).some(Boolean)||Object.keys(state.errors??{}).length)return;
 const draws=state.filters?groupsFor(state):[];
 const proof=[];
 for(const [i,map] of state.p.maps.entries()){
   const layers=state.p.layers.filter(l=>l.map===map.id&&l.visible!==false&&['Point','Column'].includes(l.type));
   const side=state.p.maps.length===1?'地图':i?'右图':'左图';
   for(const layer of layers){
     const source=state.p.sources.find(s=>s.id===layer.source);
     if(!source?.key||source.kind&&source.kind!=='ontology')continue;
     const data=layerRows(state,objects,layer,source,i,layers,draws);
     if(!data)continue;
     const part=explainLayer(layer,data,source,side,i);
     if(part)proof.push(part);
   }
 }
 if(proof.length)return proof;
}

// Resolve the exact recorded occurrence. A display name is never a join key.
export function proofLocation(plan,frame,part,group,index){
 const s=frame.proof?.[part],row=s?.groups?.[group]?.[index];
 if(!row)return;
 const side=s.mapIndex??(s.side==='右图'?1:0);
 const map=plan.maps[side];
 if(!map||map.id!==frame.maps?.[side]?.id)return;
 const layers=plan.layers.filter(l=>l.map===map.id&&['Point','Column'].includes(l.type));
 const layer=s.layer?layers.find(l=>l.id===s.layer&&l.source===s.source&&l.map===s.map):layers.length===1?layers[0]:null;
 if(!layer)return;
 const point=row.point??frame.objects?.sides?.[side]?.[row.index-1];
 if(position(point))return {side,point};
}
