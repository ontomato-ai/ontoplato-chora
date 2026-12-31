import {joinPath} from './join-path.mjs';
import {condition} from './join-condition.mjs';
import {crossesArea} from './line-crossing.mjs';
import rbush from '@turf/geojson-rbush';
import {feature} from '@turf/helpers';
import intersects from '@turf/boolean-intersects';
import inside from '@turf/boolean-point-in-polygon';
import distance from '@turf/distance';
import {shape} from '../src/multi/model.mjs';
import {describe} from '../portable/new-map.mjs';
import {loadMapSources} from './sources.mjs';
import {resolveSpec} from './personal-map.mjs';

function ensure(ok){
 if(!ok)throw Error('请核对关联方式、键、空间字段和统计口径');
}
const modes={key:/关联|连接|匹配/,within:/范围内|落在|包含|境内|边界内|区内|内部/,crosses:/穿过|穿越|贯穿/,intersects:/相交|交叠/,radius:/半径|范围内|周边|周围\s*\d+(?:\.\d+)?\s*(?:千米|公里|米)|米内/,nearest:/最近/};
const operations={sum:/总和|合计|求和/,avg:/平均|均值/,min:/最低|最小/,max:/最高|最大/};
export function checkJoin(j,q,depth=0){
 ensure(j&&typeof j.type==='string'&&typeof j==='object'&&typeof j.op==='string'&&Object.hasOwn(modes,j.op));
 const fields=['join','filter','type','cue','op','keep','stat','value',...(j.op==='key'?['field','key']:j.op==='radius'?['meters']:[])];
 ensure(Object.keys(j).every(k=>fields.includes(k))&&/^[\w-]+$/.test(j.type)&&typeof j.cue==='string'&&j.cue.trim());
 ensure(['all','matched','unmatched'].includes(j.keep));
 if(Object.hasOwn(j,'filter'))ensure(j.filter&&typeof j.filter==='object');
 if(Object.hasOwn(j,'join')){
   if(!depth)joinPath({join:j});
   checkJoin(j.join,q,depth+1);
   ensure(j.join.keep!=='all'||j.filter);
 }
 if(q&&j.op==='radius'&&(!modes.radius.test(q)||/步行|驾车|骑行|路网|道路距离/.test(q)&&!/直线半径/.test(q)))
   throw Error('请核对距离依据，需明确周边、半径或范围内。未明确时询问是否按直线半径统计，不用重复请求。');
 if(q&&!modes[j.op].test(q))throw Error('请核对原话，所选关联运算缺少依据。只问空间关系时独立叠加各来源，不加 join。');
 if(j.op==='key')ensure([j.key,j.field].every(k=>typeof k==='string'&&k.length));
 if(j.op==='radius')ensure(Number.isFinite(j.meters)&&j.meters>0&&(!q||[...q.matchAll(/(\d+(?:\.\d+)?)\s*(公里|千米|米)/g)].some(m=>Number(m[1])*(m[2]==='米'?1:1000)===j.meters)));
 if(j.stat!==undefined||j.value!==undefined)ensure(typeof j.stat==='string'&&Object.hasOwn(operations,j.stat)&&typeof j.value==='string'&&(!q||operations[j.stat].test(q)));
}
export const joinLabels=j=>!j?{}:{matchCount:'关联数量',...j.op==='nearest'?{distanceM:'最近距离（米）',nearestX:'最近目标经度',nearestY:'最近目标纬度'}:{},
 ...j.stat?{matchValue:({sum:'合计',avg:'平均',min:'最小',max:'最大'})[j.stat]+' · '+j.value}:{}};
function matcher(j,left,right,targets){
 if(j.op==='key'){
   ensure(left.key===j.field||right.key===j.key);
   const index=new Map();
   for(const row of targets){
     const value=row[j.key];
     if(value==null||value==='')continue;
     ensure(typeof value==='string'||Number.isFinite(value));
     if(!index.has(value))index.set(value,[]);
     index.get(value).push(row);
   }
   return row=>({hits:index.get(row[j.field])??[]});
 }
 const entries=targets.map(row=>({row,g:shape(row,right)}));
 ensure(entries.every(e=>e.g));
 const area=g=>g.type==='Polygon'||g.type==='MultiPolygon';
 const pointTargets=j.op==='within'&&entries[0]?.g.type==='Point';
 if(j.op==='within')ensure(entries.every(({g})=>pointTargets?g.type==='Point':area(g)));
 const tree=['within','intersects','crosses'].includes(j.op)?rbush():null;
 if(tree)tree.load(entries.map(({g},index)=>feature(g,{index})));
 return row=>{
   const a=shape(row,left);
   ensure(a);
   if(j.op==='within'&&entries.length)ensure(pointTargets?area(a):a.type==='Point');
   if(j.op==='crosses'&&entries.length){
     const line=g=>['LineString','MultiLineString'].includes(g.type);
     ensure(area(a)?entries.every(e=>line(e.g)):line(a)&&entries.every(e=>area(e.g)));
   }
   let meters=Infinity;
   const hits=[];
   const candidates=tree?tree.search(feature(a)).features.map(f=>entries[f.properties.index]):entries;
   for(const {row:other,g} of candidates){
     if(j.op==='within'){
       if(pointTargets?inside(g,a):inside(a,g))hits.push(other);
     }else if(j.op==='crosses'){
       if(area(a)?crossesArea(g,a):crossesArea(a,g))hits.push(other);
     }else if(j.op==='intersects'){
       if(intersects(a,g))hits.push(other);
     }else{
       ensure(a.type==='Point'&&g.type==='Point');
       const d=distance(a,g,{units:'meters'});
       if(j.op==='radius'){if(d<=j.meters)hits.push(other)}
       else if(d<=meters){
         if(d<meters)hits.length=0;
         meters=d;hits.push(other);
       }
     }
   }
   return {hits,...Number.isFinite(meters)?{distanceM:meters}:{}};
 };
}
export function joinRows(j,left,rows,right,targets,signal){
 checkJoin(j);
 const match=matcher(j,left,right,targets),result=[];
 const cols=Object.keys(joinLabels(j));
 for(const row of rows){
   signal?.throwIfAborted();
   ensure(!cols.some(c=>Object.hasOwn(row,c)));
   const {hits,distanceM}=match(row);
   if(j.keep!=='all'&&(j.keep==='matched')!==!!hits.length)continue;
   const out={...row,matchCount:hits.length};
   if(j.op==='nearest'){
     out.distanceM=distanceM??null;
     const xy=hits.length===1?shape(hits[0],right).coordinates:null;
     out.nearestX=xy?.[0]??null;out.nearestY=xy?.[1]??null;
   }
   if(j.stat){
     const values=hits.map(r=>r[j.value]);
     ensure(values.every(Number.isFinite));
     const sum=values.reduce((a,b)=>a+b,0);
     out.matchValue=!values.length?null:j.stat==='avg'?sum/values.length:j.stat==='sum'?sum:
       values.reduce((a,b)=>j.stat==='min'?Math.min(a,b):Math.max(a,b));
     ensure(out.matchValue===null||Number.isFinite(out.matchValue));
   }
   result.push(out);
 }
 return result;
}
export async function joinSource(api,j,source,rows,signal,question,replay=false){
 signal?.throwIfAborted();
 joinPath({type:source.type,join:j});
 checkJoin(j);
 const meta=await describe(api,j.type),attrs=new Map(meta.attrs.map(a=>[a.name,a]));
 const spec={kind:'ontology',type:j.type};
 const right=j.op==='key'?{...spec,key:meta.attrs.find(a=>a.primaryKey).name}:await resolveSpec(api,spec);
 right.id='related';
 if(j.op==='key')ensure(Object.hasOwn(source.display.labels,j.field)&&attrs.has(j.key));
 if(j.stat)ensure(attrs.has(j.value));
 const loaded=await loadMapSources(api,{sources:[right],maps:[]},{sources:[right]});
 ensure(!loaded.warnings.length&&loaded.data.related?.length);
 let targets=loaded.data.related;
 const fields=new Set(attrs.keys());
 if(j.join){
   ensure(j.join.type!==source.type);
   right.display={labels:Object.fromEntries([...attrs].map(([key,a])=>[key,a.attrDesc||key]))};
   targets=await joinSource(api,j.join,right,targets,signal,question,replay);
   for(const name of Object.keys(joinLabels(j.join)))fields.add(name);
 }
 if(j.filter)targets=targets.filter(condition(j.filter,fields,question,0,replay));
 signal?.throwIfAborted();
 const result=joinRows(j,source,rows,right,targets,signal);
 Object.assign(source.display.labels,joinLabels(j));
 if(j.stat)source.display.labels.matchValue=source.display.labels.matchValue.replace(' · '+j.value,' · '+(attrs.get(j.value).attrDesc||j.value));
 return result;
}
