import {controls,required} from '../src/multi/contract.mjs';
import {joinPath} from './join-path.mjs';
import {samplesOf,timestamp} from '../src/multi/observations.mjs';
import {instant,shape} from '../src/multi/model.mjs';
import {overviewSize} from '../applications/chora/business-pyramid.mjs';

export function optionsFor(plan,rows,fields){
 const source=plan.sources[0],geometry=plan.layers[0].type;
 const dates=[],numeric=[];
 for(const {field,key} of fields){
   if(key||[source.x,source.y].includes(field))continue;
   const values=rows.map(r=>r[field]).filter(v=>v!=null&&v!=='');
   if(!values.length)continue;
   if(values.every(Number.isFinite)){
     numeric.push({field,min:values.reduce((a,b)=>Math.min(a,b)),max:values.reduce((a,b)=>Math.max(a,b)),missing:rows.length-values.length});
   }else if(values.every(v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}/.test(v)&&Number.isFinite(instant(v))))dates.push(field);
 }
 const options={dates,numeric};
 if(geometry!=='Point'||!rows.length)return options;
 const batches=dates.filter(field=>{
   try{return !!timestamp(rows,field)}catch{return false}
 });
 const sequences=fields.filter(({field})=>rows.every(row=>{
   if(!String(row[field]).startsWith('[['))return false;
   try{
     const [,x,y]=samplesOf(row[field]).at(-1);
     return row[source.x]===x&&row[source.y]===y;
   }catch{return false}
 })).map(({field})=>field);
 if(batches.length)options.batches=batches;
 if(sequences.length)options.sequences=sequences;
 const points=rows.map(row=>[...shape(row,source).coordinates.slice(0,2),1]);
 if(points.some(([x,y])=>!Number.isFinite(x)||!Number.isFinite(y)||x< -180||x>=180||Math.abs(y)>85.05112878))return options;
 const cells=overviewSize(points);
 return {...options,overviewCells:cells,aggregates:cells<rows.length};
}

export function spatialCounts(rows,join){
 const matched=rows.filter(r=>r.matchCount>0).length;
 return {operation:join.op,keep:join.keep,shown:rows.length,matched,unmatched:rows.length-matched,
   multiple:rows.filter(r=>r.matchCount>1).length,pairs:rows.reduce((a,r)=>a+r.matchCount,0)};
}
function checkNestedCoverage(config,question){
 const radii=[...question.matchAll(/(?:周围|周边|半径)\s*(\d+(?:\.\d+)?)\s*(公里|千米|米)/g)]
   .map(m=>Number(m[1])*(m[2]==='米'?1:1000));
 if(radii.length<2||!/(?:只统计|仅统计|只考虑|限定为|只计入|只计)[^，。？]*?(?:周围|周边|半径)\s*\d/.test(question))return;
 let paths=config.map(joinPath).filter(path=>radii.every((r,i)=>path[i]?.op==='radius'&&path[i].meters===r));
 if(!paths.length)throw Error('请核对两段范围或多段范围，按原话顺序逐层填写 join.meters，先筛选中间对象。');
 const clauses=question.split(/(?:周围|周边|半径)\s*\d+(?:\.\d+)?\s*(?:公里|千米|米)/);
 for(let i=1;i<=radii.length;i++){
   const limits=clauses[i].split(/[，。？]/)[0].matchAll(/(至少|不少于|不超过|至多|超过|少于)有?\s*(\d+)\s*(?:个|家|座|处|条)/g);
   for(const [,word,count] of limits){
     const op={至少:'gte',不少于:'gte',不超过:'lte',至多:'lte',超过:'gt',少于:'lt'}[word];
     const holds=f=>f?.field==='matchCount'&&f.op===op&&f.value===Number(count)||Array.isArray(f?.all)&&f.all.some(holds);
     paths=paths.filter(path=>holds(i===1?config.find(c=>c.join===path[0])?.filter:path[i-2].filter));
     if(!paths.length)throw Error('请核对中间对象数量门槛，使用对应层的 matchCount，比较方式与数量必须符合原话。');
   }
 }

}
export function checkEvidence(config,question){
 checkNestedCoverage(config,question);
 for(const {view,widgets} of config){
   if(view?.fadeMinutes!==undefined&&![...question.normalize('NFKC').matchAll(/(\d+)\s*分钟/g)].some(m=>Number(m[1])===view.fadeMinutes))
     throw Error('请核对 fadeMinutes，只能使用用户给定的分钟数');
   if(!view?.live)continue;
   const need=[];
   if(/视野(内|中|范围).{0,6}(清单|列表|明细)/.test(question)&&!widgets.some(w=>w.component==='ChoraTable'&&w.config?.viewport===true))need.push('视野明细的 ChoraTable config.viewport=true');
   if(/完整历史|多.{0,5}同步回放|同步回放多/.test(question)&&!widgets.some(w=>w.component==='ChoraPlayback'&&w.config?.history))need.push('完整或同步回放的 ChoraPlayback config.history 从 options.histories 核实，同时绑定 samples、track、period 和 view.observed');
   if(/缩放.{0,6}聚合|缩小.{0,6}聚合/.test(question)&&view.adaptive!==true)need.push('缩放聚合 view.adaptive=true');
   if(need.length)throw Error('请核对原话要求，缺少'+need.join('，')+'。无相应字段时明确说明限制。');
 }
 const has=op=>config.some(c=>joinPath(c).some(j=>j.op===op));
 if(/穿过|穿越|贯穿/.test(question)&&/哪些|几条|多少|数量/.test(question)&&!has('crosses'))
   throw Error('请核对线穿面关系，主来源和关联目标需分别为面和线或线和面。join.op 使用 crosses，需同一条线在面内外均有长度，擦边和沿边不计。');
 if(/相交|交叠/.test(question)&&/几|多少|数量|哪些/.test(question)&&!has('intersects'))
   throw Error('请核对，必须按实际几何相交核算，使用 intersects，不能用已有分类替代');
 if(/落在[^？。]{0,20}(?:范围内|边界内|区内)/.test(question)&&/几|多少|数量|哪些/.test(question)&&!has('within'))
   throw Error('请核对，点落面需用 within 核算，不能使用现成分类替代');
}

// Normalize only equivalent spellings at the skill boundary. The renderer
// already fixes floating panels to top-right. Never guess an ontology field.
export function sessionChoices(config){
 if(!Array.isArray(config))throw Error('请核对制图参数，须为图层数组');
 return config.map(layer=>{
   if(layer?.view!==undefined&&(typeof layer.view?.component!=='string'||!layer.view.component.trim()))
     throw Error('请核对 view.component。显式提供 view 时必须从 atlas.layers 选择与几何和参数匹配的图层组件。动态点位的 live、observed、bearing 等参数属于 ChoraPointLayer。保留已核对的字段与 widgets，不要为此改变图表。');
   if(typeof layer?.type==='string'&&typeof layer.view?.component==='string'&&!Object.hasOwn(layer,'widgets'))
     layer={...layer,widgets:[]};
   if(!Array.isArray(layer?.widgets))throw Error('请核对每个图层的 widgets 数组');
   if(Object.hasOwn(layer,'links')||layer.widgets.some(w=>w&&Object.hasOwn(w,'links')))
     throw Error('请核对会话制图参数，图层和组件均不接收 links。对象档案请使用 ChoraInfoCard 的 config.device 绑定主键，同源单条高亮时自动选择对象。');
   const widgets=layer.widgets.map(item=>{
     if(typeof item==='string'&&(Object.hasOwn(controls,item)||Object.hasOwn(required,item)&&required[item].length===0))
       return {component:item};
     if(!item||typeof item.component!=='string')throw Error('请核对组件名称，每项为含 component 的对象，涉及字段须按组件目录填写 config');
     const w={...item};
     if(w.panel==='ChoraFloatingPanel'&&w.side==='top-right')delete w.side;
     if(['ChoraControlBar','ChoraWidgetPanel'].includes(w.component)&&w.panel===w.component)delete w.panel;
     if(['ChoraHistogram','ChoraRange'].includes(w.component)&&typeof w.field==='string'&&!Object.hasOwn(w,'config')){
       w.config={measure:w.field};delete w.field;
     }
     return w;
   });
   if(['ChoraColumnLayer','ChoraChoroplethLayer'].includes(layer.view?.component)&&layer.measure!==undefined){
     if(Object.hasOwn(layer.view,'measure')&&layer.view.measure!==layer.measure)
       throw Error('请核对图层与 view 的度量，两个字段不一致');
     return {...layer,view:{...layer.view,measure:layer.measure},widgets};
   }
   return {...layer,widgets};
 });
}
