// Presentation only. Never rewrite a binding, a filter key, a stored row or an explicit alias.
const common=new Map(Object.entries({id:'编号',$row:'记录编号',name:'名称',status:'状态',note:'说明',
  longitude:'经度',latitude:'纬度',geometry:'空间范围',created_at:'创建时间',count:'数量',value:'数值'}));

const resultFields=new Map(Object.entries({
  meters:'距离（米）',seconds:'行驶时间（秒）',ids:'对应地点',stops:'访问顺序',edges:'途经路段',method:'计算方式',
  areaM2:'面积（平方米）',coveredM2:'已覆盖面积（平方米）',blindM2:'未覆盖面积（平方米）',
  coverage:'面积覆盖比例',cluster:'所属分组',role:'点位类型',sum:'周边合计',giStar:'局部聚集得分',
  before:'原顶点数',after:'简化后顶点数',maxEdge:'最大边长（米）',tolerance:'简化容差（米）',crs:'坐标系',
  gain:'新增覆盖量',covered:'覆盖对象',uncovered:'未覆盖区域'
}));

const resultTitles=new Map(Object.entries({
  '逐点最近邻':'每个地点最近的对象','最近邻':'最近的地点','缓冲区':'周边范围','几何交集':'重叠范围',
  '局部热点 Gi*':'局部高低分布','密度聚类':'密集分组','H3 统计':'蜂窝格统计','多点路线优化':'访问顺序与路线'
}));
const resultSource=s=>s?.kind==='snapshot'&&s.id==='result'&&s.key==='rowId';
const methods=new Map([['Held-Karp · seconds','总用时最少'],['Held-Karp · meters','总路程最短'],
  ['Dijkstra · seconds','用时最少'],['Dijkstra · meters','路程最短']]);
const roles=new Map([['core','密集点'],['border','边缘点'],['noise','未分组']]);
export function sourceLabel(source){
  if(resultSource(source)&&resultTitles.has(source.name))return resultTitles.get(source.name);
  const name=source.name||source.type||source.id;
  return /WGS84|ISO 8601/.test(name)?name.split(/[，。]/)[0]||name:name;
}

function flags(label){
  return typeof label==='string'&&label.match(/(?:^|[，,（(])\s*1\s+([^，,。/]+?)\s*[，,/]\s*0\s+([^，,。)）]+)[。)）]?$/u);
}
const meters=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
export function distanceLabel(label){
  return typeof label==='string'&&/(?:距|距离|半径|长度).*[(（]米[）)]$/.test(label);
}
export function displayHeading(original,title,fallback){
  const pair=flags(original);
  if(pair&&pair[1]==='已覆盖'&&['未覆盖','盲区'].includes(pair[2])&&
      (!title||title===original||flags(title)))return '覆盖状态';
  return title&&title!==original?title:fallback;
}
const precisionLabels=new Set(['面积（平方米）','已覆盖面积（平方米）','未覆盖面积（平方米）','局部聚集得分','面积覆盖比例']);
const share=new Intl.NumberFormat('zh-CN',{style:'percent',maximumFractionDigits:2});
export function formattedAnalysis(label){
  return precisionLabels.has(label)||label==='计算方式'||label==='点位类型';
}
export function businessValue(label,value){
  if(precisionLabels.has(label)&&value!=null&&String(value).trim()&&Number.isFinite(Number(value))){
    const n=Number(value);
    if(n!==0&&Math.abs(n)<0.01)return String(value);
    return label==='面积覆盖比例'?share.format(n):meters.format(n);
  }
  if(distanceLabel(label)&&(typeof value==='number'||typeof value==='string')&&String(value).trim()&&Number.isFinite(Number(value))){
    const n=Number(value);
    return n!==0&&Math.abs(n)<0.01?String(n):meters.format(n);
  }
  if(label==='计算方式')return methods.get(value)??value;
  if(label==='点位类型')return roles.get(value)??value;
  return categoryValue(label,value);
}
export function categoryValue(label,value){
  const pair=flags(label);
  if(!pair)return value;
  if(value===1||value==='1'||value===true)return pair[1];
  if(value===0||value==='0'||value===false)return pair[1]==='已覆盖'&&pair[2]==='盲区'?'未覆盖':pair[2];
  return value;
}

export function fieldLabel(source,key,provided){
  const original=source?.display?.labels?.[key];
  if(provided&&provided!==original&&provided!==key)return provided;
  const text=metricTitle(original?.trim()||key);
  if(text==='唯一对象标识')return '编号';
  if(text===key){
    if(source?.key===key)return '编号';
    if(source?.x===key)return '经度';
    if(source?.y===key)return '纬度';
    if(source?.time===key)return '记录时间';
    if(resultSource(source)&&resultFields.has(key))
      return resultFields.get(key);
    return common.get(key)??key;
  }
  const pair=flags(text);
  if(pair)return displayHeading(text,null,pair[1]+' / '+pair[2]);
  if(/^WGS84\s+GeoJSON/i.test(text))return '地图范围';
  if(/^WGS84\s+(?:Multi)?(?:Polygon|LineString)/i.test(text))
    return text.replace(/^WGS84\s+\w+\s*/i,'')||'地图范围';
  if(/^ISO 8601 /.test(text))return text.slice(9).split(/[，。]/)[0];
  if(/^\S+编号用 .+连接，/.test(text))return text.split('用 ')[0]+'组合';
  if(text.includes('降序')&&text.includes('升序'))return '排序名次';
  return text.replace(/^WGS84\s+/i,'').replace(/^(经度|纬度)，度$/,'$1')
    .replace(/，(?:人民币)?(元\/月|单\/日|件\/日)$/,'（$1）');
}

export function columnFor(source,column){
  const {key,label}=column;
  const raw=source?.display?.labels?.[key]??label;
  const owner=source?.display?.labels?.[key]?source:{...source,display:{labels:{[key]:raw}}};
  return {...column,label:fieldLabel(owner,key,label),originalLabel:resultSource(source)&&raw===key&&resultFields.has(key)?resultFields.get(key):raw};
}

import {metricTitle} from './metric-title.mjs';
export function itemLabel(source,item){
  const name=metricTitle(item.name||item.id);
  if(!source)return name;
  if(name===source.name||name===source.type)return sourceLabel(source);
  const labels=source.display?.labels??{};
  for(const key of Object.keys(labels)){
    if(name===key||name===labels[key])return fieldLabel(source,key);
  }
  return name;
}
