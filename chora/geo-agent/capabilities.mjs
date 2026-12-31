import {groupReference,resolveGroup} from './group-reference.mjs';
import {timeGrouping} from './temporal-interaction.mjs';
import {namedSources,measureClause,shortMeasure,resolveLoadedMeasure} from './report-request.mjs';
import {checkPath} from '../src/multi/metric-path.mjs';
function validPath(p,s,d){checkPath(p,s,d);return true}
import {instant,shape} from '../src/multi/model.mjs';

const track=/轨迹|实际走过|行走路线/u;
const date=/^(?:日|天|月|年|小时|周|季度|日期|时间|时段)$/u;
const operations=[['AVG',/平均(?:值)?|均值/],['MAX',/最大值?/],['MIN',/最小值?/],['SUM',/合计|求和|总和/]];
const normalize=v=>String(v).normalize('NFKC').replace(/[\s_-]/gu,'').toLowerCase();
const mentioned=(text,terms)=>terms.some(term=>text.includes(term));
const clean=text=>text.normalize('NFKC').split(/[,。!？?;\n]/u).map(c=>c.replace(
 /(?:不用|无需|不需要|不考虑|不含|不看|不要|不展示|不统计|不显示).*/u,'').trim()).filter(Boolean);
function registered(text,b){
 return (b.requirements??[]).filter(r=>mentioned(text,r.terms)&&(r.kind!=='track'||track.test(text)));
}

function numericTerms(clause,b,explicit){
 const terms=[];
 for(const [type,fields] of Object.entries(b.fields??{})){
  for(const {name,label,primaryKey,type:format} of fields){
   if(primaryKey||!/^(?:decimal|number|numeric|float|double|real|long|int(?:eger)?|bigint|smallint)$/i.test(format))continue;
   const source=b.sources.find(s=>s.type===type);
   if(!source||[source.x,source.y,source.time,source.geometry].includes(name))continue;
   // Only an explicit aggregate permits omission of a trailing unit from the field label.
   const stem=explicit?label.replace(/[（(][^()（）]+[）)]$/u,'').trim():'';
   const hit=[label,name,stem,...explicit&&stem.startsWith('模拟')&&explicit[1]?.test?.(clause)&&clause.split(explicit[1]).at(-1).startsWith(stem.slice(2))?[stem.slice(2)]:[]].find(t=>t.length>1&&clause.toLowerCase().includes(t.toLowerCase()));
   if(hit)terms.push({type,name:hit,fields:[name]});
  }
 }
 return terms;
}
// An operator can straddle a field suffix and a conjunction. Keep a real
// trailing operator, including one following a field with the same last glyph.
function operatorText(clause,b){
 if(!clause.includes('求和'))return clause;
 clause=clause.replace(/(比较|对比)([^,。;]{0,30}需)求和(?=[^,。;]{1,20}(?:布局|分布|位置|覆盖范围))/gu,'$1$2求 和');
 const labels=Object.values(b.fields??{}).flat().map(f=>f.label?.replace(/[（(][^()（）]+[）)]$/u,'').trim())
   .filter(label=>label?.endsWith('求')&&label.length>=2);
 return clause.replace(/求和(?=.)/gu,(match,i)=>{
   const prefix=clause.slice(0,i+1);
   if(!labels.some(label=>prefix.endsWith(label.slice(-2))))return match;
   const rest=clause.slice(i+2);
   return /^(?:飞线|图层|地图|点位|明细|表格)/u.test(rest)||numericTerms(rest,b,true).length?'求 和':match;
 });
}
function aggregation(clause,b){
 clause=measureClause(clause);
 const operators=operatorText(clause,b);
 const explicit=operations.find(([,re])=>re.test(operators));
 const kind=explicit?.[0]??'measure';
 if(!explicit&&!/计算|统计|汇总|总计|总额|排行|趋势|比较|对比/.test(clause))return [];
 const terms=numericTerms(clause,b,explicit);
 if(terms.length)return terms.map(t=>({...t,kind}));
 const parts=explicit?clause.split(explicit[1]):[];
 const field=explicit?(parts.at(-1)||parts[0]).replace(/^的/,''):
   clause.match(/(?:计算|统计|汇总|总计)([^，。]{1,24}额)$/u)?.[1];
 if(!field||/^(?:数量|行数|总数|记录数|多少|几条)/.test(field))return [];
 const short=explicit?shortMeasure(field,b):[];
 return short.length?short.map(t=>({...t,kind})):[{name:field,kind,fields:[field]}];
}

function dimension(label,b){
 const parent=b.sources?.filter(s=>[s.name,s.type].includes(label));
 const ref=parent?.length===1?parent[0].type:undefined;
 return {kind:'group',name:label,fields:[label],ref};
}
// Restrict colliding measures only when the user names exactly one
// technical identifier or readable object name. Never infer the owner from the model plan.
function resolveTerms(input,b,terms){
 const ids=new Set(input.join(' ').split(/[^a-zA-Z0-9_]+/));
 const keys=Object.keys(b.fields??{}).filter(t=>ids.has(t));
 const explicit=keys.length?keys:namedSources(input,b);
 if(explicit.length!==1)return terms;
 return terms.filter(t=>!t.type||t.type===explicit[0]||!terms.some(other=>
   other.type===explicit[0]&&other.fields[0]===t.fields[0]));
}
function demands(text,b){
 const result=[];
 const input=clean(text);
 const configured=registered(input.join(' '),b);
 result.push(...configured);
 for(const clause of input){
   if(track.test(clause)&&!configured.some(r=>r.kind==='track')){
     const rawTarget=clause.match(/按([^，。]{1,12}?)(?:区分|回放|播放|查看|绘制)(?:[^，。]{0,8}?)(?:轨迹|路径)/u)?.[1]
       ??clause.match(/(?:回放|显示|查看|播放|绘制|按)([^，。]{1,20}?)(?:区分)?(?:的)?(?:实际)?轨迹/u)?.[1];
     const target=rawTarget&&!/控件|播放|回放|移动|时间/u.test(rawTarget)?rawTarget.trim():'';
     result.push({kind:'track',name:'轨迹',fields:target?[target,target+'编号',target+'ID']:[]});
   }
   if(!registered(clause,b).length){
     const byTime=timeGrouping(clause);
     const grouped=byTime?.dimension??clause.match(/(?:按|根据)([^，。]{1,24}?)(?:分组|分项|归类|分类|汇总|合计|求和)/u)?.[1];
     const measures=resolveTerms(input,b,aggregation(byTime?.metric??clause,b));
     const keys=new Set(input.flatMap(line=>[...line.matchAll(/([a-zA-Z_]\w*)\s*区分/gu)].map(m=>m[1])));
     const [key]=keys;
     const status=clause.match(/(?:按|根据)(.{1,20})状态统计/u)?.[1];
     const explicitGroup=keys.size===1&&status&&input.some(line=>line.includes(key+' 区分')&&line.includes(status))&&measures.length&&
       measures.every(m=>b.fields?.[m.type]?.some(f=>f.name===key));
     const group=explicitGroup?dimension(key,b):grouped&&!date.test(grouped)?groupReference(grouped,clause)??dimension(grouped,b):null;
     if(!measures.length&&group)result.push(group);
     for(const measure of measures)result.push({...measure,group,trend:/趋势|走势/.test(clause)});
   }
   if(/趋势|时序|走势/.test(clause))result.push({kind:'trend',name:'时间趋势'});
   if(/按(?:日期|时间|时段).{0,6}(?:筛选|过滤)/.test(clause))result.push({kind:'date',name:'时间筛选'});
 }
 return [...new Map(result.map(r=>[JSON.stringify(r),r])).values()];
}
export const needsCustomSelection=(text,b)=>demands(text,b).some(r=>!['date','trend'].includes(r.kind));
export const requestedFacts=(text,b={})=>demands(text,b).map(r=>r.name);

function supports(rule,node,s,rows,plan){
 const cfg=node.config;
 const match=key=>key&&Object.hasOwn(s.display.labels,key)&&(!rule.fields?.length||
   rule.fields.some(t=>[key,s.display.labels[key]].some(value=>normalize(value)===normalize(t))));
 const time=key=>match(key)&&(!s.time||s.time===key)&&rows.some(r=>Number.isFinite(instant(r[key])));
 if(rule.kind==='trend')return node.component==='ChoraTimeSeries'&&time(cfg.dimension);
 if(rule.kind==='date')return ['ChoraDateControl','ChoraDateRangeControl'].includes(node.component)&&time(cfg.dimension);
 if(rule.kind==='track'){
   if(node.component!=='ChoraPlayback'||!match(cfg.track)||cfg.track===s.key||
      !Object.hasOwn(s.display.labels,cfg.period)||s.time&&cfg.period!==s.time||
      !plan.layers.some(l=>l.id===cfg.targetLayer&&l.source===s.id&&l.type==='Point'&&l.visible!==false))return false;
   const instants=new Map();
   for(const row of rows){
     const key=row[cfg.track],t=instant(row[cfg.period]);
     if(key==null||key===''||!Number.isFinite(t)||shape(row,s)?.type!=='Point')continue;
     if(instants.has(key)&&instants.get(key)!==t)return true;
     instants.set(key,t);
   }
   return false;
 }
 if(rule.kind==='group'){
   const linked=rule.ref&&plan.relations?.some(r=>r.kind==='key'&&r.to===s.id&&r.right===cfg.dimension&&
     plan.sources.some(t=>t.id===r.from&&t.type===rule.ref));
   return ['ChoraCategory','ChoraBar','ChoraPie','ChoraComparativeCategory','ChoraComparativePie'].includes(node.component)&&
   (match(cfg.dimension)||linked)&&rows.some(r=>Number.isFinite(r[cfg.dimension])||typeof r[cfg.dimension]==='string'&&r[cfg.dimension].trim());
 }
 if(rule.group&&!supports(rule.group,node,s,rows,plan))return false;
 if(rule.trend&&node.component!=='ChoraTimeSeries')return false;
 return match(cfg.measure)&&(rule.kind==='measure'?['SUM','MIN','AVG','MAX'].includes(cfg.operation):cfg.operation===rule.kind)&&rows.some(r=>Number.isFinite(r[cfg.measure]))&&
   rows.every(r=>r[cfg.measure]==null||Number.isFinite(r[cfg.measure]));
}

function supportsRollup(rule,plan,loaded){
 if(rule.group||rule.trend||!rule.type||!rule.fields?.length)return false;
 return (plan.layers??[]).some(layer=>{
   if(layer.visible===false||layer.type!=='Point'||!layer.metricFocus?.criteria)return false;
   const owner=plan.sources.find(s=>s.id===layer.source);
   return owner?.display?.derived?.some(d=>['rollup','path'].includes(d.kind)&&d.op===rule.kind&&
     rule.fields.includes(d.value)&&plan.sources.some(s=>s.id===d.source&&s.type===rule.type)&&
     (d.kind==='path'?validPath(plan,owner,d):plan.relations.some(r=>r.kind==='key'&&r.from===owner.id&&r.left===owner.key&&r.left===d.field&&r.to===d.source&&r.right===d.key))&&
     layer.metricFocus.criteria.some(c=>c.field===d.as)&&loaded.data[owner.id].some(row=>Number.isFinite(row[d.as])));
 });
}

export function checkCoverage(text,plan,loaded,b={}){
 const needed=demands(text,b).map(rule=>resolveLoadedMeasure(resolveGroup(rule,text,loaded),loaded));
 for(const rule of needed){
   if(rule.type&&needed.some(r=>r.name===rule.name&&r.type&&r.type!==rule.type)){
     throw Error('多个来源命中同一度量 '+rule.name+'，请明确对象与字段');
   }
   const supported=supportsRollup(rule,plan,loaded)||plan.nodes.some(n=>{
     const s=loaded.sources.find(x=>x.id===n.source);
     if(!s?.display?.labels||!n.config||rule.type&&s.type!==rule.type)return false;
     return supports(rule,n,s,loaded.data[s.id],plan);
   });
   if(!supported)throw Error('缺少可核验的'+rule.name+'数据或对应展示。请说明缺口，未经确认不要用其他统计替代。');
 }
}
