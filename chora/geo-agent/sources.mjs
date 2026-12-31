import {retiredTypes} from './source-availability.mjs';
import {checkedRows,fields} from '../src/multi/data.mjs';
import {validId,shape,relationErrors} from '../src/multi/model.mjs';
import {sourceFilters} from './delivery.mjs';

const post=(api,path,body)=>api('/api/data-query/'+path,{method:'POST',body});
export async function discover(api,includeMetrics=true){
  const [list,metrics]=await Promise.all([
    api('/api/data-query/ontology/query/overview'),
    includeMetrics?post(api,'metricView/queryList',{}).catch(e=>({message:e.message})):{}
  ]);
  const classes=(list.data??list).classes;
  if(!Array.isArray(classes)||classes.some(c=>typeof c.name!=='string'||!c.name)||
     new Set(classes.map(c=>c.name)).size!==classes.length)throw Error('本体目录无效');
  const names=classes.map(c=>c.name);
  const retired=await retiredTypes(api,names);
  return {classes:names.filter(t=>!retired.includes(t)),
    ...(retired.includes('retail_candidate')?{archiveNotice:'旧版望京门店选址模拟候选网点已归档，无法用于新制图。'}:{}),
    metrics:metrics.data?.filter(m=>m.status==='PUBLISHED').map(({id,name})=>({id,name}))??[],
    ...(metrics.message?{metricError:metrics.message}:{})};
}
async function ontology(api,type,filters,pagecount){
  let keys,total;
  const rows=[];
  for(let page=1;;page++){
    const raw=await post(api,'data/getWholeClassDataByPage',{classname:type,pagenum:page,pagecount,
      ...filters.length?{filters}:{}});
    const r=Array.isArray(raw.data)?raw:raw.data;
    if(!Array.isArray(r?.data)||!Number.isInteger(r.total_page)||!Number.isInteger(r.total_count)||
      !Array.isArray(r.readable_fields)||r.cur_page!==page)throw Error('无法确认分页或可读字段');
    keys??=r.readable_fields;
    total??=r.total_count;
    if(total!==r.total_count||JSON.stringify(keys)!==JSON.stringify(r.readable_fields))throw Error('读取期间数据范围变化');
    rows.push(...r.data.map(row=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))));
    if(page>=r.total_page&&rows.length===total)return {rows,keys};
    if(!r.data.length||page>=r.total_page||rows.length>=total)throw Error('分页不完整');
  }
}
async function metric(api,id){
  const {data}=await post(api,'metricView/queryById',{id});
  if(data.status!=='PUBLISHED')throw Error('指标未发布');
  const params=data.function?.parameters??[];
  const param=Object.fromEntries(params.filter(a=>a.value!=null).map(a=>[a.name,a.value]));
  const result=await post(api,'metricView/execute',{id,param,parameterTexts:{}});
  const rows=result.data?.rows??result.data;
  if(!Array.isArray(rows)||[result,result.data].some(r=>r.truncated||r.partial||r.complete===false))throw Error('指标结果不完整');
  return {rows,keys:fields(rows)};
}
function source(spec,known,schema){
  const {type,kind='ontology'}=spec;
  const id=spec.id??type;
  if(!validId(id)||!['ontology','metric','zones','tile'].includes(kind))throw Error('请提供有效来源标识与类型');
  if(kind==='zones')return {id,kind,key:'id',name:spec.name??'分区',geometry:'geometry'};
  const s={id,type,kind,name:spec.name??known?.name??type};
  if(kind==='tile')return s;
  const primary=schema?.attrs.filter(a=>a.primaryKey===true).map(a=>a.name);
  const position=spec.x||spec.y||spec.geometry?spec:known;
  if(position&&(!!position.x!==!!position.y||position.x&&(position.geometry||position.x===position.y)))
    throw Error('请指定成对经纬度或单一空间几何');
  for(const f of ['x','y','geometry'])if(position?.[f])s[f]=position[f];
  for(const f of ['key','time'])if(spec[f]??known?.[f])s[f]=spec[f]??known[f];
  if(primary?.length===1)s.key??=primary[0];
  if(!s.key||primary&&(primary.length!==1||s.key!==primary[0]))throw Error('需要唯一且可验证的主键');
  return s;
}
// One page covered the 4,409-row flow view in the 2026-12-16 replay. Continue paging if needed.
const arcPageSize=5000;
// Only approved, unfocused flow views. Two reads at most, with this request's credential.
// The schema, readable fields and edges are still verified before any result is rendered.
export async function readArcInputs(api,plan,visible,arcSources){
 if(plan.sources.length>2||plan.maps.some(m=>m.focus)||
   !plan.sources.every(s=>s.kind==='ontology'&&visible.includes(s.type)))return;
 const rows=await Promise.all(plan.sources.map(async s=>{
   const page=arcSources.includes(s.id)&&s.x&&s.y?arcPageSize:s.x&&s.y?1000:100;
   return [s,await ontology(api,s.type,[],page)];
 }));
 return new Map(rows);
}

// Direct map reads use the existing larger point pages. Geometry and tables stay on small pages.
export function loadMapSources(api,plan,rules,schema){
  const points=plan.sources.filter(s=>s.x&&s.y&&!s.geometry).map(s=>s.id);
  return load(api,plan.sources,rules,[],plan.maps,schema,points);
}

export async function load(api,specs,bindings,zones,maps,verifiedSchema,flows=[],{arcSources=[],arcRows}={}){
  if(!Array.isArray(specs)||!specs.length)throw Error('缺少数据源');
  const inputs=specs.map(s=>typeof s==='string'?{type:s}:s);
  const classes=inputs.filter(s=>!s.kind||s.kind==='ontology').map(s=>s.type);
  const schema=verifiedSchema??(classes.length?await post(api,'ontology/query/schema',{classNames:[...new Set(classes)]}):{});
  const sources=[],datasets={},data={},warnings=[];
  for(const spec of inputs){
    const {type,kind='ontology'}=spec;
    const meta=(schema.data??schema).classes?.find(c=>c.className===type);
    const known=kind==='ontology'?bindings.sources.find(s=>s.type===type):undefined;
    try{
      if(kind==='ontology'&&!meta)throw Error('当前身份无可用元数据');
      if(kind==='zones'&&!bindings.zones)throw Error('未配置边界');
      // Historical SDK point projections use the verified object key under a virtual column.
      const sdkKey=kind==='ontology'&&spec.validPoints===true&&spec.key==='$row';
      const s=source(sdkKey?{...spec,key:undefined}:spec,known,meta);
      if(Object.hasOwn(data,s.id))throw Error('数据源标识重复');
      const filters=kind==='ontology'?sourceFilters(s,meta,maps,inputs,zones):[];
      // Large line collections repeat the view calculation for every page. Geometry rows stay on small pages.
      const pointPage=arcSources.includes(s.id)?arcPageSize:1000;
      const pagecount=flows.includes(s.id)&&s.x&&s.y?pointPage:100;
      const prefetched=!filters.length?arcRows?.get(spec):undefined;
      let {rows,keys}=kind==='ontology'?prefetched??await ontology(api,type,filters,pagecount):kind==='metric'?await metric(api,type):
        kind==='zones'?{rows:zones,keys:fields(zones)}:{rows:[],keys:[]};
      if(filters[0]?.operator==='eq'&&!rows.some(row=>row[s.key]===filters[0].value))
        throw Error('范围未唯一命中可读主键，请核对来源和标识');
      for(const k of ['key','x','y','geometry','time'])if(s[k]&&!keys.includes(s[k]))throw Error('缺少可读字段 '+s[k]);
      checkedRows(rows,s);
      if(sdkKey){
        if(keys.includes('$row'))throw Error('虚拟列与本体字段冲突');
        rows=rows.filter(row=>shape(row,s)).map(row=>({...row,$row:row[s.key]}));
        keys=[...keys,'$row'];
        s.key='$row';
      }
      if(!['tile','zones'].includes(kind)){
        const labels=Object.fromEntries(keys.map(k=>[k,meta?.attrs.find(a=>a.name===k)?.attrDesc||k]));
        s.display={labels};
        datasets[s.id]={columns:keys.map(key=>({key,label:labels[key]})),rows,truncation:null};
      }
      if(s.x||s.geometry){
        const missing=rows.filter(r=>!shape(r,s)).length;
        if(missing)warnings.push(s.name+' 缺少有效几何 '+missing+' 条');
      }
      sources.push(s); data[s.id]=rows;
    }catch(error){warnings.push((type??kind)+' '+error.message)}
  }
  if(!sources.length)throw Error(warnings.join('，'));
  return {sources,datasets,data,warnings};
}
function independent(s,sources,via,options){
  return !sources.some(t=>t.type===via)||options.allRecords?.includes(s.id);
}
export function applicationSources(sources,bindings,options){
  return sources.map(s=>{
    if(s.kind!=='ontology'||s.time)return s;
    const rules=(bindings.independent??[]).filter(r=>r.type===s.type&&independent(s,sources,r.via,options));
    if(!rules.length)return s;
    if(rules.length!==1||!Object.hasOwn(s.display.labels,rules[0].time))throw Error('缺少唯一可读的独立时间字段');
    return {...s,time:rules[0].time};
  });
}
export function relationsFor({sources,data},bindings,options={}){
  const relations=[];
  for(const {parent,child,via} of bindings.relations){
    for(const a of sources.filter(s=>s.kind==='ontology'&&s.type===parent.type&&s.key===parent.field))
      for(const b of sources.filter(s=>s.kind==='ontology'&&s.type===child.type&&s.id!==a.id)){
        if(via&&!independent(b,sources,via,options))continue;
        if(!Object.hasOwn(b.display.labels,child.field)){
          throw Error(b.name+' 缺少可读的直接关联字段');
        }
        relations.push({from:a.id,to:b.id,left:parent.field,right:child.field,kind:'key',direction:'both'});
      }
  }
  const spatial=sources.filter(s=>s.geometry||s.x&&s.y);
  for(const [i,a] of spatial.entries())for(const b of spatial.slice(i+1)){
    if(a.type&&a.type===b.type||relations.some(r=>r.kind==='key'&&[r.from,r.to].includes(a.id)&&[r.from,r.to].includes(b.id)))continue;
    relations.push({from:a.id,to:b.id,kind:'intersects',direction:'both'});
  }
  const errors=relationErrors({sources,relations},data);
  if(errors.length)throw Error(errors.join('，'));
  return relations;
}

// The stored graph remains unchanged. A reversed bidirectional edge is equivalent
// only when both endpoint fields match the current authorized declaration.
export function verifiedEdges(p,loaded,bindings){
  const allRecords=p.relations.filter(r=>r.kind==='key').flatMap(r=>[r.from,r.to]);
  const allowed=relationsFor(loaded,bindings,{allRecords});
  return p.relations.map(r=>{
    if(allowed.some(a=>['kind','from','to','left','right'].every(k=>a[k]===r[k])))return r;
    const reversed=allowed.find(a=>a.kind===r.kind&&a.direction==='both'&&r.direction==='both'&&
      a.from===r.to&&a.to===r.from&&a.left===r.right&&a.right===r.left);
    if(!reversed)throw Error('未登记的来源关系');
    return reversed;
  });
}
