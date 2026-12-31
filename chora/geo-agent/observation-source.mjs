// A history is a sibling fact table. A matching caption or column spelling
// alone does not establish that two records describe the same object.
const read=async(api,path,body)=>{
  const reply=await api('/api/data-query/'+path,body?{method:'POST',body}:{});
  return reply.data??reply;
};
export async function relatedObservations(api,current,history){
  if(!current||!history||current===history)throw Error('请核对历史来源');
  const schema=await read(api,'ontology/query/schema',{classNames:[current,history]});
  return observationLink(schema,current,history);
}
export function observationLink(schema,current,history){
  if(current===history)return null;
  const facts=schema.classes.find(c=>c.className===history);
  const source=schema.classes.find(c=>c.className===current);
  const key=source?.attrs.find(a=>a.primaryKey)?.name;
  const pk=facts?.attrs.find(a=>a.primaryKey)?.name;
  const refs=schema.relationships??[];
  const owners=refs.filter(r=>r.fromclass===current&&r.fromField===key);
  const matches=refs.filter(r=>r.fromclass===history&&r.fromField!==pk&&
    (r.toclass===current&&r.toField===key||owners.some(o=>o.toclass===r.toclass&&o.toField===r.toField)));
  const columns=new Set(facts?.attrs.map(x=>x.name));
  if(!pk||!key||matches.length!==1||!columns.has(matches[0].fromField))return null;
  return {pk,field:matches[0].fromField,key,columns};
}
export async function archiveOptions(api,source,periods){
  if(!source.x||!source.y||!periods.length)return [];
  const type=source.type;
  const overview=await read(api,'ontology/query/overview');
  const rel=overview.relationships??[];
  const entities=new Set([type,...rel.filter(x=>x.from===type).map(x=>x.to)]);
  const candidates=[...new Set(rel.filter(x=>entities.has(x.to)&&x.from!==type).map(x=>x.from))]
    .filter(id=>overview.classes.some(c=>c.name===id));
  if(!candidates.length)return [];
  const schema=await read(api,'ontology/query/schema',{classNames:[type,...candidates]});
  const current=schema.classes.find(c=>c.className===type);
  const links=[];
  for(const history of candidates){
    const r=observationLink(schema,type,history);
    if(!r||r.key!==source.key||!r.columns.has(source.x)||!r.columns.has(source.y))continue;
    const compatible=periods.filter(p=>r.columns.has(p.period));
    if(!compatible.length)continue;
    links.push({history,track:r.key,series:compatible,
      shared:current.attrs.map(a=>a.name).filter(k=>r.columns.has(k)&&k!==r.key)});
  }
  return links;
}
export async function bindObservations(api,source,layer,cfg){
  const r=await relatedObservations(api,source.type,cfg.history);
  const fields=[source.x,source.y,cfg.period,layer.bearing,layer.velocity,layer.stateField].filter(Boolean);
  if(!r||!layer.live||!cfg.samples||r.key!==cfg.track||cfg.track!==source.key||!source.x||!source.y||
     fields.some(k=>!r.columns.has(k))||layer.observed!==cfg.period)
    throw Error('请核对 live，完整历史需共用对象引用、观测时间、经纬度与运动字段，请按 fields 核对 history 和 observed。');
  return {key:r.pk,foreign:r.field,fields};
}
const pageSize=1000,maxPages=100;
async function readSeries(api,type,binding,filters,accept,signal,report,budget){
  let total;
  const found=new Map();
  for(let i=1;i<=maxPages;i++){
    signal.throwIfAborted();
    if(--budget.pages<0)throw Error('历史范围过大，请缩短时段或减少对象');
    const raw=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',
      body:{classname:type,pagenum:i,pagecount:pageSize,filters}});
    const r=Array.isArray(raw.data)?raw:raw.data;
    total??=r?.total_count;
    if(!Number.isSafeInteger(total)||total<0||r.cur_page!==i||total!==r.total_count||
       !Array.isArray(r.data)||!Array.isArray(r.readable_fields)||
       ![binding.key,binding.foreign,...binding.fields].every(k=>r.readable_fields.includes(k)))
      throw Error('历史字段权限或分页已变化，请重试');
    if(total>maxPages*pageSize)throw Error('历史范围过大，请缩短时段或按对象加载');
    for(const row of r.data){
      const key=row[binding.key];
      if(key==null||found.has(key)||!accept(row))throw Error('历史分页重复或过滤范围变化，请重试');
      found.set(key,row);
    }
    report(found.size,total);
    if(found.size===total)return [...found.values()];
    if(!r.data.length||i>=r.total_page||found.size>total)break;
  }
  throw Error('历史分页不完整，请重试');
}
const owner=async api=>{
  const user=await read(api,'user/getCur');
  if(!user?.id||!user.domainId)throw Error('无法确认历史读取身份');
  return JSON.stringify([String(user.domainId),String(user.id)]);
};
export async function loadObservations(api,{source,layer,cfg,keys,from,to},signal,report=()=>{}){
  const before=await owner(api);
  const binding=await bindObservations(api,source,layer,cfg);
  if(cfg.archive?.key!==binding.key||cfg.archive.foreign!==binding.foreign||
     JSON.stringify(cfg.archive.fields)!==JSON.stringify(binding.fields))throw Error('历史绑定已变化');
  if(!Number.isFinite(to)||from!=null&&(!Number.isFinite(from)||from>to)||!Array.isArray(keys)||new Set(keys).size!==keys.length||
     keys.some(k=>!(typeof k==='string'&&k.trim()||Number.isFinite(k))))
    throw Error('请核对对象和时间范围');
  const filters=[{field:cfg.period,operator:'lte',value:new Date(to).toISOString()}];
  if(from!=null)filters.push({field:cfg.period,operator:'gte',value:new Date(from).toISOString()});
  // This API supports equality, not set membership. Bound all subqueries
  // together so a small selection never scans unrelated objects' full history.
  const rows=[],budget={pages:maxPages};
  if(keys.length>budget.pages)throw Error('选中对象过多，请减少对象或按视野查询');
  for(const id of keys.length?keys:[null]){
    const where=id===null?filters:[...filters,{field:binding.foreign,operator:'eq',value:id}];
    const batch=await readSeries(api,cfg.history,binding,where,row=>{
      const t=Date.parse(row[cfg.period]);
      return t<=to&&(from==null||t>=from)&&(id===null||row[binding.foreign]===id);
    },signal,(n,total)=>report(rows.length+n,rows.length+total),budget);
    for(const r of batch)rows.push(r);
  }
  signal.throwIfAborted();
  if(before!==await owner(api))throw Error('历史读取身份已变化');
  signal.throwIfAborted();
  if(new Set(rows.map(r=>r[binding.key])).size!==rows.length)throw Error('跨对象历史编号重复，请重试');
  return rows;
}

// A context layer is an independent read, never a join against the live total.
export async function trackingRequest(api,params,signal){
  const before=await owner(api);
  const result=await contextData(api,params,signal,before);
  signal.throwIfAborted();
  if(before!==await owner(api))throw Error('读取身份已变化');
  signal.throwIfAborted();
  return result;
}
async function contextData(api,{action,type,fields,from,to},signal,actor){
  if(action==='owner')return actor;
  if(action==='catalogue'){
    const {classes}=await read(api,'ontology/query/overview');
    return classes.map(c=>({id:c.name,label:c.description?.split('\n')[0]||c.name}));
  }
  if(!type)throw Error('请选择叠加来源');
  const schema=await read(api,'ontology/query/schema',{classNames:[type]});
  const attrs=schema.classes.find(c=>c.className===type)?.attrs??[];
  const pk=attrs.filter(a=>a.primaryKey);
  if(pk.length!==1)throw Error('需要唯一主键');
  if(action==='describe')return attrs.map(a=>({id:a.name,label:a.attrDesc||a.name}));
  const {key,x,y,time,value}=fields;
  const names=[key,x,y,time,value];
  if(action!=='overlay'||new Set(names).size!==names.length||names.some(n=>!attrs.some(a=>a.name===n))||
    !Number.isFinite(from)||!Number.isFinite(to)||from>to)throw Error('核对叠加字段及时段');
  const filters=[{field:time,operator:'gte',value:new Date(from).toISOString()},
    {field:time,operator:'lte',value:new Date(to).toISOString()}];
  const binding={key:pk[0].name,foreign:key,fields:names};
  const rows=await readSeries(api,type,binding,filters,r=>{
    const t=Date.parse(r[time]);
    return t>=from&&t<=to&&Number.isFinite(r[x])&&Math.abs(r[x])<=180&&Number.isFinite(r[y])&&Math.abs(r[y])<=90&&
      (Number.isFinite(r[key])||typeof r[key]==='string'&&r[key].trim())&&(r[value]==null||Number.isFinite(r[value]));
  },signal,()=>{},{pages:maxPages});
  return rows.map(r=>({key:r[key],t:Date.parse(r[time]),x:r[x],y:r[y],value:r[value]}));
}
