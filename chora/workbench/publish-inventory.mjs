// Promote a saved, unedited, single-class inventory using only verified lineage.
// No model output is executable. The release never grants access or copies records.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {checkPlan} from '../src/multi/model.mjs';
import {registerMap} from './publish-multi.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function only(list){
  assert(list.length===1,'需要唯一且可验证的来源');
  return list[0];
}
function directFields(data){
  const graph=data.sourceAnalysis;
  assert(graph&&!data.truncation&&data.rows.length&&!graph.filters.length,'仅接受完整、未过滤的直接投影');
  const owner=only(graph.nodes.filter(n=>n.kind==='class'));
  assert(new Set(graph.nodes.map(n=>n.id)).size===graph.nodes.length,'字段血缘节点重复');
  assert(!graph.nodes.some(n=>n.kind==='operation')&&!graph.edges.some(e=>e.kind==='relation'),'计算和汇总结果须保留为快照');
  const incoming=id=>only(graph.edges.filter(e=>e.target===id));
  const fields=new Map();
  for(const {key} of data.columns){
    const output=only(graph.nodes.filter(n=>n.kind==='output'&&n.key===key));
    const edge=incoming(output.id);
    assert(edge.kind==='dependency'&&edge.role==='value');
    const field=only(graph.nodes.filter(n=>n.id===edge.source&&n.kind==='field'));
    const origin=incoming(field.id);
    assert(origin.kind==='contains'&&origin.source===owner.id);
    assert(!fields.has(key)&&!Object.hasOwn(Object.prototype,field.attrName));
    fields.set(key,field.attrName);
  }
  assert(new Set(fields.values()).size===fields.size,'重复投影字段');
  return {type:owner.className,fields};
}
function checkRows(data,rows,source,spec,fields){
  assert(fields.get(source.key)===spec.key&&source.x&&source.y&&fields.get(source.x)===spec.x&&fields.get(source.y)===spec.y);
  assert(rows.length>0&&rows.every(row=>['string','number'].includes(typeof row[spec.key])&&String(row[spec.key]).trim()));
  const current=new Map(rows.map(row=>[row[spec.key],row]));
  assert(rows.length===data.rows.length&&current.size===rows.length&&
    new Set(data.rows.map(row=>row[source.key])).size===rows.length,'实时对象集合与快照不符');
  for(const row of data.rows){
    assert(row[source.key]!=null&&row[source.key]!=='');
    const live=current.get(row[source.key]);
    for(const [key,field] of fields){
      assert(live&&Object.hasOwn(live,field)&&Object.hasOwn(row,key),'实时对象或可读字段缺失');
      const x=row[key],y=live[field];
      const numeric=[spec.x,spec.y].includes(field)&&x!=null&&y!=null&&String(x).trim()&&String(y).trim();
      assert(numeric?Number.isFinite(+x)&&+x===+y:equal(x,y),'字段值已变化，请重新查询');
    }
  }
}
function countPredicate(p,source,subset,bindings,type,field){
  const edge=only(p.relations.filter(r=>r.to===subset.id));
  assert(edge.kind==='key'&&edge.from===source.id&&edge.left===source.key&&edge.right===subset.key);
  const rule=only((bindings.predicates??[]).filter(r=>r.type===type&&r.title===subset.name));
  const key=only(p.datasets[source.id].columns.filter(c=>field(c.key)===rule.field)).key;
  const rows=p.datasets[source.id].rows;
  assert(rule.values.includes(rule.equals)&&rows.every(r=>rule.values.includes(r[key])));
  const ids=rows.filter(r=>r[key]===rule.equals).map(r=>r[source.key]);
  assert(equal(ids,p.datasets[subset.id].rows.map(r=>r[subset.key])),'子集与已登记条件不一致');
  return {source:source.id,where:rule.field,equals:rule.equals};
}

export function liveInventory(snapshot,data,rows,bindings){
  const {type,fields}=directFields(data);
  const spec=only(bindings.sources.filter(s=>s.type===type));
  const {datasets,locale,...p}=structuredClone(snapshot);
  assert(!p.sources.some(s=>s.kind!=='snapshot'||s.workflow||s.display||s.type||s.time||s.geometry),
    '不支持带派生字段或附加数据源的快照');
  checkPlan(p);
  const layer=only(p.layers);
  assert(layer.type==='Point'&&p.sources.every(s=>s.kind==='snapshot')&&!p.links.length);
  const source=only(p.sources.filter(s=>s.id===layer.source)),ds=datasets[source.id];
  assert(!ds.truncation&&equal(data.rows,ds.rows)&&equal(data.columns.map(c=>c.key),ds.columns.map(c=>c.key)));
  checkRows(data,rows,source,spec,fields);
  const field=key=>{assert(fields.has(key),'未知列绑定');return fields.get(key)};
  const subsets=new Map(p.sources.filter(s=>s!==source).map(s=>[s.id,countPredicate(snapshot,source,s,bindings,type,field)]));
  assert(p.relations.length===subsets.size);
  assert(Object.keys(layer).every(k=>['id','source','map','name','type','infoTitle','category'].includes(k)));
  for(const k of ['infoTitle','category'])if(layer[k])layer[k]=field(layer[k]);
  for(const n of p.nodes){
    assert(!n.where&&!n.equals&&['ChoraFormula','ChoraTable','ChoraCategory'].includes(n.component));
    if(n.component==='ChoraFormula'){
      assert(n.config.operation==='COUNT'&&Object.keys(n.config).length===1);
      if(n.source!==source.id){assert(subsets.has(n.source));Object.assign(n,subsets.get(n.source))}
    }else{
      assert(n.source===source.id);
      if(n.component==='ChoraCategory'){
        assert(n.config.operation==='COUNT'&&Object.keys(n.config).length===2);
        n.config.dimension=field(n.config.dimension);
      }else{
        assert(Object.keys(n.config).every(k=>k==='targetLayer'));
        n.config.displayColumns=JSON.stringify(ds.columns.map(c=>({field:field(c.key),title:c.label||c.key})));
      }
    }
  }
  p.relations=[];
  p.sources=[{id:source.id,name:source.name,kind:'ontology',type,key:spec.key,x:spec.x,y:spec.y}];
  const definition=JSON.stringify(checkPlan(p));
  const port={source:{type:{kind:'PlatformObjectType',id:'platform:ObjectType'}},read:'instances',params:{className:{literal:type}}};
  return {componentId:'chora:ChoraMap',inputs:{},outputs:{},operations:{},config:{definition},data:{[source.id]:port}};
}

export async function publishInventory({href,api,bindings,readRows,destination,apply=false}){
  const match=href.match(/^\/#\/app-builder\/([a-f0-9-]+)\/panel-preview\/([a-f0-9]{40})\/analysis$/);
  assert(match&&/^[a-z][a-z0-9-]*$/.test(destination.id)&&destination.name?.trim());
  const [,workspace,commit]=match;
  const get=path=>api('/api/workspaces/'+workspace+'/files/content?'+new URLSearchParams({path,commit}),{text:true});
  const [json,html,module]=await Promise.all(['panel.json','panel.html','panel.mjs'].map(get));
  assert.equal(html,'<div id="app"><projection slot="analysis"></projection></div>');
  assert.equal(module,'import { mountPanel } from "@ontomato/sdk/panel"; await mountPanel({});');
  const member=JSON.parse(json).manifest.members.analysis;
  const id=member.target.projectionId;
  assert(/^saved-analysis-[a-f0-9]+$/.test(id));
  const {projection}=await api('/api/product-projections/'+id);
  assert(projection.componentId==='local-analysis-page:AnalysisPage'&&projection.visibility==='private'&&
    projection.revision===1&&equal(projection.config,{}),'请核对已编辑的快照版本');
  const saved=JSON.parse(member.inputs.composition.literal);
  const path=saved.source.path;
  const origin=path.match(/^\/api\/assistant\/sessions\/([\w-]+)\/artifacts\/([\w-]+)\/content$/);
  assert(origin&&saved.version==='analysis-v1');
  const [,session,artifact]=origin,base='/api/assistant/sessions/'+session;
  const [doc,record]=await Promise.all([api(path,{text:true}),api(base)]);
  const raw=doc.match(/<script\b[^>]*\bid="composition"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  assert(raw&&hash(raw)===saved.source.sha256);
  const snapshot=JSON.parse(raw),{datasets,locale,...original}=snapshot;
  assert(equal(original,saved.map),'草稿与原附件声明不同');
  const {run,artifacts}=record.latestRun;
  assert(artifacts.some(a=>a.id===artifact&&a.sessionId===session&&a.runId===run.id&&a.mediaType.startsWith('text/html')));
  const answer=only(record.messages.filter(m=>m.id===run.answerMessageId)).message;
  const text=answer.content.filter(c=>c.type==='text').map(c=>c.text).join('\n');
  const file=only([...new Set([...text.matchAll(/\]\((outputs\/[^()\s]+\.dataset\.json)\)/g)].map(m=>m[1]))]);
  assert(!file.includes('..'));
  const {artifact:a}=await api(base+'/runs/'+run.id+'/artifacts/resolve?'+new URLSearchParams({path:file}));
  assert(a.sessionId===session&&a.path===file&&a.runId&&/^[\w-]+$/.test(a.id));
  const bytes=await api(base+'/artifacts/'+a.id+'/content',{text:true});
  assert(hash(bytes)===a.sha256);
  const data=JSON.parse(bytes);
  assert(['workbench.dataset.v1','workbench.dataset.v2'].includes(data.schema)&&
    data.sourceAnalysis?.schema==='ontomato.query-subgraph.v1'&&data.execution?.receiptId,'缺少原始查询执行回执');
  const {type}=directFields(data);
  assert(bindings.sources.some(s=>s.type===type));
  const source=liveInventory(snapshot,data,await readRows(type),bindings);
  const plan=JSON.parse(source.config.definition);
  const proof={workspace,commit,sourceDigest:a.sha256,definitionDigest:hash(source.config.definition),rows:data.rows.length};
  if(!apply)return proof;
  const expected='多图层分析 · '+commit;
  const idBase=destination.id;
  const [prior,panel,app]=await Promise.all([
    api('/api/product-projections/'+idBase+'-map',{optional:true}),
    api('/api/product-panels/'+idBase,{optional:true}),
    api('/api/data-query/platform/applications/catalogue/app-'+idBase,{optional:true})
  ]);
  for(const item of [prior?.projection,panel?.panel]){
    if(item)assert(item.description===expected&&item.name===destination.name&&item.visibility==='private'&&item.revision===1,
      '发布目标已存在或已被编辑，请核对版本');
  }
  if(panel)assert(prior?.projection&&panel.panel.manifest.members.analysis.target.projectionId===idBase+'-map');
  if(app)assert(panel?.panel&&app.data.panelUses.some(u=>u.id==='map'&&u.panelId===idBase),'应用入口冲突');
  const manifest={state:{},members:{analysis:{target:{projectionId:id},inputs:{}}}};
  const published=await registerMap({workspace,commit,manifest,content:{html,module},source,plan},api,destination);
  return {...published,...proof};
}
