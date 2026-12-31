import {checkCardStyle} from './card-style.mjs';
// Shared by catalog generation, the composer and validation in render.py.
export const controls={
  ChoraLayerManager:'图层管理',ChoraLayerStyleEditor:'图层样式',ChoraInteractionEditor:'交互配置',
  ChoraFilterControl:'筛选条件',ChoraMapLegend:'地图图例',ChoraMapControls:'地图工具',ChoraLinkEditor:'联动配置'
};
export const editorOnly=name=>['ChoraLinkEditor','ChoraLayerStyleEditor','ChoraInteractionEditor'].includes(name);
export const inputs={
  ChoraTextControl:'文本搜索',ChoraCategoryControl:'分类选择',ChoraDateControl:'日期',
  ChoraDateRangeControl:'起止日期',ChoraNumericControl:'数值范围'
};
export const panels={ChoraDockPanel:'停靠面板',ChoraFloatingPanel:'地图浮窗',ChoraControlBar:'横向控件栏',ChoraWidgetPanel:'图表网格'};
export const sides=['top','left','right','bottom'],corners=['top-left','top-right','bottom-left','bottom-right'];
export const tools={zoom:'缩放',world:'全球',box:'矩形圈选',polygon:'多边形',clear:'清除选区',view:'按视野筛选',fit:'定位数据',pitch:'2D / 3D',base:'底图'};
export const aliases={CategoryList:'ChoraCategory',CategoryShare:'ChoraPie',PieChart:'ChoraPie',TimeDistribution:'ChoraTimeSeries',
  Formula:'ChoraFormula',Histogram:'ChoraHistogram',NumericRange:'ChoraRange',DataTable:'ChoraTable'};
export const required={
  ChoraFormula:[],ChoraTable:[],ChoraInfoCard:['device'],ChoraPlayback:['period'],
  ChoraHistogram:['measure'],ChoraRange:['measure'],ChoraScatterPlot:['x','y'],
  ChoraComparativeFormula:['dimension','measure'],ChoraComparativePie:['dimension','series'],
  ChoraComparativeCategory:['dimension','series']
};
export const canonical=id=>aliases[id]??id;
export const fieldsFor=id=>required[canonical(id)]??['dimension'];
export const controlDefaults={ChoraLayerManager:'left',ChoraMapLegend:'bottom',ChoraFilterControl:'top',ChoraMapControls:'top'};
// With no controls field MapCanvas already exposes its own toolbar.
export function needsMapTools(p,map,workspace){
  return !!workspace&&Array.isArray(p.controls)&&!p.controls.some(c=>
    c.component==='ChoraMapControls'&&(!c.map||c.map===map));
}
export function defaultControls(p){
  const ids=new Set([...p.sources,...p.maps,...p.nodes,...p.layers,...p.panels??[]].map(v=>v.id));
  function create(component,map){
    let id='ui_'+component+(map?'_'+map:'');
    while(ids.has(id))id+='_';
    ids.add(id);
    return {id,component,...map?{map}:{},side:controlDefaults[component]};
  }
  return [create('ChoraLayerManager'),create('ChoraFilterControl'),...p.maps.flatMap(m=>[create('ChoraMapControls',m.id),create('ChoraMapLegend',m.id)])];
}
export function emphasis(p,strict=false){
  const focused=p.nodes.filter(n=>['primary','split'].includes(n.layout));
  if(strict&&focused.length>1)throw Error('只能指定一个主视图或等宽分栏');
  const node=focused[0];
  if(!node)return null;
  const box=p.panels?.find(panel=>panel.id===node.panel);
  const side=node.panel?box?.side:node.side;
  if(!['left','right'].includes(side)||box?.component==='ChoraFloatingPanel'){
    if(strict)throw Error('主视图和等宽分栏须停靠在左侧或右侧');
    return null;
  }
  return {side,mode:node.layout,id:node.id,panel:node.panel};
}
export function checkLayout(p){
  emphasis(p,true);
  for(const n of p.nodes)checkCardStyle(n.cardStyle);
  const has=(list,id)=>list?.some(i=>i.id===id);
  const fail=msg=>{throw Error(msg)};
  for(const item of [...p.panels??[],...p.controls??[],...p.nodes]){
    if(item.side!==undefined&&!sides.includes(item.side))fail('停靠位置无效');
    if(item.panel!==undefined&&!has(p.panels,item.panel))fail('面板不存在');
    if(item.map!==undefined&&!has(p.maps,item.map))fail('控件引用地图无效');
  }
  for(const a of p.panels??[]){
    if(!Object.hasOwn(panels,a.component)||a.panel!==undefined||a.source!==undefined)fail('布局组件无效');
    if(a.component==='ChoraFloatingPanel'&&(!a.map||!corners.includes(a.corner)))fail('浮窗需指定地图及角落');
    if(a.columns!==undefined&&![1,2,3,4].includes(a.columns))fail('面板列数无效');
  }
  for(const c of p.controls??[]){
    if(c.source!==undefined||!Object.hasOwn(controls,c.component))fail('未知地图控件');
    if(c.component==='ChoraMapControls'&&!c.map)fail('地图工具须绑定地图');
    if(c.tools!==undefined&&(c.component!=='ChoraMapControls'||!Array.isArray(c.tools)||c.tools.some(t=>!Object.hasOwn(tools,t))))fail('地图工具无效');
    if(c.layer!==undefined&&!p.layers.some(l=>l.id===c.layer&&(!c.map||l.map===c.map)))fail('控件引用图层无效');
    if(c.owners!==undefined&&(!Array.isArray(c.owners)||c.owners.some(id=>!has([...p.nodes,...p.layers,...p.maps],id))))fail('筛选来源无效');
  }
}
const optional={
  ChoraPlayback:['track','targetLayer','samples','history','archive','tools'],
  ChoraComparativeFormula:['operation'],
  ChoraComparativeCategory:['measure','operation','palette'],
  ChoraComparativePie:['measure','operation','palette'],
  ChoraInfoCard:['infoFields','infoTheme','infoTitle'],ChoraTable:['displayColumns','targetLayer','rowKey','related','viewport'],
  ChoraCategoryControl:['multiple','initialValue','labelField','flagField'],ChoraTextControl:['placeholder'],ChoraHistogram:['bins'],
  ChoraTimeSeries:['measure','operation','stepSize','unit'],
  ChoraFormula:['measure','operation'],ChoraCategory:['palette','measure','operation','displayLimit'],
  ChoraBar:['mark','palette','measure','operation','displayLimit'],ChoraPie:['palette','measure','operation','displayLimit']
};
const emit={
  ChoraTextControl:'substring',ChoraCategoryControl:'values',ChoraDateControl:'date',ChoraDateRangeControl:'dateRange',
  ChoraNumericControl:'range',ChoraCategory:'values',ChoraPie:'values',ChoraBar:'values',ChoraRange:'range',
  ChoraTimeSeries:'timeRange',ChoraPlayback:'timeRange',ChoraHistogram:'bins',
  ChoraComparativeCategory:'values',ChoraComparativePie:'values',ChoraTable:'rowHover / rowClick when config.targetLayer is bound'
};
export function describeMember(name,kinds,widgets){
  if(name==='ChoraMap')return {section:'maps',schema:'multi-map.json',fields:['id','name','center','zoom','pitch','globe','presentation','background','source','syncGroup','focus','freeBox']};
  if(Object.hasOwn(controls,name))return {section:'controls',fields:['id','component','panel','side','name',
    ...['ChoraFilterControl','ChoraLinkEditor'].includes(name)?[]:name==='ChoraMapControls'?['map']:['map','layer']],
    ...(name==='ChoraMapControls'?{required:['map'],tools:Object.keys(tools)}:{}),
    ...(name==='ChoraFilterControl'?{owners:'optional array of filter owner IDs'}:{})};
  if(Object.hasOwn(panels,name))return {section:'panels',fields:['id','component','name','columns','side','map','corner'],sides,corners};
  if(Object.hasOwn(widgets,name))return {section:'nodes',fields:['id','component','name','source','config','panel','side','layout','global','cardStyle','freeBox'],
    receives:'filtered rows via source and declared relations',emits:emit[canonical(name)]??null,
    requiredConfig:fieldsFor(name),optionalConfig:optional[canonical(name)]??[],kind:canonical(name),binding:'filterBindings.from = id; scope global/source/self/highlight/view/targets; targets are layer or node IDs'};
  const type=Object.keys(kinds).find(k=>'Chora'+k+'Layer'===name);
  return type?{section:'layers',type,...type==='Point'?{optional:['voyage','bearing','category','live','observed','velocity','stateField','nameField','adaptive','fadeMinutes']}:{},required:['id','source','map','type']}:{section:'legacy'};
}

export const trackingTools=Object.freeze({
  segments:'按时间间隔断线，按速度或状态分段着色',
  favorites:'个人关注清单和快速定位',
  regions:'自定义区域和进出记录',
  stays:'零速或半径内停留点及观测时长',
  events:'速度与状态变化时间轴，联动回放',
  monitor:'关注对象的页面内主动提醒及重开补查',
  overlay:'由使用者选择另一个授权时空点来源叠加对照'
});
export function checkTrackingTools(cfg){
  const list=cfg.tools;
  if(!cfg.history||!Array.isArray(list)||!list.length||new Set(list).size!==list.length||
    list.some(k=>typeof k!=='string'||!Object.hasOwn(trackingTools,k)))
    throw Error('tools 需配合 history，且只能选用不重复的追踪工具');
}
