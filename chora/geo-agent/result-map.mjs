import {executeAnalysis} from '../src/analysis/execute.mjs';
import {encodeSteps} from '../src/analysis/definition.mjs';
import area from '@turf/area';
import {calculate} from './spatial.mjs';
import {checkPlan,emptyPlan,shape} from '../src/multi/model.mjs';
import {defaultControls} from '../src/multi/contract.mjs';
export const extraMapOps=['concave','simplify','hierarchy'];
const names={concave:'点群外围轮廓',simplify:'简化后的边界',hierarchy:'区域格子',distance:'距离（米）',nearestEach:'逐点最近邻',nearest:'最近邻',buffer:'半径查询',buffers:'缓冲区',
  area:'面积（平方米）',coverage:'覆盖率',blindSpots:'未覆盖区域',intersection:'几何交集',union:'合并区域',regions:'分区统计',
  intersects:'空间相交',hotspots:'局部热点 Gi*',clusters:'密度聚类',sites:'候选选址',route:'路网规划',
  tour:'多点路线优化',isochrone:'等时可达路段',H3:'H3 统计',Quadbin:'网格统计'};
export const analysisNames=names;
function results(loaded,q,value){
  if(q.op==='distance')return [{...value,geometry:{type:'LineString',coordinates:[q.a,q.b]}}];
  if(q.op==='sites')return value.selected;
  if(q.op==='isochrone'){
    const times=new Map(value.nodes.map(n=>[n.id,n.seconds]));
    return value.segments.map(r=>({...r,startSeconds:times.get(r.from),arrivalSeconds:times.get(r.to)??null,
      reach:r.fraction===1?'完整可达':'部分可达'}));
  }
  if(!Array.isArray(value))return [value];
  const source=loaded.sources.find(s=>s.id===(q.op==='regions'?q.to:q.from));
  const index=new Map(loaded.data[source.id].map(row=>[row[source.key],row]));
  return value.map(item=>{
    const record=q.op==='intersects'?{id:item}:item;
    if(record.geometry)return record;
    return {...record,geometry:shape(index.get(record.id),source)};
  });
}
export function analysisPlan(loaded,q){
  if(!Object.hasOwn(names,q.op))throw Error('此运算请使用 geo calc 查看数值');
  const value=extraMapOps.includes(q.op)?executeAnalysis(loaded,encodeSteps([q])).rows:
    calculate(loaded,{...q,includeGeometry:true});
  if(q.op==='concave')for(const row of value)row.areaM2=area(row.geometry);
  const rows=results(loaded,q,value).map((r,i)=>({...r,rowId:i+1}));
  if(!rows.length||rows.some(r=>!r.geometry))throw Error('没有可绘制几何，请使用 geo calc 核对空结果或来源');
  const cols=Object.keys(rows[0]);
  const labels=q.op==='isochrone'?{id:'路段',from:'起点',to:'终点',fraction:'可达比例',startSeconds:'起点最短耗时（秒）',
    arrivalSeconds:'终点最短耗时（秒）',reach:'通行范围'}:{};
  const columns=cols.map(key=>({key,label:labels[key]??key,type:null}));
  const source={id:'result',name:names[q.op],kind:'snapshot',key:'rowId',geometry:'geometry'};
  source.display={labels:Object.fromEntries(columns.map(c=>[c.key,c.label]))};
  const p=emptyPlan(source.name);
  p.sources.push(source);p.maps[0].source=source.id;
  const type=rows[0].geometry.type;
  const fields=cols.filter(k=>k!=='rowId'&&rows.some(r=>r[k]!=null&&typeof r[k]!=='object'));
  const config={displayColumns:JSON.stringify(fields.length?fields:['rowId']),targetLayer:'resultLayer'};
  const measure=['giStar','count','gain','areaM2','fraction'].find(k=>rows.every(r=>Number.isFinite(r[k])));
  const layerType=type.endsWith('Polygon')?(measure?'Choropleth':'Polygon'):type==='Point'?'Point':'Line';
  p.layers.push({id:'resultLayer',source:source.id,map:'map',name:p.title,type:layerType,
    ...(measure&&q.op!=='isochrone'?{measure,palette:q.op==='hotspots'?'TealRose':'Sunset'}:{}),
    ...(q.op==='isochrone'?{category:'reach',palette:'Safe'}:{}),
    ...(q.op==='clusters'?{category:'cluster',palette:'Safe'}:{}),width:3});
  p.nodes.push({id:'details',component:'ChoraTable',source:source.id,name:'计算结果',side:'bottom',config});
  p.controls=defaultControls(p);
  return {...checkPlan(p),datasets:{result:{columns,rows,truncation:null}}};
}
