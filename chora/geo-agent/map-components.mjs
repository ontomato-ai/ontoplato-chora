import {checkTrackingTools} from '../src/multi/contract.mjs';
import {angle,checkSamples,timestamp} from '../src/multi/observations.mjs';
import {controls,panels,fieldsFor,inputs,editorOnly} from '../src/multi/contract.mjs';
import {widgetKinds,kinds,instant} from '../src/multi/model.mjs';
export const catalog=()=>({map:'ChoraMap',layers:Object.keys(kinds).map(k=>'Chora'+k+'Layer'),
 layerLabels:Object.fromEntries(Object.entries(kinds).map(([k,v])=>['Chora'+k+'Layer',v])),
 widgets:Object.fromEntries(Object.entries(widgetKinds).map(([k,v])=>[k,[v,...fieldsFor(k)]])),controls,panels});
function assert(ok){
 if(!ok)throw Error('组件不适用于当前数据，请核对字段、几何类型和布局');
}
const has=(obj,k)=>typeof k==='string'&&Object.hasOwn(obj,k);
export function componentConfig(w,fields,rows){
 const c=w.component;
 assert(has(widgetKinds,c)&&!(w.field!==undefined&&w.config!==undefined));
 assert(w.config!==null);
 // Input controls bind exactly one field. Some clients nest it under config.
 const nested=has(inputs,c)&&w.config&&Object.keys(w.config).length===1&&Object.hasOwn(w.config,'field');
 const config=nested?{dimension:w.config.field}:w.config??(w.field!==undefined?{dimension:w.field}:c==='ChoraFormula'?{operation:'COUNT'}:{});
 const keys=fieldsFor(c);
 const allow=[...keys,...c==='ChoraPlayback'?['track','samples','history','tools']:c==='ChoraTable'?['viewport','displayColumns']:[],...['ChoraFormula','ChoraBar','ChoraPie','ChoraCategory','ChoraTimeSeries','ChoraComparativeCategory','ChoraComparativePie','ChoraComparativeFormula'].includes(c)?['measure','operation']:[]];
 if(!config||typeof config!=='object'||Array.isArray(config)||!keys.every(k=>Object.hasOwn(config,k)))
   throw Error('请核对 '+c+' 的 config，必填字段 '+keys.join('、'));
 for(const [k,v] of Object.entries(config)){
   if(!allow.includes(k))throw Error('请核对 '+c+'.config.'+k+'，允许参数 '+(allow.join('/')||'无'));
   if(k==='displayColumns'){
     let names;
     try{names=JSON.parse(v)}catch{throw Error('请核对 ChoraTable 的 displayColumns，应为字段名数组的 JSON 字符串')}
     if(typeof v!=='string'||!Array.isArray(names)||!names.length||!names.every(key=>fields.has(key))||names.length!==new Set(names).size)
       throw Error('请核对 ChoraTable 的 displayColumns，只能使用不重复的授权字段名');
     continue;
   }
   if(k==='tools'){checkTrackingTools(config);continue}
   if(k==='history'){
     if(!config.samples||!config.track||typeof v!=='string'||!/^[-\w]+$/.test(v))throw Error('history 需绑定历史类及输入序列');
     continue;
   }
   if(k==='viewport'){assert(v===true);continue}
   if(k==='operation'){
     if(!['COUNT','SUM','AVG','MIN','MAX'].includes(v))throw Error('请核对 operation，仅接受大写 COUNT、SUM、AVG、MIN、MAX');
     continue;
   }
   if(typeof v!=='string'||!fields.has(v))throw Error('请核对 '+c+' 的 '+k+'，只能绑定 fields 返回的字段名');
   if(!rows)continue;
   const values=rows.map(r=>r[v]).filter(x=>x!=null&&x!=='');
   assert(values.length);
   if((['x','y','measure'].includes(k)||c==='ChoraNumericControl')&&!values.every(Number.isFinite))throw Error('请核对 '+c+' 的 '+k+'，需要数值字段');
   if(['ChoraTimeSeries','ChoraPlayback','ChoraDateControl','ChoraDateRangeControl'].includes(c)&&k!=='measure'&&k!=='track'&&k!=='samples')
     if(!values.every(x=>Number.isFinite(instant(x))))
       throw Error('请核对 '+c+' 的时间字段，请从 options.dates 选择完整日期。月份或年份分类不能作为时间戳。');
 }
 if(rows&&c==='ChoraComparativeFormula'&&!config.operation)
   assert(new Set(rows.map(r=>r[config.dimension])).size===rows.length);
 return config;
}
export function widgetGroup(widgets){
 const bars=widgets.filter(w=>w.component==='ChoraControlBar');
 if(bars.length){
   const [bar]=bars;
   assert(bars.length===1&&Object.keys(bar).every(k=>['component','side'].includes(k)));
   const members=widgets.filter(w=>w.panel===bar.component);
   if(!members.length||!members.every(m=>has(inputs,m.component)||has(controls,m.component)))
     throw Error('请核对 ChoraControlBar，只能放输入和地图控件，公式、表格及图表请移至 ChoraDockPanel 或独立放置');
   const sides=new Set([bar,...members].map(w=>w.side).filter(Boolean));
   assert(sides.size<=1);
   const side=[...sides][0]??'top';
   widgets=widgets.filter(w=>w!==bar).map(w=>w.panel===bar.component?{...w,side}:w);
 }
 const containers=widgets.filter(w=>w.component==='ChoraWidgetPanel');
 if(!containers.length)return {children:widgets};
 assert(containers.length===1);
 const [grid]=containers;
 assert(!grid.panel&&!grid.field&&grid.config&&Object.keys(grid.config).every(k=>k==='columns'));
 const {columns}=grid.config;
 assert([1,2,3,4].includes(columns));
 const children=widgets.filter(w=>w!==grid);
 assert(children.length>0);
 const implicit=children.every(w=>!w.panel);
 assert(implicit||children.some(w=>w.panel===grid.component));
 const inGrid=w=>implicit||w.panel===grid.component;
 const sides=new Set(children.filter(inGrid).map(w=>w.side).filter(Boolean));
 if(grid.side)sides.add(grid.side);
 assert(sides.size<=1);
 const side=[...sides][0]??'bottom';
 return {columns,children:children.map(w=>inGrid(w)?{...w,panel:grid.component,side}:w)};
}
export function composeWidgets(plan,choice,s,rows){
 const groups=new Map(),instances=new Map();
 const sequence=choice.widgets.find(w=>w.component==='ChoraPlayback')?.config?.samples;
 const columnsForCard=sequence&&JSON.stringify(Object.keys(s.display.labels).filter(k=>k!==sequence));
 if(sequence)plan.layers.find(l=>l.source===s.id).infoFields=columnsForCard;
 const {children,columns}=widgetGroup(choice.widgets);
 for(const w of children){
   const component=w.component;
   const index=instances.get(component)??0;
   instances.set(component,index+1);
   const id=s.id+component+(index?'_'+index:'');
   const side=component==='ChoraTable'&&!w.config?.viewport?'bottom':w.panel==='ChoraWidgetPanel'&&!w.side?'bottom':w.side??(component==='ChoraFormula'||has(inputs,component)?'top':component==='ChoraLayerManager'?'left':'right');
   const item={id,component,side};
   if(w.panel){
     assert(has(panels,w.panel));
     const key=w.panel+side;
     if(!groups.has(key)){
       const panel={id:s.id+key,component:w.panel,side,...w.panel==='ChoraFloatingPanel'?{map:'map',corner:'top-right'}:{}};
       if(w.panel==='ChoraWidgetPanel')panel.columns=columns??Math.min(4,children.filter(c=>c.panel===w.panel).length);
       (plan.panels??=[]).push(panel);
       groups.set(key,panel.id);
     }
     item.panel=groups.get(key);
   }
   if(has(controls,component)){
     assert(w.field===undefined&&w.config===undefined);
     (plan.controls??=[]).push({...item,map:'map'});
     continue;
   }
   const cfg={...componentConfig(w,new Set(Object.keys(s.display.labels)),rows)};
   if(cfg.samples)checkSamples(rows,s,cfg);
   if(cfg.track||cfg.viewport)cfg.targetLayer=plan.layers.find(l=>l.source===s.id).id;
   if(sequence&&component==='ChoraInfoCard')cfg.infoFields=columnsForCard;
   if(sequence&&component==='ChoraTable'&&!cfg.displayColumns)cfg.displayColumns=columnsForCard;
   const label=cfg.dimension??cfg.measure??cfg.period;
   const title=label?s.display.labels[label]:component==='ChoraFormula'?'数量':component==='ChoraTable'?'明细':widgetKinds[component];
   const missing=cfg.dimension&&rows.filter(r=>r[cfg.dimension]==null||r[cfg.dimension]==='').length;
   const note=missing&&['ChoraPie','ChoraBar','ChoraCategory'].includes(component)?'（未分组 '+missing+' 条）':'';
   plan.nodes.push({...item,source:s.id,name:s.name+' · '+title+note,config:cfg});
   plan.filterBindings.push({from:id,scope:'source'});
 }
}
export function configureLayer(plan,layer,choice,rows){
 const spec=choice.view;
 if(spec===undefined)return;
 assert(spec&&typeof spec==='object');
 const type=spec.component?.match(/^Chora(\w+)Layer$/)?.[1];
 const point=type==='Point'&&layer.type==='Point';
 const optional=point?['bearing','category','live','observed','velocity','stateField','nameField','adaptive','fadeMinutes']:[];
 assert(has(kinds,type)&&Object.keys(spec).every(k=>['component','measure','targetX','targetY',...optional].includes(k)));
 for(const k of optional){
   if(!Object.hasOwn(spec,k))continue;
   const f=spec[k];
   if(k==='fadeMinutes'){assert(spec.observed&&Number.isSafeInteger(f)&&f>0);layer.fadeMinutes=f;continue}
   if(k==='adaptive'){assert(f===true);layer.adaptive=true;continue}
   assert(typeof f==='string'&&Object.hasOwn(plan.sources.find(s=>s.id===layer.source).display.labels,f));
   if(k==='velocity')assert(rows.some(r=>Number.isFinite(r[f]))&&rows.every(r=>r[f]==null||Number.isFinite(r[f])&&r[f]>=0));
   if(k==='observed')assert(rows.every(r=>typeof r[f]==='string'&&Number.isFinite(Date.parse(r[f]))));
   if(k==='stateField'||k==='nameField')assert(rows.every(r=>r[f]==null||typeof r[f]==='string'));
   if(k==='bearing')assert(rows.every(r=>r[f]==null||angle(r[f]))&&rows.some(r=>angle(r[f])));
   if(k==='category'&&!rows.every(r=>typeof r[f]==='string'&&r[f].trim())&&!rows.every(r=>Number.isFinite(r[f])))throw Error('请核对 view.category，应选择完整的文本分类或数值分类字段');
   if(k==='live'){assert(!choice.join);timestamp(rows,f)}
   layer[k]=f;
 }
 if(['VectorTile','RasterTile'].includes(type)||type===layer.type){
   assert(Object.keys(spec).every(k=>k==='component'||k==='measure'||optional.includes(k)));
   if(spec.measure!==undefined){
     assert(typeof spec.measure==='string'&&rows.every(r=>Object.hasOwn(r,spec.measure)&&Number.isFinite(r[spec.measure])));
     assert(!layer.measure||layer.measure===spec.measure);
     layer.measure=spec.measure;
   }
   return;
 }
 assert(layer.type==='Point'?['Heatmap','Cluster','H3','Quadbin','Column','Arc'].includes(type):layer.type==='Polygon'&&type==='Choropleth');
 const numeric=k=>typeof k==='string'&&rows.every(r=>Object.hasOwn(r,k)&&Number.isFinite(r[k]));
 if(spec.measure!==undefined||['Column','Choropleth'].includes(type))assert(numeric(spec.measure));
 if(type==='Arc'){
   assert(spec.targetX!==spec.targetY);
   if(choice.join?.op==='nearest')assert(spec.targetX==='nearestX'&&spec.targetY==='nearestY');
   assert(numeric(spec.targetX)&&numeric(spec.targetY)&&rows.every(r=>Math.abs(r[spec.targetX])<=180&&Math.abs(r[spec.targetY])<=90));
   Object.assign(layer,{targetX:spec.targetX,targetY:spec.targetY});
 }else assert(!spec.targetX&&!spec.targetY);
 layer.type=type;
 if(spec.measure)layer.measure=spec.measure;
 if(type==='Column'){layer.height=25;plan.maps[0].pitch=48}
}
export const editorRequested=plan=>!!plan.controls?.some(c=>editorOnly(c.component));
