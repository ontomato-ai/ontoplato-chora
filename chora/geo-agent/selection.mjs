import {checkLimit} from '../src/multi/chart-mode.mjs';
import {checkFrame} from '../src/multi/free-geometry.mjs';
import {byId,widgetKinds,validId,instant} from '../src/multi/model.mjs';
import {describeMember} from '../src/multi/contract.mjs';

function keys(value,allowed){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('组件配置需使用对象');
  const bad=Object.keys(value).filter(k=>!allowed.includes(k));
  if(bad.length)throw Error('组件配置含未声明的字段 '+bad.join('、').slice(0,50)+'，允许字段 '+(allowed.join('、')||'无'));
}
function validateNode(n,source,rows){
  if(!Object.hasOwn(widgetKinds,n.component)||!source?.display||!validId(n.id))throw Error('组件或来源未登记');
  const spec=describeMember(n.component,{},widgetKinds);
  keys(n,[...spec.fields,'where','equals','conditionLayer']);
  checkFrame(n);
  keys(n.config,[...spec.requiredConfig,...spec.optionalConfig].filter(k=>k!=='related'));
  if(n.layout!==undefined&&!['auto','wide','primary','split'].includes(n.layout))throw Error('布局无效');
  if(n.name!==undefined&&(typeof n.name!=='string'||!n.name.trim()))throw Error('组件名称无效');
  if(n.global!==undefined&&typeof n.global!=='boolean')throw Error('组件筛选开关无效');
  const cfg=n.config;
  checkLimit(spec.kind,cfg);
  if(cfg.multiple!==undefined&&typeof cfg.multiple!=='boolean')throw Error('多选开关无效');
  if('initialValue' in cfg){
    if(!rows.some(r=>r[source.key]===cfg.initialValue))throw Error('选择器初始主键不可用');
    if(cfg.labelField&&rows.some(r=>typeof r[cfg.labelField]!=='string'||!r[cfg.labelField].trim()))throw Error('名称列存在无效值');
    if(cfg.flagField&&rows.some(r=>![true,false,0,1].includes(r[cfg.flagField])))throw Error('状态列必须是布尔或 0/1 值');
  }
  if(cfg.bins!==undefined&&(!Number.isInteger(cfg.bins)||cfg.bins<1||cfg.bins>100))throw Error('分桶数超出编辑器范围');
  for(const key of ['displayColumns','infoFields','placeholder','unit','targetLayer','palette','infoTheme']){
    if(key in cfg&&(typeof cfg[key]!=='string'||!cfg[key].trim()))throw Error('组件参数无效 '+key);
  }
  for(const field of ['dimension','measure','device','period','track','series','rowKey','x','y','infoTitle','labelField','flagField']){
    if(!(field in cfg))continue;
    const key=cfg[field];
    if(field==='device'&&n.component==='ChoraInfoCard'&&!Object.hasOwn(source.display.labels,key))
      throw Error('ChoraInfoCard.config.device 应填写主键列名 '+source.key+'，对象主键值请填在 maps.focus.id');
    if(typeof key!=='string'||!Object.hasOwn(source.display.labels,key))throw Error('组件引用不可读字段 '+field);
    if(field==='rowKey'&&key!==source.key)throw Error('明细定位须使用已登记主键');
    const values=rows.map(row=>row[key]).filter(x=>x!=null&&x!=='');
    if(['ChoraDateControl','ChoraDateRangeControl','ChoraTimeSeries','ChoraPlayback'].includes(n.component)&&
      ['period','dimension'].includes(field)&&(key!==source.time||values.some(v=>!Number.isFinite(instant(v)))))
      throw Error('请使用已绑定且可解析的时间列');
    const numeric=field==='measure'&&cfg.operation!=='DISTINCT'||['x','y'].includes(field)||n.component==='ChoraNumericControl';
    if(numeric&&values.some(v=>!Number.isFinite(v)))throw Error('度量须使用数值列');
  }
}
function connected(p,source,target){
  const seen=new Set([source]);
  for(const id of seen)for(const r of p.relations){
    if(r.from===id)seen.add(r.to);
    if(r.to===id&&r.direction==='both')seen.add(r.from);
  }
  return seen.has(target);
}
export function validateSelection(request,p,data){
  for(const n of request.nodes??[])validateNode(n,byId(p.sources,n.source),data[n.source]);
  for(const map of p.maps){
    checkFrame(map);
    if(!p.layers.some(l=>l.map===map.id))throw Error('每张地图都需要指定图层');
    if(map.source&&!p.layers.some(l=>l.map===map.id&&l.source===map.source))throw Error('地图筛选来源未绑定本图图层');
  }
  for(const c of request.controls??[])keys(c,['id','component','name','side','panel','map','layer','tools','owners']);
  for(const box of request.panels??[])keys(box,['id','component','name','side','columns','corner','map']);
  for(const b of request.filterBindings??[]){
    keys(b,['from','scope','targets']);
    if(!validId(b.from))throw Error('联动来源无效');
    if((b.scope==='targets')!==('targets' in b)||b.targets&&(!Array.isArray(b.targets)||new Set(b.targets).size!==b.targets.length))
      throw Error('联动目标无效');
  }
  for(const l of request.links??[])keys(l,['from','to']);
}
export function validateConnections(p){
  const items=[...p.layers,...p.nodes,...p.maps];
  for(const b of p.filterBindings){
    for(const id of b.targets??[]){
      const from=byId(items,b.from),to=byId(items,id);
      if(!from?.source||!to?.source||!connected(p,from.source,to.source))throw Error('筛选目标缺少已登记的关联');
    }
  }
  for(const link of p.links){
    if(typeof link?.from!=='string'||typeof link.to!=='string')throw Error('请把连线两端分别写成“组件编号.端口”，默认点选详情无需连线。');
    const [from,out,...more]=link.from.split('.'),[to,input,...extra]=link.to.split('.');
    const a=byId(items,from),b=byId(p.nodes,to);
    const pick=out==='activeId'&&a?.type&&input==='selectedDevice'&&b?.component==='ChoraInfoCard'&&
      b.config.device===byId(p.sources,b.source)?.key;
    const group=['ChoraCategory','ChoraBar','ChoraPie','ChoraCategoryControl','ChoraComparativeCategory','ChoraComparativePie'];
    const values=out==='values'&&input==='selectedCategories'&&group.includes(a?.component)&&
      group.includes(b?.component)&&a.config.dimension===b.config.dimension;
    if(more.length||extra.length||!(pick||values)||a.source!==b.source)throw Error('请核对连线端口和来源');
  }
}
