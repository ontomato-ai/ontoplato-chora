import {checkPlan,emptyPlan,kinds,shape,tiles,byId,scoped} from '../src/multi/model.mjs';
import {defaultLayerOrder} from '../src/multi/layer-order.mjs';
import {tableColumns} from '../src/table-columns.mjs';
import {validateSelection,validateConnections} from './selection.mjs';
import {defaultControls} from '../src/multi/contract.mjs';
import {describe} from '../src/multi/features.mjs';
import {relatedSummary} from '../src/multi/data.mjs';
import {applicationSources,relationsFor} from './sources.mjs';
import {applicationOptions,applicationLayers,assembleApplication} from './application.mjs';
import {focusedRelations} from './membership.mjs';
import {checkedCondition} from './conditions.mjs';
import {referenceArc} from './effects.mjs';

const style={
 Point:{size:7,color:'#116b96'},Heatmap:{palette:'Sunset',radius:42,opacity:0.48,click:false},
 H3:{resolution:9,palette:'TealRose',opacity:0.54},Quadbin:{resolution:14,palette:'TealRose',opacity:0.52},
 Cluster:{radius:46,palette:'Bold'},Column:{height:25,palette:'Sunset'},Arc:{width:3,color:'#6a56b5'},
 Line:{width:3,color:'#2772a9'},Polygon:{fill:false,width:2,stroke:'#356581',action:'filter'},
 Choropleth:{opacity:0.35,palette:'TealRose',action:'filter'},VectorTile:{opacity:0.8},RasterTile:{opacity:0.6}
};
function types(s,rows){
 if(s.kind==='tile')return [];
 const found=new Set(rows.map(row=>shape(row,s)?.type).filter(Boolean));
 return [...new Set([...found].map(t=>t==='Point'?'Point':t.endsWith('Polygon')?'Polygon':'Line'))];
}
function detail(p,id){
 const joins=p.relations.filter(r=>r.kind==='key'&&r.from===id);
 const timed=joins.filter(r=>byId(p.sources,r.to).time);
 const edge=timed.length===1?timed[0]:joins.length===1?joins[0]:null;
 if(!edge)return;
 const s=byId(p.sources,edge.to);
 return {source:s.id,left:edge.left,right:edge.right,...s.time?{time:s.time}:{}};
}
function createLayer(p,item,loaded,bindings){
 const {type,source}=item;
 const s=byId(p.sources,source);
 if(!s||!Object.hasOwn(style,type))throw Error('未知图层或数据源 '+type+' '+source);
 const rows=loaded.data[source];
 const layer={id:'layer'+p.layers.length,map:'map',name:s.name+' · '+kinds[type],visible:true,...style[type]};
 if(p.maps.length===2&&type==='Point')layer.size=3.5;
 if(p.maps.length===2&&type==='Polygon'&&item.fill)Object.assign(layer,{color:'#ef9443',stroke:'#b56522',opacity:0.32});
 const extra={};
 if(!tiles(type)){
   const polygon=['Polygon','Choropleth'].includes(type);
   const required=polygon?'Polygon':type==='Line'?'Line':'Point';
   if(!types(s,rows).includes(required))throw Error(s.name+' 缺少 '+required+' 几何');
   if(type==='Choropleth'&&!item.aggregate&&!item.measure){
     const points=p.sources.filter(a=>types(a,loaded.data[a.id]).includes('Point'));
     if(points.length!==1)throw Error('请指定区域统计来源');
     extra.aggregate=points[0].id;
   }
   const summary=detail(p,item.aggregate??extra.aggregate??source);
   if(summary&&item.weight!=='rows'){
     extra.summary=summary;
     if(['Heatmap','H3','Quadbin','Column','Choropleth'].includes(type)){
       extra.measure='$count';extra.operation='sum';
       layer.name=byId(p.sources,summary.source).name+'量 · '+kinds[type];
     }
   }
   const keys=Object.keys(s.display?.labels??{id:'',name:''});
   if(['Point','Line','Polygon','Arc','Column'].includes(type)){
     extra.infoTitle=keys.includes('name')?'name':s.key;
     extra.infoFields=JSON.stringify(keys.filter(k=>![s.x,s.y,s.geometry].includes(k)).slice(0,6).map(field=>({
       field,label:s.display?.labels[field]??field,
       ...field!==s.key&&rows.some(r=>Number.isFinite(r[field]))&&rows.every(r=>r[field]==null||Number.isFinite(r[field]))?{format:'number'}:{}
     })));
   }
   if(item.predicate){
     const rule=bindings.predicates.find(b=>b.type===s.type&&b.title===item.predicate);
     if(!rule||!keys.includes(rule.field)||!rule.values.includes(rule.equals))throw Error('未登记的条件');
     Object.assign(extra,{where:rule.field,equals:rule.equals,name:rule.title,color:'#d84326',size:10});
   }else if(item.category)extra.palette='Safe';
   else if(item.measure&&type==='Point')extra.palette='Sunset';
   else if(type==='Point'&&p.layers.some(l=>l.type==='Point'))extra.color='#8653a2';
 }
 const {weight,predicate,...config}=item;
 return {...layer,...extra,...config};
}
function tableDefaults(p,s){
 const primary=p.layers.find(l=>l.source===s.id&&['Point','Line','Polygon'].includes(l.type));
 const columns=Object.entries(s.display.labels).filter(([field])=>![s.geometry,s.x,s.y].includes(field)).map(([field,title])=>{
   const edge=p.relations.find(r=>r.kind==='key'&&r.to===s.id&&r.right===field);
   const target=edge&&byId(p.sources,edge.from);
   if(target?.kind==='ontology'&&!p.layers.some(l=>l.source===target.id))return {field,title,type:'object',objectType:target.type};
   return field===s.time?{field,title,type:'datetime',timeZone:'Asia/Shanghai'}:{field,title};
 });
 const incoming=p.relations.find(r=>r.kind==='key'&&r.from===s.id&&byId(p.sources,r.to)?.time);
 const related=!primary&&incoming?{related:{source:incoming.to,field:incoming.right,key:incoming.left}}:{};
 return {columns,primary,related};
}
// Compatibility for pre-v4 calls made directly by archived evaluations.
function legacyWidgets(p,bindings,layout){
 const nodes=[];
 const add=(source,component,name,config,side)=>nodes.push({source,component,name,config,side,id:'chart'+nodes.length});
 for(const s of p.sources.filter(a=>a.display)){
   if(layout?.bridges.includes(s.type))continue;
   const {columns,primary,related}=tableDefaults(p,s);
   const join=p.relations.find(r=>r.kind==='key'&&r.to===s.id&&p.layers.some(l=>l.source===r.from));
   add(s.id,'ChoraFormula',(related.related?'关联':'')+s.name+'数',{operation:'COUNT',...related},'top');
   if(s.time&&(!layout||layout.trends.includes(s.type)))add(s.id,'ChoraTimeSeries',s.name+'趋势',{dimension:s.time,stepSize:'hour'},'bottom');
   if(join&&(!layout||layout.rank))add(s.id,'ChoraCategory',byId(p.sources,join.from).name+'排行（按'+s.name+'数）',{dimension:join.right},'right');
   const predicate=bindings.predicates.find(a=>a.type===s.type&&Object.hasOwn(s.display.labels,a.field));
   if(predicate&&(!layout||layout.status))add(s.id,'ChoraPie',s.display.labels[predicate.field],{dimension:predicate.field},'right');
   add(s.id,'ChoraTable',s.name+'明细',{displayColumns:JSON.stringify(columns),...primary?{targetLayer:primary.id}:{},...related},'bottom');
 }
 return nodes;
}
function selectedNodes(p,nodes){
 return structuredClone(nodes).map(n=>{
   const s=byId(p.sources,n.source);
   if(!s?.display||!n.config||typeof n.config!=='object'||Array.isArray(n.config))throw Error('请核对组件来源和配置');
   const cfg=n.config;
   if(['ChoraTable','ChoraFormula'].includes(n.component)){
     const {columns,related}=tableDefaults(p,s);
     if(n.component==='ChoraTable'){
       if(cfg.displayColumns===undefined)cfg.displayColumns=JSON.stringify(columns);
       else {
         const selected=tableColumns(cfg.displayColumns,Object.keys(s.display.labels));
         cfg.displayColumns=JSON.stringify(selected.map(c=>{
           const inferred=columns.find(col=>col.field===c.field);
           if(c.type==='object'&&(!inferred?.objectType||c.objectType!==inferred.objectType)&&c.field!==s.key)
             throw Error('对象列没有登记的引用');
           if(c.objectTypeField)throw Error('自动应用只允许已登记的固定对象类型');
           if(c.field===s.key&&c.type==='object'&&c.objectType!==s.type)throw Error('主键对象类型不符');
           return {...inferred,...c};
         }));
       }
     }
     if(n.component==='ChoraTable'||(cfg.operation??'COUNT')==='COUNT')Object.assign(cfg,related);
   }
   return n;
 });
}

function mapControls(p,custom){
 if(!custom)return defaultControls(p);
 if(p.maps.length!==1||p.layers.length!==1||p.layers[0].type!=='Point'||!p.layers[0].where||
   !p.nodes.some(n=>n.component==='ChoraFormula'&&n.source===p.layers[0].source))return [];
 const tools=defaultControls(p).find(c=>c.component==='ChoraMapControls');
 return [{...tools,tools:['box','fit','clear']}];
}
export function compose(request,loaded,bindings,layout,notes=[]){
 request=structuredClone(request);
 const app=request.app!==undefined?applicationOptions(request):null;
 if(app&&request.maps?.length>1&&app.highlight?.length)throw Error('多地图请在对应图层用 predicate 明确高亮来源');
 if(app&&loaded.sources.length!==request.sources.length)
   throw Error('来源不完整，未生成应用。请检查读取权限和空间字段。'+loaded.warnings.join('，'));
 const p=emptyPlan(request.title);
 p.sources=app?applicationSources(loaded.sources,bindings,app):loaded.sources;
 p.relations=relationsFor(loaded,bindings,app??{});
 if(request.maps)p.maps=request.maps;
 else p.maps[0].source=request.layers?.[0]?.source??p.sources.find(s=>s.x||s.geometry)?.id;
 p.relations=focusedRelations(p);
 for(const item of [...request.layers??[],...request.nodes??[]]){
   Object.assign(item,checkedCondition(item,byId(p.sources,item.source),loaded.data[item.source]));
 }
 const defaults=p.sources.flatMap(s=>types(s,loaded.data[s.id]).map(type=>({type,source:s.id})));
 const specs=app?applicationLayers(app,request.layers??defaults,loaded,bindings):request.layers??defaults;
 for(const spec of specs){
   if(app&&!byId(p.sources,spec.source))throw Error('应用图层来源不存在');
   if(!byId(p.sources,spec.source)){loaded.warnings.push('缺少来源 '+spec.source);continue}
   const layer=spec.type==='Arc'&&spec.targetSource!==undefined?referenceArc(p,spec):spec;
   p.layers.push(createLayer(p,{map:p.maps[0]?.id,...layer},loaded,bindings));
 }
 if(!p.layers.length)throw Error('无可绘制的空间数据 '+loaded.warnings.join('，'));
 p.layers=defaultLayerOrder(p).layers;
 const custom=app&&['nodes','maps','panels','controls','links','filterBindings'].some(k=>k in request);
 if(custom){
   for(const map of p.maps){
     const ids=new Set(p.layers.filter(l=>l.map===map.id).map(l=>l.source));
     if(!map.source&&ids.size===1)map.source=[...ids][0];
   }
   validateSelection(request,p,loaded.data);
 }
 p.nodes=custom?selectedNodes(p,request.nodes??[]):request.nodes??legacyWidgets(p,bindings,layout);
 p.controls=request.controls??mapControls(p,custom);
 if(custom){p.panels=request.panels??[];p.filterBindings=request.filterBindings??[]}
 if(app)assembleApplication(p,app,loaded,custom,notes);
 p.filterBindings=request.filterBindings??[...p.maps,...p.layers,...p.nodes].map(({id})=>({from:id,scope:'global'}));
 if(request.panels)p.panels=request.panels;
 if(request.links)p.links=request.links;
 if(custom)validateConnections(p);
 return checkPlan(p);
}
// The map reader also permits a layer to reuse its point layer's summary.
// Accept it only when the owner has one unambiguous, verified definition.
function checkedSummary(p,layer){
 if(layer.summary||layer.measure!=='$count')return;
 const owner=layer.aggregate??layer.source;
 const summaries=p.layers.filter(l=>l.source===owner&&l.summary).map(l=>l.summary);
 if(new Set(summaries.map(s=>JSON.stringify(s))).size!==1)throw Error('缺少唯一关联统计来源');
 const {source,left,right}=summaries[0];
 if(!p.relations.some(r=>r.kind==='key'&&r.from===owner&&r.to===source&&r.left===left&&r.right===right))
   throw Error('缺少关联统计来源');
}
export function evaluate(p,data,filters=[]){
 const extra=p.layers.filter(l=>l.aggregate).map(l=>({id:l.id+':aggregate',source:l.aggregate,owner:l.id,type:l.type}));
 const views=scoped({...p,layers:[...p.layers,...extra]},data,filters);
 const summaries=Object.fromEntries(p.layers.filter(l=>l.summary||l.measure==='$count').map(l=>[l.id,relatedSummary(p,data,l,filters,scoped)]));
 const layers=p.layers.map(l=>{
   checkedSummary(p,l);
   const {data:items,warning}=describe(p,l,views,summaries,10);
   if(!items.length&&!tiles(l.type)&&warning)throw Error(l.name+' '+warning);
   return {id:l.id,type:l.type,count:items.length,warning,total:items.reduce((n,d)=>n+d.value,0)};
 });
 return {layers,widgets:p.nodes.map(n=>({id:n.id,component:n.component,count:views[n.id].rows.length}))};
}
