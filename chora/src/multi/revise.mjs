import {checkPlan,plain,kinds,byId,shape,uid} from './model.mjs';

const layerTerms=[
  ['Heatmap',/热力图?|密度图/],['H3',/六边形|蜂窝|H3/i],['Quadbin',/四边形|网格|quadbin/i],
  ['Cluster',/点聚合|聚类/],['Column',/三维柱状|立柱|3D柱/i],['Point',/点位|点图层|散点层/],
  ['Polygon',/多边形|面图层|分区边界/],['Line',/线图层|路线/],['Choropleth',/分级设色|分区设色/]
];
const widgetTerms=[
  ['ChoraPie',/饼图|占比/],['ChoraBar',/柱状图|排行/],['ChoraDateRangeControl',/日期范围|时间范围/],
  ['ChoraDateControl',/单日/],['ChoraTextControl',/搜索/],['ChoraCategoryControl',/下拉|多选/],
  ['ChoraRange',/滑块/],['ChoraPlayback',/时间回放|播放历史/],['ChoraTable',/表格|明细/],
  ['ChoraFormula',/总数|指标卡/],['ChoraTimeSeries',/趋势|时间轴/]
];
const colors={红色:'#d83a35',蓝色:'#2169b4',绿色:'#188654',紫色:'#7044ac',橙色:'#e57a21',灰色:'#737e8b'};
export function layerColor(text){
  return Object.hasOwn(colors,text)?colors[text]:/^#[0-9a-f]{6}$/i.test(text)?text:null;
}
function only(list,what){
  if(list.length!==1)throw Error(list.length?'请用名称或编号明确'+what:'缺少可用的'+what);
  return list[0];
}
function explicit(items,text){
  const compact=v=>v.replace(/\s+/g,'').toLowerCase();
  const ids=new Set(text.match(/[\w.:-]+/g));
  const byId=items.filter(i=>ids.has(i.id));
  if(byId.length)return byId;
  const names=items.filter(i=>i.name?.trim()&&compact(text).includes(compact(i.name)));
  return names.filter(i=>!names.some(j=>compact(j.name)!==compact(i.name)&&compact(j.name).includes(compact(i.name))));
}
function named(items,text){
  const match=explicit(items,text);
  return match.length?match:items;
}
function term(text){
  const normalized=/六边形|蜂窝|H3/i.test(text)?text.replaceAll('网格',''):text;
  const layer=layerTerms.filter(([,pattern])=>pattern.test(normalized));
  if(layer.length)return {type:only(layer,'图层类型')[0]};
  return {component:only(widgetTerms.filter(([,pattern])=>pattern.test(text)),'组件类型')[0]};
}
function field(source,rows,text,numeric){
  const candidates=Object.keys(rows[0]??{}).filter(key=>{
    if([source.key,source.x,source.y,source.geometry,source.time].includes(key))return false;
    return rows.every(r=>numeric?Number.isFinite(r[key]):typeof r[key]==='string');
  });
  const matches=candidates.filter(k=>[k,source.display?.labels?.[k]].some(alias=>alias&&text.includes(alias)));
  return only(matches.length?matches:candidates,'字段');
}
function addWidget(plan,source,rows,text,component,id){
  const config={};
  if(['ChoraTimeSeries','ChoraPlayback','ChoraDateControl','ChoraDateRangeControl'].includes(component)){
    if(!source.time)throw Error('当前来源没有绑定时间列');
    config[component==='ChoraPlayback'?'period':'dimension']=source.time;
  }else if(component==='ChoraRange')config.measure=field(source,rows,text,true);
  else if(component!=='ChoraTable'&&component!=='ChoraFormula')config.dimension=field(source,rows,text,false);
  if(['ChoraFormula','ChoraBar','ChoraPie','ChoraTimeSeries'].includes(component))config.operation='COUNT';
  const side=/左/.test(text)?'left':/底部|下面/.test(text)||component==='ChoraTable'?'bottom':'right';
  const title=widgetTerms.find(([c])=>c===component)[1].exec(text)[0];
  const name=source.name+' · '+(config.dimension??'')+title;
  plan.nodes.push({id,component,name,source:source.id,side,config});
}
function addLayer(plan,s,rows,text,type,id,previous){
  const expected=['Choropleth','Polygon'].includes(type)?'Polygon':type==='Line'?'LineString':'Point';
  if(!rows.some(row=>shape(row,s)?.type.endsWith(expected)))throw Error('几何类型与目标图层不匹配');
  const map=previous?.map??only(named(plan.maps,text),'地图').id;
  const item={id,source:s.id,name:s.name+' · '+kinds[type],map,type};
  if(['Column','Choropleth'].includes(type)){
    item.measure=previous?.measure||field(s,rows,text,true);item.palette='Sunset';
    if(type==='Column'){
      if(rows.some(r=>r[item.measure]<0))throw Error('三维柱高必须为非负值');
      item.autoScale=true;
    }
  }
  if(previous){
    if(previous.distanceBand&&type!=='Point')throw Error('距离分组只适用于点图层。');
    if(!['Point','Line','Polygon','Choropleth','Column'].includes(type)&&
      plan.nodes.some(n=>n.config.targetLayer===id))throw Error('该图层用于明细定位或回放，请另加一层');
    for(const k of ['distanceBand','where','equals','visible','opacity','group','color','global','palette','minZoom','maxZoom',
      'summary','measure','operation','x','y','geometry','key','action','infoFields','infoTitle','infoTheme'])if(k in previous)item[k]=previous[k];
    if(item.measure&&['H3','Quadbin','Cluster'].includes(type))item.operation??='sum';
    if(previous.type!=='Heatmap'&&type!=='Heatmap'){
      for(const k of ['click','hover'])if(k in previous)item[k]=previous[k];
    }
    plan.layers.splice(plan.layers.indexOf(previous),1,item);
  }else plan.layers.push(item);
}
function remove(plan,item){
  if(plan.layers.length===1&&plan.layers.includes(item))throw Error('请先添加替代图层');
  if(plan.filterBindings.some(b=>b.targets?.length===1&&b.targets.includes(item.id)))throw Error('请先调整仅针对该组件的筛选规则');
  for(const list of [plan.layers,plan.nodes])if(list.includes(item))list.splice(list.indexOf(item),1);
  if(plan.controls)plan.controls=plan.controls.filter(c=>c.layer!==item.id);
  for(const c of plan.controls??[])if(c.owners)c.owners=c.owners.filter(k=>k!==item.id);
  for(const n of plan.nodes)if(n.config.targetLayer===item.id){delete n.config.targetLayer;delete n.config.track}
  plan.links=plan.links.filter(l=>![l.from,l.to].some(port=>port.split('.')[0]===item.id));
  plan.filterBindings=plan.filterBindings.filter(b=>b.from!==item.id);
  for(const b of plan.filterBindings)if(b.targets)b.targets=b.targets.filter(t=>t!==item.id);
}
function change(plan,data,text,makeId,context){
  const [left,right,...other]=text.split(/改成|改为|换成|替换为/);
  if(other.length||/不要|不用|别删|取消修改/.test(text))throw Error('请一次说明一个明确操作');
  const adding=/添加|加上|增加|叠加|再加|新增/.test(left);
  if(adding){
    const {type,component}=term(left);
    const available=plan.sources.filter(s=>data[s.id]?.length&&(type?s.geometry||s.x&&s.y:true));
    const matches=explicit(available,text);
    const inherited=component==='ChoraTable'&&/^再加/.test(left)&&byId(available,context);
    const source=matches.length?only(matches,'数据来源'):inherited||only(available,'数据来源');
    const id=makeId('revision');
    if(type)addLayer(plan,source,data[source.id],text,type,id);
    else addWidget(plan,source,data[source.id],text,component,id);
    plan.filterBindings.push({from:id,scope:plan.relations.some(r=>[r.from,r.to].includes(source.id))?'global':'source'});
    return source.id;
  }
  let matches=explicit([...plan.layers,...plan.nodes],left);
  if(!matches.length){
    const kind=term(left);
    matches=kind.type?plan.layers.filter(l=>l.type===kind.type):plan.nodes.filter(n=>n.component===kind.component);
  }
  const item=only(matches,'目标组件'),type=item.type;
  if(/删除|移除|去掉|删掉/.test(left)){remove(plan,item);return}
  if(!type)throw Error('请使用添加或删除操作修改图表');
  if(/隐藏|关闭|显示|打开|开启/.test(left)){item.visible=!/隐藏|关闭/.test(left);return item.summary?.source??item.source}
  if(!right)throw Error('请指明要改成的图层或颜色');
  const color=layerColor(right.trim());
  if(color){
    if(!['Point','Polygon','Line','Column'].includes(type))throw Error('请为此图层选择色板');
    item.color=color;delete item.palette;delete item.category;return item.source;
  }
  const next=term(right).type;
  if(!next)throw Error('请指定新的图层类型');
  addLayer(plan,byId(plan.sources,item.source),data[item.source],text,next,item.id,item);
  return item.summary?.source??item.source;
}
export function revise(current,data,instruction,makeId=uid){
  if(typeof instruction!=='string'||!instruction.trim())throw Error('请输入修改要求');
  const plan=plain(current);
  const steps=instruction.split(/[，。；;\n]/).map(v=>v.trim()).filter(Boolean);
  let context;
  for(const step of steps)context=change(plan,data,step,makeId,context);
  return checkPlan(plan);
}
export function applyRevision(state,instruction){
  const sources=state.p.sources.map(s=>{
    const columns=state.snapshot?.[s.id]?.columns;
    return columns?{...s,display:{labels:Object.fromEntries(columns.map(c=>[c.key,c.label||c.key]))}}:s;
  });
  const next=revise({...state.p,sources},state.data.value,instruction);
  const remaining=new Set([...next.layers,...next.nodes,...next.maps].map(v=>v.id));
  for(const [key,f] of state.filters)if(!remaining.has(f.owner))state.clear(key);
  for(const k of ['layers','nodes','links','controls','panels','filterBindings']){
    if(!next[k])continue;
    state.p[k]=next[k].map(item=>{
      const prev=item.id&&byId(state.p[k]??[],item.id);
      return prev&&JSON.stringify(prev)===JSON.stringify(item)?prev:item;
    });
  }
  if(!remaining.has(state.active.value))state.active.value=next.layers.at(-1)?.id;
}
