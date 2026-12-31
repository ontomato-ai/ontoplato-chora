import {checkVoyage} from './globe/voyage.mjs';
import {checkTrackingTools} from './contract.mjs';
import {reachSource,checkReach} from './reach.mjs';
import {checkSchemeComparison,comparisonRoots,peerKeys} from './scheme-comparison.mjs';
import {compareRows} from './attention.mjs';
import {checkPath} from './metric-path.mjs';
import {checkFocus} from './metric-focus.mjs';
import {checkBand,insideBand} from './distance-band.mjs';
import {checkFrame,parts} from './free-geometry.mjs';
import {choraPlan} from '../../package/dist/chora.mjs';
import {checkDisplay} from './source-columns.mjs';
import {tableColumns} from '../table-columns.mjs';
import {checkLimit} from './chart-mode.mjs';
import {inputs,checkLayout,fieldsFor,canonical} from './contract.mjs';
import intersects from '@turf/boolean-intersects';
import rbush from '@turf/geojson-rbush';
import {coordinates} from '../spatial-assets.mjs';
import {beijingTime} from '../beijing-time.mjs';
import {inBin} from '../widget-values.mjs';
import {cardOptions} from '../info-card-data.mjs';
import {scales,customPattern} from '../style-values.mjs';

export const version='chora-map-v1';
export const kinds={
  Point:'点位',Line:'线',Polygon:'面',Heatmap:'热力',Cluster:'点聚合',H3:'六边形网格',
  Quadbin:'四边形网格',Column:'三维柱状',Arc:'飞线',Choropleth:'分区设色',
  VectorTile:'矢量瓦片',RasterTile:'栅格瓦片'
};
// Only trusted build-time modules can install executable renderers. The JSON
// declaration selects a registered ID and can never introduce code.
export const extensions=new Map();
export function registerLayer(type,spec){
  if(!validId(type)||Object.hasOwn(kinds,type)||!spec.title||typeof spec.render!=='function'||
      typeof spec.validate!=='function'||typeof spec.describe!=='function'||!Array.isArray(spec.fields)||
      !Array.isArray(spec.styles)||typeof spec.pick!=='boolean')throw Error('图层注册项缺失或重复');
  extensions.set(type,Object.freeze({...spec}));
  kinds[type]=spec.title;
}
export const widgetKinds={...inputs,ChoraFormula:'指标',ChoraCategory:'分类排行',ChoraBar:'柱状图',ChoraPie:'饼图',
  ChoraTimeSeries:'时序趋势',ChoraHistogram:'直方图',ChoraRange:'数值区间',ChoraTable:'表格',
  ChoraScatterPlot:'散点图',ChoraComparativeCategory:'分类对比',ChoraComparativePie:'占比对比',
  ChoraComparativeFormula:'指标对比',ChoraInfoCard:'对象信息卡',ChoraPlayback:'时间播放'};
export const tiles=t=>['VectorTile','RasterTile'].includes(t);
export const uid=prefix=>prefix+crypto.randomUUID().replaceAll('-','');
export const plain=value=>JSON.parse(JSON.stringify(value));
export const members=p=>[...p.layers,...p.nodes];
export const byId=(list,id)=>list.find(item=>item.id===id);
export const sourceOf=(p,item)=>byId(p.sources,item.source);
export const nameOf=c=>c.replace(/^chora:/,'');
export const validId=id=>typeof id==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id)&&!Object.hasOwn(Object.prototype,id);
export const cleanColor=c=>/^#[0-9a-f]{6}$/i.test(c);
export function emptyPlan(title='多图层分析'){
  return {version,title,maps:[{id:'map',background:'positron'}],sources:[],layers:[],nodes:[],links:[],relations:[],filterBindings:[]};
}
const invalidKey=/^(?:rows|datasets|script|html|__proto__|constructor|prototype|password|token|cookie|credentials|authorization|accessToken|apiKey|secret|data)$/i;
export function checkConfig(value){
  if(!value||typeof value!=='object')return;
  for(const [k,v] of Object.entries(value)){
    if(invalidKey.test(k))throw Error('地图配置不能包含数据行、脚本或凭据');
    checkConfig(v);
  }
}
export function normalize(raw){
  raw=choraPlan(raw);
  if(!raw.mapKind){
    if(raw.version!==version||!Array.isArray(raw.nodes))return raw;
    return {...raw,nodes:raw.nodes.map(n=>({...n,component:canonical(nameOf(n.component))}))};
  }
  const {mapKind,source,...config}=raw;
  const p=emptyPlan(raw.title);
  p.sources=[source];
  p.layers=[migrate(mapKind,config,source.id)];
  return p;
}
export function checkPlan(p){
  p=choraPlan(p);
  checkConfig(p);
  if(p.refreshSeconds!==undefined&&![0,10,30,60,300].includes(p.refreshSeconds))
    throw Error('发布刷新周期无效');
  if(!p.title?.trim())throw Error('请填写地图标题');
  if(!['sources','maps','layers','nodes','links','relations','filterBindings'].every(k=>Array.isArray(p[k])))throw Error('地图声明缺少必要集合');
  if(p.version!==version||!p.maps?.length)throw Error('地图声明版本或容器无效');
  for(const k of ['panels','controls'])if(k in p&&!Array.isArray(p[k]))throw Error('控件或布局声明无效');
  checkLayout(p);
  checkSchemeComparison(p);
  if(p.reach!==undefined){
    if(!reachSource(p))throw Error('覆盖分析要求单个带覆盖参数的本体点层。');
    checkReach(p.reach);
  }
  if(p.freeTheme!==undefined&&!['blue','jade','ember'].includes(p.freeTheme))throw Error('画布风格无效');
  if(p.freeBoard!==undefined&&typeof p.freeBoard!=='boolean')throw Error('布局模式无效');
  for(const item of parts(p))checkFrame(item);
  const ids=new Set();
  for(const item of [...p.sources,...p.maps,...members(p),...p.controls??[],...p.panels??[]]){
    if(!validId(item.id)||item.id.length>101||ids.has(item.id))throw Error('节点标识无效或重复');
    ids.add(item.id);
  }
  for(const s of p.sources){
    checkDisplay(s.display);
    for(const d of s.display?.derived??[])if(d.kind==='path')checkPath(p,s,d);
    if(!['ontology','metric','zones','snapshot','tile','member','workflow'].includes(s.kind))throw Error('数据源类型无效');
    if(s.kind==='workflow'){
      const flow=s.workflow;
      if(flow?.version!==1||!Array.isArray(flow.nodes)||!flow.mapping?.longitude||!flow.mapping.latitude||
        !flow.nodes.some(n=>n.id===flow.output)||flow.nodes.some(n=>!validId(n.id)||
          !['source','join','filter'].includes(n.kind)||n.kind==='source'&&(!n.type||!/^[a-zA-Z0-9_.:-]+$/.test(n.type))))
        throw Error('工作流来源无效');
    }
    if(s.kind==='tile'&&!/^[a-z][a-z0-9-]{0,63}$/.test(s.type))throw Error('请选择授权瓦片源');
    if(['metric','ontology'].includes(s.kind)&&(!s.type||!/^[a-zA-Z0-9_.:-]+$/.test(s.type)))throw Error('缺少数据绑定');
  }
  for(const m of p.maps){
    if(m.presentation!==undefined&&!['immersive','dashboard'].includes(m.presentation))throw Error('地图展示布局无效');
    if(m.globe!==undefined&&typeof m.globe!=='boolean')throw Error('地图投影设置无效');
    if(m.focus!==undefined){
      const f=m.focus,s=byId(p.sources,f?.source);
      if(!s?.key||!keyOk(f.id)||Object.keys(f).some(k=>!['source','id'].includes(k)))
        throw Error('地图范围需使用已绑定的来源和唯一主键');
    }
    if(m.syncGroup!==undefined&&(!validId(m.syncGroup)||m.syncGroup.length>101))throw Error('地图同步组标识无效');
    if(m.center&&!point(m.center))throw Error('地图中心无效');
    if(m.zoom!=null&&(!Number.isFinite(m.zoom)||m.zoom<0||m.zoom>24))throw Error('地图缩放无效');
    if(m.source&&!byId(p.sources,m.source))throw Error('地图选择来源无效');
  }
  for(const l of p.layers){
    if(!Object.hasOwn(kinds,l.type)||!byId(p.maps,l.map)||!sourceOf(p,l))throw Error('图层类型、地图或来源无效');
    if(tiles(l.type)!==(sourceOf(p,l).kind==='tile'))throw Error('瓦片源与图层不匹配');
    extensions.get(l.type)?.validate(l,sourceOf(p,l));
    checkVoyage(l,sourceOf(p,l));
    checkFocus(l,sourceOf(p,l));
    if(l.fadeMinutes!==undefined&&(!l.observed||!Number.isSafeInteger(l.fadeMinutes)||l.fadeMinutes<=0))throw Error('时效阈值需要正整数分钟与观测时间');
    if(l.adaptive!==undefined&&(l.type!=='Point'||l.adaptive!==true))throw Error('缩放分组仅适用于点图');
    for(const k of ['bearing','live','observed','velocity','stateField','nameField'])if(k in l&&(l.type!=='Point'||typeof l[k]!=='string'||
      !Object.hasOwn(sourceOf(p,l).display?.labels??{},l[k])))throw Error('请核对方向或快照时间字段');
    checkBand(l,sourceOf(p,l).display?.labels);
    cardOptions(l);
    for(const source of [l.aggregate,l.summary?.source].filter(Boolean))if(!byId(p.sources,source))throw Error('关联来源不存在');
    if(l.summary&&(!l.summary.source||!l.summary.left||!l.summary.right))throw Error('关联统计缺少连接列');
    if(![undefined,'view','pick','filter'].includes(l.action))throw Error('图层点击行为无效');
    if(l.operation&&!['count','sum','avg'].includes(l.operation))throw Error('聚合方式无效');
    for(const k of ['opacity','width','size','radius','speed','resolution','height','fontSize','minZoom','maxZoom']){
      if(k in l&&(!Number.isFinite(l[k])||l[k]<0))throw Error('图层样式数值无效');
    }
    if(l.labelZoom!=null&&(!Number.isFinite(l.labelZoom)||l.labelZoom<0||l.labelZoom>24))throw Error('标签缩放超出范围');
    if(l.opacity>1||l.maxZoom>24||l.minZoom>24)throw Error('透明度或缩放超出范围');
    if(l.type==='H3'&&l.resolution!=null&&(!Number.isInteger(l.resolution)||l.resolution>15))throw Error('H3 分辨率无效');
    if(l.type==='Quadbin'&&l.resolution!=null&&![8,10,12,14,16,18].includes(l.resolution))throw Error('Quadbin 分辨率无效');
    for(const c of [l.color,l.stroke,l.labelColor].filter(Boolean))if(!cleanColor(c))throw Error('颜色无效');
    if(l.palette&&!Object.hasOwn(scales,l.palette)&&!customPattern.test(l.palette))throw Error('色板无效');
    if((l.minZoom??0)>(l.maxZoom??24))throw Error('缩放区间无效');
    if(l.infoFields&&(!Array.isArray(JSON.parse(l.infoFields))||!JSON.parse(l.infoFields).length))throw Error('请至少选择一项属性');
  }
  for(const n of p.nodes){
    const kind=nameOf(n.component),cfg=n.config;
    if(!Object.hasOwn(widgetKinds,kind)||!sourceOf(p,n)||sourceOf(p,n).kind==='tile')throw Error('未知图表或数据源');
    if(!cfg||Array.isArray(cfg)||typeof cfg!=='object'||fieldsFor(kind).some(k=>!cfg[k]))throw Error(n.id+' 缺少绑定字段');
    checkLimit(canonical(kind),cfg);
    if(kind==='ChoraCategoryControl'&&('initialValue' in cfg||'labelField' in cfg||'flagField' in cfg)){
      const source=sourceOf(p,n);
      if(cfg.multiple!==false||cfg.dimension!==source.key||!keyOk(cfg.initialValue)||
        ['labelField','flagField'].some(k=>k in cfg&&!Object.hasOwn(source.display?.labels??{},cfg[k])))
        throw Error('默认单选需要来源主键、有效的初始值和可读字段');
    }
    if(cfg.stepSize&&!['minute','hour','day','week','month'].includes(cfg.stepSize))throw Error('时间粒度无效');
    if(cfg.operation&&!['COUNT','SUM','AVG','MIN','MAX','DISTINCT'].includes(cfg.operation))throw Error('统计方式无效');
    if(cfg.operation&&cfg.operation!=='COUNT'&&!cfg.measure)throw Error('请绑定度量');
    if(cfg.viewport!==undefined&&(kind!=='ChoraTable'||cfg.viewport!==true||!cfg.targetLayer))throw Error('视野清单需绑定对象图层');
    if(cfg.tools!==undefined)checkTrackingTools(cfg);
    if(cfg.history!==undefined||cfg.archive!==undefined){
      if(kind!=='ChoraPlayback'||!cfg.samples||typeof cfg.history!=='string'||!/^[-\w]+$/.test(cfg.history)||
        !cfg.archive?.foreign||!cfg.archive.key||!Array.isArray(cfg.archive.fields))throw Error('历史关系绑定无效');
    }
    if(cfg.samples!==undefined&&(kind!=='ChoraPlayback'||!cfg.track||cfg.track!==sourceOf(p,n).key||
      ![cfg.samples,cfg.period].every(k=>typeof k==='string'&&Object.hasOwn(sourceOf(p,n).display?.labels??{},k))))throw Error('请核对轨迹采样字段');
    if(kind==='ChoraPlayback'&&cfg.track&&!cfg.targetLayer)throw Error('轨迹需绑定同源点图层');
    if(cfg.targetLayer){
      const target=byId(p.layers,cfg.targetLayer);
      if(kind==='ChoraPlayback'){
        if(target?.type!=='Point'||target.source!==n.source||!cfg.track)throw Error('轨迹需绑定同源点图层和轨迹编号');
      }else{
        if(canonical(kind)!=='ChoraTable'||!target||tiles(target.type)||['H3','Quadbin','Heatmap','Cluster'].includes(target.type))throw Error('请选择可定位的对象图层');
        if(!sourceOf(p,n).key&&!cfg.rowKey)throw Error('表格定位需要主键');
      }
    }
    if(n.conditionLayer&&(byId(p.layers,n.conditionLayer)?.type!=='Point'||byId(p.layers,n.conditionLayer)?.source!==n.source))throw Error('统计条件需要同一来源的点位图层。');
    if(cfg.related&&(!byId(p.sources,cfg.related.source)||!cfg.related.field||!cfg.related.key))throw Error('明细关联无效');
    if(cfg.infoFields){
      const fields=JSON.parse(cfg.infoFields);
      if(!Array.isArray(fields)||!fields.length)throw Error('属性列表不能为空');
    }
    if(cfg.displayColumns!==undefined)tableColumns(cfg.displayColumns);
    if(canonical(kind)==='ChoraInfoCard')cardOptions(cfg);
  }
  for(const r of p.relations){
    if(!byId(p.sources,r.from)||!byId(p.sources,r.to)||r.from===r.to||!['key','intersects'].includes(r.kind))throw Error('关联的数据源无效');
    if(r.kind==='key'&&(!r.left||!r.right))throw Error('请选择两侧的关联列');
    if(!['forward','both',undefined].includes(r.direction))throw Error('关联方向无效');
  }
  const writers=new Set();
  for(const b of p.filterBindings){
    if(writers.has(b.from))throw Error('同一来源存在多条筛选规则');
    writers.add(b.from);
    if(b.scope==='targets'&&!b.targets?.length)throw Error('请选择联动目标');
    if(!byId([...members(p),...p.maps],b.from)||!['global','self','source','targets','highlight','view'].includes(b.scope)||
       b.targets?.some(id=>!byId(members(p),id)))throw Error('联动目标无效');
  }
  for(const link of p.links)for(const port of [link.from,link.to])
    if(!byId(members(p),port.split('.')[0]))throw Error('连接引用未知组件');
  return p;
}
export function migrate(kind,config,source){
  const type=({points:'Point',heat:'Heatmap',grid:'Quadbin',hex:'H3',column:'Column',arcs:'Arc',regions:'Choropleth'})[kind];
  if(!type)throw Error('旧版图层类型无效');
  return {...config,id:'legacy',map:'map',type,source,x:config.longitude,y:config.latitude,key:config.device};
}
export const feature=geometry=>({type:'Feature',properties:{},geometry});
const point=c=>Array.isArray(c)&&c.length>=2&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
const list=valid=>a=>Array.isArray(a)&&a.length>0&&a.every(valid);
const line=c=>list(point)(c)&&c.length>=2;
const ring=c=>line(c)&&c.length>=4&&c[0].every((x,i)=>x===c.at(-1)[i]);
const shapes={Point:point,MultiPoint:list(point),LineString:line,MultiLineString:list(line),Polygon:list(ring),MultiPolygon:list(list(ring))};
export function shape(row,s){
  if(s.geometry){
    let g=row[s.geometry];
    if(typeof g==='string'){try{g=JSON.parse(g)}catch{return null}}
    if(g?.type==='Feature')g=g.geometry;
    return g&&Object.hasOwn(shapes,g.type)&&shapes[g.type](g.coordinates)?{type:g.type,coordinates:g.coordinates}:null;
  }
  const xy=coordinates(row,{longitude:s.x,latitude:s.y});
  return xy?{type:'Point',coordinates:xy}:null;
}
export function instant(value){
  if(Number.isFinite(value))return value;
  // A calendar date labels a Beijing-day bucket, not an observed timestamp.
  if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)){
    const day=Date.parse(value+'T00:00:00Z');
    if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==value)return NaN;
    return Date.parse(value+'T00:00:00+08:00');
  }
  const local=beijingTime(value);
  return local?Date.parse(local.replace(' ','T')+'+08:00'):NaN;
}
const keyOk=v=>['string','number','boolean'].includes(typeof v)&&v!=='';
export function spatialIndex(rows,s){
  const tree=rbush(),features=[];
  for(const row of rows){
    const geometry=shape(row,s);
    if(geometry)features.push({...feature(geometry),properties:{row}});
  }
  tree.load({type:'FeatureCollection',features});
  return g=>tree.search(feature(g)).features.filter(f=>intersects(g,f.geometry)).map(f=>f.properties.row);
}
export function relationErrors(p,data){
  const errors=[];
  for(const r of p.relations.filter(r=>r.kind==='key')){
    const read=(source,key)=>{
      const rows=data[source]??[];
      if(!rows.length)return null;
      if(!rows.some(row=>Object.hasOwn(row,key)))return 'missing';
      const types=new Set(rows.map(row=>row[key]).filter(keyOk).map(x=>typeof x));
      return types.size>1?'mixed':[...types][0];
    };
    const left=read(r.from,r.left),right=read(r.to,r.right);
    if(['missing','mixed'].includes(left)||['missing','mixed'].includes(right)||left&&right&&left!==right)
      errors.push(r.from+' → '+r.to+' 关联列不存在或键类型不一致');
  }
  return errors;
}
export function matching(data,src,rows,target,r,index){
  if(r.kind==='intersects'){
    const found=new Set();
    for(const row of rows){
      const g=shape(row,src);
      if(g)for(const other of index(g))found.add(other);
    }
    return [...found];
  }
  const keys=new Set([...rows].map(row=>row[r.left]).filter(keyOk));
  return data[target.id].filter(row=>keys.has(row[r.right]));
}
function routes(p,source,filter,data,indices){
  const reach=new Map([[source.id,filter]]),queue=[source];
  while(queue.length){
    const a=queue.shift();
    for(const edge of p.relations){
      const reverse=edge.to===a.id&&edge.direction==='both';
      if(edge.from!==a.id&&!reverse)continue;
      const r=reverse?{...edge,to:edge.from,left:edge.right,right:edge.left}:edge;
      if(reach.has(r.to))continue;
      const b=byId(p.sources,r.to);
      if(r.kind==='intersects'&&!indices.has(b.id))indices.set(b.id,spatialIndex(data[b.id],b));
      const rows=matching(data,a,reach.get(a.id),b,r,indices.get(b.id));
      reach.set(b.id,new Set(rows));queue.push(b);
    }
  }
  return reach;
}
export function applies(binding,item,origin){
  if(binding.scope==='view')return false;
  if(binding.scope==='targets')return binding.targets?.includes(item.owner??item.id);
  if(binding.scope==='self')return (item.owner??item.id)===origin;
  if(binding.scope==='source')return item.source===binding.source;
  return item.global!==false||item.id===origin;
}
export function focusReach(p,data,focus,indices=new Map()){
  const src=byId(p.sources,focus.source);
  const hits=data[src.id].filter(row=>row[src.key]===focus.id);
  return routes(p,src,new Set(hits),data,indices);
}
export const keySelector=n=>n.component==='ChoraCategoryControl'&&n.config?.initialValue!==undefined;
// Defaults participate in exactly the same typed joins as user selections, including after reset.
function withDefaults(nodes,filters){
  const defaults=nodes.filter(n=>keySelector(n)&&!filters.some(f=>f.owner===n.id));
  if(!defaults.length)return filters;
  return [...filters,...defaults.map(n=>({owner:n.id,source:n.source,field:n.config.dimension,values:[n.config.initialValue]}))];
}
export function scoped(p,data,filters){
  const indices=new Map(),conditions=[];
  for(const m of p.maps.filter(m=>m.focus)){
    const reach=focusReach(p,data,m.focus,indices);
    const layers=p.layers.filter(l=>l.map===m.id);
    const targets=layers.map(l=>l.id);
    for(const n of p.nodes)if(p.maps.length===1||targets.includes(n.config.targetLayer))targets.push(n.id);
    for(const l of layers)if(!reach.has(l.source))throw Error('地图范围无法关联到图层 '+l.id);
    conditions.push({f:{owner:m.id},binding:{scope:'targets',targets},reach});
  }
  for(const f of withDefaults(p.nodes,filters)){
    const src=byId(p.sources,f.source);
    if(!src)continue;
    const rows=data[src.id],cfg=byId(members(p),f.owner);
    let binding={scope:'global',...p.filterBindings.find(b=>b.from===f.owner),source:f.source};
    let reach;
    if(f.geometry){
      reach=new Map();
      for(const s of p.sources.filter(s=>s.geometry||s.x&&s.y)){
        if(!indices.has(s.id))indices.set(s.id,spatialIndex(data[s.id],s));
        const hits=new Set(indices.get(s.id)(f.geometry));
        if(s.id===src.id)reach=routes(p,s,hits,data,indices);
      }
      // Geometric hits take precedence over indirect joins. Propagate to tables
      // without coordinates even when their parent geometry is not the map default.
      for(const [id,index] of indices)reach.set(id,new Set(index(f.geometry)));
      for(const s of p.sources.filter(s=>indices.has(s.id)&&s.id!==src.id)){
        for(const [id,set] of routes(p,s,reach.get(s.id),data,indices))if(!reach.has(id))reach.set(id,set);
      }
    }else{
      const values=new Set(f.values);
      const hit=rows.filter(row=>{
        const value=row[f.field??src.key];
        if(f.text!=null)return value!=null&&String(value).toLowerCase().includes(f.text.toLowerCase());
        if(f.bins)return f.bins.some(b=>inBin(value,b));
        if(f.range){
          const number=f.time?instant(value):value;
          return Number.isFinite(number)&&number>=f.range[0]&&number<=f.range[1];
        }
        return values.has(value);
      });
      reach=routes(p,src,new Set(hit),data,indices);
    }
    const roots=comparisonRoots(p).map(r=>r.source);
    if(roots.some(r=>r.id===src.id)&&binding.scope!=='view'){
      if(!f.geometry)peerKeys(p,data,reach,src);
      const allowed=new Set(p.schemeComparison.sync?roots.map(r=>r.id):[src.id]);
      const targets=members(p).filter(item=>allowed.has(item.source)).map(item=>item.id);
      if(binding.scope!=='highlight')binding={...binding,scope:'targets',targets};
    }
    conditions.push({f,binding,reach,cfg});
  }
  const result={};
  for(const item of members(p)){
    let rows=data[item.source]??[],highlight=null;
    // A bound timeline and its trail must follow the point layer, except for its own current frame.
    const trackLayer=item.component==='ChoraPlayback'&&item.config?.track
      ?p.layers.find(l=>l.id===item.config.targetLayer&&l.source===item.source):null;
    for(const {f,binding,reach,cfg} of conditions){
      if(binding.scope==='highlight'&&f.geometry&&p.maps.length>1&&byId(p.maps,f.owner)&&item.map!==f.owner)continue;
      const follows=trackLayer&&f.owner!==item.id&&binding.scope!=='highlight'&&
        (f.kind!=='pick'||cfg?.action==='filter')&&applies(binding,trackLayer,f.owner);
      if(!follows&&!applies(binding,item,f.owner))continue;
      const set=reach.get(item.source);
      if(!set)continue;
      const isLayer=!!item.type;
      if(!isLayer&&item.id===f.owner&&f.kind!=='pick')continue;
      if(binding.scope==='highlight'||(isLayer&&f.kind==='pick'&&binding.scope!=='self'&&cfg?.action!=='filter')){
        highlight=highlight?new Set([...highlight].filter(r=>set.has(r))):set;
      }else rows=rows.filter(row=>set.has(row));
    }
    if(item.config?.related){
      const binding=item.config.related;
      const values=new Set((data[binding.source]??[]).map(row=>row[binding.field]).filter(keyOk));
      rows=rows.filter(row=>values.has(row[binding.key]));
    }
    if(trackLayer?.where)rows=rows.filter(row=>String(row[trackLayer.where])===trackLayer.equals);
    if(trackLayer?.distanceBand)rows=rows.filter(row=>insideBand(trackLayer.distanceBand,row));
    if(item.distanceBand)rows=rows.filter(row=>insideBand(item.distanceBand,row));
    if(item.where)rows=rows.filter(row=>String(row[item.where])===item.equals);
    result[item.id]={rows,highlight};
  }
  const matches=new Map();
  for(const n of p.nodes.filter(node=>node.conditionLayer)){
    if(!matches.has(n.conditionLayer)){
      const layer=byId(p.layers,n.conditionLayer);
      const eligible=result[layer?.id]?.rows??[];
      const focus=layer?.metricFocus;
      const hits=focus?.criteria?compareRows(eligible,focus.criteria,focus.logic).hits:[];
      matches.set(n.conditionLayer,new Set(hits));
    }
    const view=result[n.id],hit=matches.get(n.conditionLayer);
    view.rows=view.rows.filter(row=>hit.has(row));
  }
  return result;
}
