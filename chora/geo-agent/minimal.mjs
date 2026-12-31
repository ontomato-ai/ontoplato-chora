import {applicationOptions} from './application.mjs';

const contains=(text,terms)=>terms?.some(t=>text.includes(t));
export const matchesCondition=(text,rule)=>contains(text,[rule.title,...rule.terms??[]]);
function positiveText(question,focus){
 let text=question.normalize('NFKC');
 for(const term of focus.audiences??[])text=text.replaceAll(term,'');
 // Only remove a negated intermediate step. "No matching records" still needs its source.
 for(const term of Object.values(focus.terms).flat()){
   if(!text.includes(term))continue;
   const parts=text.split(term);
   text=parts.reduce((prev,next)=>{
     const skip=/(?:未|没(?:有)?|不)(?:经过|通过|走过?|经)?$/u.test(prev)&&
       /^(?:流程|记录|[一-龥]{0,3})?(?:也(?:算|要|得|别|应)|的也|的[^，。]{1,8}也)/u.test(next);
     return prev+(skip?'':term)+next;
   });
 }
 return text
  .split(/[,。；;！？\n]/u)
  .flatMap(c=>c.split(/(?:但要|只看|改看|改成|只要|而是)/u))
  .map(c=>c.replace(/(?:不需要|不用|不要|无需|不看|不显示|不含|不包括|去掉|排除|不展示|不加|别加|不涉及|不考虑|不查).*/u,''))
  .join(' ');
}

// Traverse registered relations only. A bridge connects the requested tables
// but does not itself become a business panel.
function pathTo(anchor,target,edges){
 const paths=new Map([[anchor,[anchor]]]),ambiguous=new Set();
 for(const [type,path] of paths){
  if(type===target){
   if(ambiguous.has(type))throw Error('存在多条等长关联路径，请明确中间来源');
   return path;
  }
  for(const {parent,child} of edges){
   const next=parent.type===type?child.type:child.type===type?parent.type:null;
   if(!next)continue;
   if(paths.get(next)?.length===path.length+1)ambiguous.add(next);
   if(!paths.has(next)){
    paths.set(next,[...path,next]);
    if(ambiguous.has(type))ambiguous.add(next);
   }
  }
 }
 throw Error('缺少到地图的已登记关系，无法生成所需明细');
}

export function sourceAdvice(question,b){
 const {focus}=b;
 if(!focus||!question.trim())return null;
 const text=positiveText(question,focus);
 const requested=Object.keys(focus.terms).filter(type=>contains(text,focus.terms[type]));
 if(!requested.length)return null;
 const {anchor}=focus;
 if(requested.some(t=>t!==anchor&&focus.terms[t].some(term=>text.includes(term)&&
   requested.some(other=>other!==t&&focus.terms[other].includes(term)))))throw Error('多个来源命中相同名称，请明确对象类型');
 const chosen=new Set([anchor,...requested]);
 const edges=b.relations.filter(r=>!r.via||!chosen.has(r.via));
 const required=new Set([anchor]);
 for(const type of chosen)for(const step of pathTo(anchor,type,edges))required.add(step);
 const sources=[anchor,...b.sources.map(s=>s.type).filter(t=>t!==anchor&&required.has(t))];
 if(sources.length!==required.size)throw Error('关联来源不完整，请核对登记');
 return {sources,bridges:sources.filter(t=>!chosen.has(t))};
}

const frequency=/几次|几单|几笔|几件|几条|多少次|多少单|多少笔|多少件|多少条/u;
const linkedOnly=/关联|对应的?|派生|衍生|产生的|触发的|生成的|带出的|引起的/u;
function includesUnlinked(text){
 return /(?:未|无|没有|没)(?:被|建立)?关联.{0,12}(?:也(?:要|得|应)?(?:算|计|纳入|统计|列|查|看)|别漏|不能漏)|(?:包含|包括|计入|纳入|算上)(?:那些|所有|全部)?(?:未|无|没有|没)(?:被|建立)?关联/u.test(text);
}
export function independentTotals(question,focus,rule){
 const text=positiveText(question,focus);
 if(!contains(text,focus.terms[rule.type])||!contains(text,focus.terms[rule.via]))return false;
 if(includesUnlinked(text))return true;
 if(linkedOnly.test(text))return false;
 return /工作量/.test(text)||/(?:分开|分别|各自|各有|各算|各多少|单独|对比|比较)/.test(text)&&
   (/数量|总数|总量|次数|多少|统计|计数/.test(text)||frequency.test(text));
}

function layoutFor(text,advice,b){
 const {anchor,dates}=b.focus;
 const details=advice.sources.filter(t=>t!==anchor&&!advice.bridges.includes(t));
 const specific=details.filter(type=>contains(text,dates?.[type]));
 const daily=/按天|每天|每日|逐日|日趋势/.test(text);
 const trend=daily||/趋势|时序|走势|随时间|按小时|按周|按月/.test(text);
 const dated=trend||/日期|按日|时间|时段|期间|回查|哪天|选日/.test(text);
 const ownTime=b.sources.find(s=>s.type===anchor)?.time;
 const timeSources=specific.length?specific:dated?(!details.length&&ownTime?[anchor]:details):[];
 return {bridges:advice.bridges,dates:timeSources,trends:trend?timeSources:[],
  rank:details.length>1&&frequency.test(text)||/排行|排名|工作量|比较|对比|最多|最少|各自多少|每台.*多少/.test(text),
  status:!details.length||/状态/.test(text)||b.predicates.some(r=>matchesCondition(text,r)),daily};
}

function adjustFilters(app,sources,layout,b,text){
 const filters=[];
 const seen=new Set();
 function add(item){
  const key=JSON.stringify([item.source,item.kind,item.field]);
  if(!seen.has(key))filters.push(item);
  seen.add(key);
 }
 const byId=id=>sources.find(s=>s.id===id);
 for(const s of sources){
  if(!layout.dates.includes(s.type))continue;
  const match=app.filters?.find(f=>f.source===s.id&&['dates','date'].includes(f.kind));
  if(match)add(match);
  else if(s.time||b.sources.find(a=>a.type===s.type)?.time||
    b.independent?.some(r=>r.type===s.type&&(app.allRecords?.includes(s.id)||!sources.some(v=>v.type===r.via))))
    add({source:s.id,kind:'dates'});
 }
 for(const item of app.filters??[]){
  if(!item||typeof item!=='object'||!byId(item.source))throw Error('筛选来源不在本次应用中');
  if(!['dates','date'].includes(item.kind))add(item);
 }
 for(const s of sources){
  const categories=b.sources.find(a=>a.type===s.type)?.categories??{};
  for(const [field,term] of Object.entries(categories)){
   if(text.includes(term)&&/筛选|过滤|选择|挑选|挑着|按.{1,32}(?:查|找|翻|筛|选|看)/.test(text))add({source:s.id,kind:'category',field});
  }
 }
 return filters;
}

function optionsFor(text,request,sources,layout,b){
 const app={...request.app};
 const active=new Set(sources.map(s=>s.id));
 const proposed=new Set(request.sources.map(s=>typeof s==='string'?s:s.id??s.type));
 const omitted=id=>proposed.has(id)&&!active.has(id);
 app.allRecords=(app.allRecords??[]).filter(id=>!omitted(id));
 for(const rule of b.independent??[]){
  const source=sources.find(s=>s.type===rule.type);
  if(!source||!sources.some(s=>s.type===rule.via))continue;
  const names=b.focus.terms[rule.type]??[];
  const complete=/(?:算全|也要算|别漏|不漏|全部算|都要算|都算|都要统计)/.test(text)||
      names.some(term=>['全部','所有','全量'].some(word=>text.includes(word+term)||text.includes(term+word)));
  if((independentTotals(text,b.focus,rule)||complete&&!linkedOnly.test(text))&&!app.allRecords.includes(source.id))
    app.allRecords.push(source.id);
 }
 app.filters=(app.filters??[]).filter(f=>!omitted(f?.source));
 app.filters=adjustFilters(app,sources,layout,b,text);
 if(layout.daily)app.stepSize='day';
 const predicates=b.predicates.filter(r=>r.type===b.focus.anchor&&matchesCondition(text,r));
 if(predicates.length===1&&/标红|红色|红点|用红|突出|醒目|高亮|重点标/.test(text)&&!request.layers)
  app.highlight=[...new Set([...(app.highlight??[]),predicates[0].title])];
 return app;
}

export function minimalRequest(question,request,b){
 const unchanged={input:request};
 if(['nodes','controls','maps','panels','links','filterBindings'].some(key=>key in request))return unchanged;
 const advice=sourceAdvice(question,b);
 if(!advice)return unchanged;
 applicationOptions(request);
 const specs=new Map();
 for(const spec of request.sources){
  const item=typeof spec==='string'?{type:spec}:spec;
  if(item.kind&&item.kind!=='ontology'||!b.focus.terms[item.type]||specs.has(item.type))return unchanged;
  specs.set(item.type,spec);
 }
 const text=positiveText(question,b.focus);
 const layout=layoutFor(text,advice,b);
 const chosen=advice.sources.map(t=>specs.get(t)??t);
 const sources=chosen.map(s=>typeof s==='string'?{id:s,type:s}:{...s,id:s.id??s.type});
 if(request.layers?.some(l=>!sources.some(s=>s.id===l.source)))return unchanged;
 const app=optionsFor(text,request,sources,layout,b);
 return {input:{...request,sources:chosen,app},layout,advice};
}
