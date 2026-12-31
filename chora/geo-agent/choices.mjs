import {minimalRequest,sourceAdvice} from './minimal.mjs';
import {needsCustomSelection} from './capabilities.mjs';

// Short references to individually selectable catalog entries. No ontology reads here.
function candidates(question,bindings){
 if(needsCustomSelection(question,bindings))return null;
 if(/所有字段|全部属性/.test(question)||bindings.focus?.detailTerms?.some(t=>question.includes(t)))return null;
 if(/(?:只|仅)(?:要|看|显示|保留|给我|展示)*(?:地图|点位|位置)|不用图表|不要图表|双图|分屏|对比图|分区|独立圈选|分别框选|热力|网格|聚合|六边形|轨迹|回放|为主|仅看一台|[a-z]{2,}[-_]\d+/iu.test(question))return null;
 const advice=sourceAdvice(question,bindings);
 if(!advice)return null;
 if(advice.sources.some(type=>!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(type)||['map','filters','tools'].includes(type)))return null;
 const {sources,bridges}=advice;
 const {input,layout}=minimalRequest(question,{title:'候选',sources,app:{}},bindings);
 const nodes=[];
 const {anchor}=bindings.focus;
 for(const [index,type] of sources.entries()){
  if(bridges.includes(type))continue;
  const s=bindings.sources.find(item=>item.type===type);
  const direct=bindings.relations.find(r=>r.parent.type===anchor&&r.child.type===type&&
   (!r.via||!sources.includes(r.via)||input.app.allRecords.includes(type)));
  const via=bindings.independent?.find(r=>r.type===type&&sources.includes(r.via));
  const related=via&&!input.app.allRecords.includes(type);
  const time=s.time??(!related&&bindings.independent?.find(r=>r.type===type)?.time);
  const name=(related?'关联':'')+s.name;
  function add(role,component,label,side,config){
   nodes.push({id:role+index,component,name:label,source:type,side,config});
  }
  add('count','ChoraFormula',name+'数','top',{operation:'COUNT'});
  const predicates=bindings.predicates.filter(r=>r.type===type);
  const predicate=predicates.length===1?predicates[0]:null;
  if(layout.status&&predicate)add('status','ChoraPie',s.name+'状态','right',{dimension:predicate.field});
  if(time&&layout.trends.includes(type))add('trend','ChoraTimeSeries',name+'趋势','bottom',
    {dimension:time,stepSize:input.app.stepSize??'hour'});
  const bar=/柱状图|柱形图/.test(question)||layout.trends.includes(type)&&!/横向|条形图/.test(question);
  if(direct&&layout.rank)add('rank',bar?'ChoraBar':'ChoraCategory',bindings.sources.find(t=>t.type===anchor).name+'排行（按'+name+'数）',
    'right',{dimension:direct.child.field});
  add('rows','ChoraTable',name+'明细','bottom',{});
  for(const f of input.app.filters.filter(f=>f.source===type)){
   if(f.kind==='dates'&&time)add('dates','ChoraDateRangeControl',s.name+'日期（北京时间）','top',{dimension:time});
   if(f.kind==='category')add('group'+nodes.length+'_','ChoraCategoryControl',s.categories[f.field],'top',{dimension:f.field});
  }
 }
 return {nodes,app:{highlight:input.app.highlight,allRecords:input.app.allRecords},sources,bridges};
}

export function choiceMenu(question,bindings,visible){
 const options=candidates(question,bindings);
 if(!options||!options.sources.every(visible))return;
 return {sources:options.sources,bridges:options.bridges,highlight:options.app.highlight,
  interactions:['矩形圈选','多边形圈选','点选联动','清除选区','重置筛选','明细主键打开对象详情'],
  allRecords:options.app.allRecords,items:options.nodes.map(({id,name,component,source,config})=>({id,name,component,source,...config})),
  pick:options.nodes.map(n=>n.id)};
}
export function expandChoices(question,request,bindings){
 if(!Object.hasOwn(request,'pick'))return request;
 if(Object.keys(request).some(k=>!['title','pick'].includes(k))||!Array.isArray(request.pick)||!request.pick.length)
   throw Error('精简选择仅传 title 和非空 pick 数组，其他需求请使用完整声明');
 const choices=candidates(question,bindings);
 if(!choices)throw Error('没有可用的候选组件，请核对需求和来源');
 const ids=new Set(request.pick);
 const nodes=choices.nodes.filter(n=>ids.has(n.id));
 if(nodes.length!==ids.size||ids.size!==request.pick.length)throw Error('请选择本轮目录中的组件，每项只选一次');
 const {sources,bridges,app}=choices;
 const required=choices.nodes.filter(n=>n.component.endsWith('Control')&&!ids.has(n.id));
 if(required.length)throw Error('缺少本轮要求的筛选，请在 pick 中保留 '+required.map(n=>n.id).join('、'));
 for(const type of sources.slice(1)){
  if(!bridges.includes(type)&&!nodes.some(n=>n.source===type))
    throw Error('缺少所需来源的展示组件，请核对选择或使用完整声明');
 }
 const controls=[{id:'filters',component:'ChoraFilterControl',side:'top'},
   {id:'tools',component:'ChoraMapControls',side:'top',map:'map'}];
 if(app.highlight?.length)controls.push({id:'layers',component:'ChoraLayerManager',side:'left',map:'map'});
 return {title:request.title,sources,app,nodes,controls};
}

// Presentation only. Retain the primary key, source metadata and rows for links and filters.
export function compactDetails(plan,bindings){
 const omit=bindings.focus?.technicalFields;
 if(!omit)return plan;
 function fields(id,json){
  const source=plan.sources.find(s=>s.id===id);
  const hidden=omit[source?.type];
  if(!hidden)return json;
  const columns=json?JSON.parse(json):Object.keys(source.display?.labels??{}).map(field=>({field,label:source.display.labels[field]}));
  const visible=columns.filter(c=>c.field===source.key||!hidden.includes(c.field));
  return visible.length?JSON.stringify(visible):json;
 }
 return {...plan,
   layers:plan.layers.map(l=>l.infoFields?{...l,infoFields:fields(l.source,l.infoFields)}:l),
   nodes:plan.nodes.map(n=>n.component==='ChoraInfoCard'?{...n,config:{...n.config,infoFields:fields(n.source,n.config.infoFields)}}:
     n.component==='ChoraTable'?{...n,config:{...n.config,
     displayColumns:fields(n.source,n.config.displayColumns)}}:n)};
}
