import {byId,checkPlan,instant,validId} from '../src/multi/model.mjs';
import {bindArc} from './effects.mjs';
import {tableColumns} from '../src/table-columns.mjs';
import {beijingTime} from '../src/beijing-time.mjs';
import {sameCondition} from './conditions.mjs';

const filters={search:'ChoraTextControl',category:'ChoraCategoryControl',range:'ChoraNumericControl',
  date:'ChoraDateControl',dates:'ChoraDateRangeControl'};
function record(value,keys){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('应用选项无效，需使用对象');
  const invalid=Object.keys(value).filter(k=>!keys.includes(k));
  if(invalid.length)throw Error('应用选项无效，请移除 '+invalid.join('、').slice(0,60)+'，允许字段 '+keys.join('、'));
}
function single(values,what){
  if(values.length!==1)throw Error(what+'没有唯一的已登记绑定，请核对来源和字段');
  return values[0];
}
function allocate(p,prefix){
  const groups=[p.maps,p.layers,p.nodes,p.controls??[],p.panels??[],p.sources];
  let id=prefix;
  while(groups.some(list=>byId(list,id)))id+='_';
  return id;
}
export function applicationOptions(input){
  record(input,['title','sources','app','layers','maps','nodes','panels','controls','filterBindings','links']);
  for(const key of ['maps','nodes','panels','controls','filterBindings','links']){
    if(key in input&&!Array.isArray(input[key]))throw Error(key+' 需为数组');
  }
  for(const m of input.maps??[]){
    record(m,['id','name','source','syncGroup','background','center','zoom','pitch','focus']);
    if(!validId(m.id))throw Error('地图缺少有效 id，请核对允许字段');
  }
  if(typeof input.title!=='string'||!input.title.trim()||!Array.isArray(input.sources)||!input.sources.length)
    throw Error('请提供应用名称和来源');
  for(const spec of input.sources){
    if(typeof spec==='string'&&validId(spec))continue;
    record(spec,['id','type','kind','name','key','x','y','time','geometry']);
    if(!Object.values(spec).every(v=>typeof v==='string'&&v.trim()))throw Error('数据来源配置应为非空字符串');
  }
  const app=input.app??{};
  record(app,['highlight','filters','stepSize','allRecords']);
  for(const k of ['highlight','filters','allRecords']){
    if(app[k]!==undefined&&!Array.isArray(app[k]))throw Error(k+' 需为数组');
    if(k!=='filters'&&app[k]?.some(v=>typeof v!=='string'||!v.trim()))throw Error(k+' 需要非空名称');
  }
  if(app.stepSize!==undefined&&!['minute','hour','day','week','month'].includes(app.stepSize))
    throw Error('不支持的时间粒度');
  return app;
}
export function applicationLayers(options,specs,loaded,bindings){
  if(!Array.isArray(specs))throw Error('图层需为数组');
  const result=[...specs];
  for(const layer of result){
    record(layer,['map','type','source','id','name','predicate','visible','opacity','color','weight','aggregate',
      'category','measure','targetX','targetY','targetSource','resolution','palette','radius','size','width','height','label','infoFields','infoTitle',
      'where','equals','distanceBand','fill','stroke']);
    if(layer.fill!==undefined&&(layer.type!=='Polygon'||typeof layer.fill!=='boolean'))throw Error('面填充须使用布尔值');
    const source=byId(loaded.sources,layer.source);
    if(layer.targetSource!==undefined&&(layer.type!=='Arc'||typeof layer.targetSource!=='string'||!layer.targetSource))
      throw Error('targetSource 只能用于飞线并指定有效的目标来源');
    if(layer.type==='Arc'&&source&&layer.targetSource===undefined)bindArc(layer,source);
    const labels=source?.display?.labels;
    if(layer.infoTitle!==undefined&&(!labels||!Object.hasOwn(labels,layer.infoTitle)))
      throw Error('图层 infoTitle 必须引用可读列，省略此项可自动使用名称列或主键');
    if(layer.predicate){
      const s=byId(loaded.sources,layer.source);
      const rule=single(bindings.predicates.filter(r=>r.type===s?.type&&r.title===layer.predicate),'图层条件');
      if(s.kind!=='ontology'||!loaded.data[s.id].every(row=>rule.values.includes(row[rule.field])))
        throw Error('图层条件与可读枚举不符');
    }
  }
  for(const title of options.highlight??[]){
    const matches=(bindings.predicates??[]).filter(p=>p.title===title&&loaded.sources.some(s=>s.type===p.type));
    const rule=single(matches,'高亮条件');
    const s=single(loaded.sources.filter(s=>s.type===rule.type&&s.kind==='ontology'),'高亮来源');
    if(!Object.hasOwn(s.display.labels,rule.field)||!rule.values.includes(rule.equals)||
       !loaded.data[s.id].every(row=>rule.values.includes(row[rule.field])))throw Error('高亮条件与当前可读枚举不符');
    if(!result.some(l=>l.source===s.id&&l.type==='Point'&&!l.predicate&&!l.where))
      throw Error('需保留全部点位，再叠加高亮');
    if(!result.some(l=>l.source===s.id&&l.predicate===title))result.push({type:'Point',source:s.id,predicate:title});
  }
  return result;
}
function addFilters(p,options,data,custom,notes){
  const requested=options.filters??(custom?[]:p.sources.filter(s=>s.time).map(s=>({source:s.id,kind:'dates'})));
  const targets=id=>p.filterBindings.find(b=>b.from===id&&b.scope==='targets')?.targets;
  const explicit=[...p.nodes];
  const seen=p.nodes.map(n=>({code:JSON.stringify([n.source,n.config.dimension,n.component]),targets:targets(n.id)}));
  for(const item of requested){
    record(item,['source','kind','field','id','side','panel','name']);
    const s=byId(p.sources,item.source);
    if(!s?.display||!Object.hasOwn(filters,item.kind))throw Error('未知筛选类型或来源');
    const date=['dates','date'].includes(item.kind);
    const key=item.field??(date?s.time:undefined);
    if(!key||!Object.hasOwn(s.display.labels,key)||date&&key!==s.time)throw Error('请使用可读字段，日期必须使用已绑定时间');
    const values=data[s.id].map(r=>r[key]).filter(x=>x!=null&&x!=='');
    if(item.kind==='range'&&!values.every(Number.isFinite))throw Error('范围筛选要求数值列');
    if(date&&!values.every(v=>Number.isFinite(instant(v))))throw Error('日期筛选要求可解析的时间');
    if(!values.every(v=>['string','number','boolean'].includes(typeof v)))throw Error('筛选字段包含复合对象');
    const code=JSON.stringify([s.id,key,filters[item.kind]]);
    const scope=targets(item.id);
    const same=explicit.find(n=>n.source===s.id&&n.component===filters[item.kind]&&n.config.dimension===key);
    if(date&&custom&&same&&(!item.id||item.id===same.id)&&!item.panel&&!item.side&&!item.name){
      notes.push('日期筛选已由 '+same.id+' 提供，已合并重复的快捷筛选');
      continue;
    }
    if(seen.some(prev=>prev.code===code&&(!scope||!prev.targets||scope.some(id=>prev.targets.includes(id)))))
      throw Error('重复的筛选条件，比较时请指定互不重叠的联动目标');
    seen.push({code,targets:scope});
    if(item.name!==undefined&&(typeof item.name!=='string'||!item.name.trim()))throw Error('筛选名称无效');
    const name=item.name??(date?s.name+'日期（北京时间）':(item.kind==='search'?'搜索':'')+s.display.labels[key]);
    p.nodes.push({id:item.id??allocate(p,'filter'+p.nodes.length),component:filters[item.kind],source:s.id,
      name,...item.panel?{panel:item.panel}:{side:item.side??'top'},config:{dimension:key}});
  }
}
function linkedSources(p,s){
  const connected=new Set([s.id]);
  for(const id of connected)for(const r of p.relations){
    if(r.kind!=='key')continue;
    if(r.from===id)connected.add(r.to);
    if(r.to===id&&r.direction==='both')connected.add(r.from);
  }
  return connected;
}
function linkedLayer(p,s,selected,table){
  const connected=linkedSources(p,s);
  if(!p.layers.some(l=>connected.has(l.source)||connected.has(l.aggregate)))
    throw Error(s.name+' 没有到地图的已登记关联，无法保证联动，请核对中间来源或使用独立布局');
  const layers=p.layers.filter(l=>connected.has(l.source)&&l.visible!==false&&
    (l.source===s.id?sameCondition(l,table):!l.where)&&
    ['Point','Line','Polygon','Choropleth','Column'].includes(l.type));
  if(selected)return single(layers.filter(l=>l.id===selected),'明细定位图层');
  const own=layers.filter(l=>l.source===s.id);
  return own.length===1?own[0]:layers.length===1?layers[0]:null;
}
function columnsFor(s,cfg,rows){
  const columns=tableColumns(cfg.displayColumns,Object.keys(s.display.labels));
  return columns.map(c=>{
    if(c.field===s.key&&s.kind==='ontology')return {...c,type:'object',objectType:s.type};
    if(c.type==='object')return c;
    const hasZone=/[（(]UTC[）)]$/i.test(c.title);
    const values=rows.map(row=>row[c.field]).filter(v=>v!=null&&v!=='');
    if(c.field!==s.time&&!(hasZone&&values.length&&values.every(beijingTime)))return c;
    if(values.length&&values.every(v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(instant(v))))return {field:c.field,title:c.title};
    if(!values.every(v=>typeof v==='string'&&beijingTime(v)))throw Error(s.name+' 时间格式不明确，无法按北京时间显示');
    const name=c.title.replace(/[（(](UTC|北京时间)[）)]$/i,'').trim();
    return {field:c.field,title:name+'（北京时间）',type:'datetime',timeZone:'Asia/Shanghai'};
  });
}
function arrange(p){
  p.panels??=[];
  for(const control of p.controls)if(control.component==='ChoraMapLegend')control.side='left';
  const group=(members,component,side)=>{
    if(!members.length)return;
    const id=allocate(p,'panel'+p.panels.length);
    p.panels.push({id,component,side,columns:1});
    for(const member of members){delete member.side;member.panel=id}
  };
  group(p.nodes.filter(n=>n.side==='top'),'ChoraControlBar','top');
  group(p.nodes.filter(n=>n.component==='ChoraTimeSeries'),'ChoraDockPanel','bottom');
}
// Assembly only changes the new declaration. Keeping the original reader data separate
// also prevents a saved application from inheriting the author's snapshot or identity.
export function assembleApplication(p,options,loaded,custom=false,notes=[]){
  for(const id of options.allRecords??[])if(!validId(id)||!byId(p.sources,id)?.display)throw Error('全量展示来源不存在');
  for(const n of p.nodes){
    const s=byId(p.sources,n.source),cfg=n.config;
    if(cfg.related&&options.allRecords?.includes(s.id)){
      delete cfg.related;
      if(n.component==='ChoraFormula')n.name=s.name+'数';
    }
    if(n.component==='ChoraTimeSeries')cfg.stepSize=cfg.stepSize&&custom?cfg.stepSize:options.stepSize??cfg.stepSize??'hour';
    if(n.component!=='ChoraTable')continue;
    const target=linkedLayer(p,s,cfg.targetLayer,n);
    if(target)cfg.targetLayer=target.id;
    else delete cfg.targetLayer;
    cfg.displayColumns=JSON.stringify(columnsFor(s,cfg,loaded.data[s.id]));
  }
  addFilters(p,options,loaded.data,custom,notes);
  if(!custom)arrange(p);
  return p;
}
export function applicationCheck(plan,catalog){
  checkPlan(plan);
  const names=new Set(catalog.map(c=>c.componentId));
  const required=['ChoraMap',...plan.layers.map(l=>'Chora'+l.type+'Layer'),
    ...[...plan.nodes,...plan.controls??[],...plan.panels??[]].map(n=>n.component)];
  const missing=[...new Set(required.filter(name=>!names.has('chora:'+name)))];
  if(missing.length)throw Error('当前组件目录缺少 '+missing.join('、')+'，请先核对组件包版本');
  return [...new Set(required)];
}
