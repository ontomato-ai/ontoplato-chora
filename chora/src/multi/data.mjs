import {loadSource,workflowRows} from '../app-flow.mjs';
import {request} from '../spatial-assets.mjs';
import {checkPlan,plain,instant} from './model.mjs';
const post=(path,body)=>request('/api/data-query/metricView/'+path,'POST',body);
export async function catalog(kind){
  if(kind==='ontology'){
    const reply=await request('/api/data-query/ontology/query/overview');
    return (reply.data??reply).classes.map(c=>[c.name,c.name]);
  }
  const list=await post('queryList',{});
  return list.data.filter(a=>a.status==='PUBLISHED').map(a=>[a.id,a.name]);
}
export async function readSource(s,snapshot){
  if(s.kind==='tile')return [];
  if(snapshot){
    const dataset=snapshot[s.id];
    if(!Array.isArray(dataset?.rows)||(dataset.truncation&&s.kind!=='snapshot'))throw Error('预览数据缺失或被截断');
    return dataset.rows;
  }
  if(s.kind==='workflow')return workflowRows(s.workflow);
  if(s.kind==='ontology'){
    const {rows,fields}=await loadSource(s.type);
    return rows.map(r=>Object.fromEntries(fields.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]])));
  }
  if(s.kind==='metric'){
    const def=await post('queryById',{id:s.type});
    const args=def.data?.function?.parameters??[];
    const param=Object.fromEntries(args.filter(a=>a.value!=null).map(a=>[a.name,a.value]));
    const res=await post('execute',{id:s.type,param,parameterTexts:{}});
    if(res.truncated||res.partial||res.complete===false)throw Error('指标数据不完整');
    const rows=res.data?.rows??res.data;
    if(Array.isArray(rows))return rows;
  }
  throw Error('需要重新绑定可读数据源');
}
export function definition(plan){
  const p=plain(plan);
  delete p.datasets;
  if(p.sources.some(s=>s.kind==='snapshot'))throw Error('请先将快照绑定到当前账号可读的数据源');
  return checkPlan(p);
}
export function checkedRows(rows,s){
  if(!Array.isArray(rows))throw Error('数据格式无效');
  if(!s.key)return rows;
  const keys=new Set();
  for(const row of rows){
    const key=row[s.key];
    if(!['number','string'].includes(typeof key)||key===''||keys.has(key))throw Error('主键缺失或重复，请重新绑定');
    keys.add(key);
  }
  return rows;
}
export function relatedSummary(p,data,layer,filters,scoped){
  const summary=layer.summary??p.layers.find(l=>l.source===(layer.aggregate||layer.source)&&l.summary)?.summary;
  if(!summary)return new Map();
  // Scoped views also visit this internal node when each map has its own focus.
  const probe={id:layer.id+':relatedRows',owner:layer.id,source:summary.source,component:'ChoraTable',
    config:{targetLayer:layer.id}};
  const rows=scoped({...p,nodes:[...p.nodes,probe]},data,filters.filter(f=>f.kind!=='pick'))[probe.id].rows;
  const grouped=new Map();
  for(const row of rows){
    const key=row[summary.right];
    if(key==null)continue;
    if(!grouped.has(key))grouped.set(key,{count:0,orders:new Set(),latest:null});
    const item=grouped.get(key);
    item.count++;
    if(row[summary.unique]!=null&&row[summary.unique]!=='')item.orders.add(row[summary.unique]);
    if(row[summary.time]&&(!item.latest||instant(row[summary.time])>instant(item.latest[summary.time])))item.latest=row;
  }
  return grouped;
}
export function fields(rows){return [...new Set(rows.flatMap(row=>Object.keys(row)))].filter(key=>!Object.hasOwn(Object.prototype,key))}
