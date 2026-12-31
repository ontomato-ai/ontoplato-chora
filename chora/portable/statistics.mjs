import {keySelector,scoped} from '../src/multi/model.mjs';
import {groups} from '../src/multi/series.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {boardCards,pairsFor,reading} from './dashboard.mjs';
import {coverageProfile,coverageStats,checkStats} from './coverage.mjs';
import {digest} from './protocol.mjs';

const types={ChoraCategory:'bar',ChoraBar:'bar',ChoraPie:'pie',ChoraTimeSeries:'line'};
const unsupported='无法同时核对这些指标的统计范围。请在地图中保留同一分组的图表，或使用高级设置。';
function requireValue(ok,message=unsupported){if(!ok)throw Error(message)}
const sourceOf=(p,id)=>p.sources.find(s=>s.id===id);
const title=n=>n.name||n.config.measure||n.id;
const measures=p=>p.nodes.filter(n=>n.component==='ChoraFormula'||Object.hasOwn(types,n.component));
const tag='请为当前地图准备仪表盘统计附件。只调用一次 geo dashboard，不传参数。仅回复准备结果，不保存、不发布、不修改业务数据。\nChoraStats-v1 ';
const fingerprint=(id,value)=>digest(JSON.stringify([id,value]));

// Pass only an owned resource key, revision and opaque selection digests to
// the agent. Map text, business values and client rows never enter its prompt.
export async function requestStats(id,draft,filters=new Map()){
 const key=id.replace(/^chora-edit-/,'');
 const choices=draft.plan.nodes.filter(keySelector);
 const keys=await Promise.all(choices.map(n=>fingerprint(n.id,filters.get(n.id)?.values?.[0]??n.config.initialValue)));
 const text=tag+[key,draft.revision,...keys].join(' ');
 parseStats(text);
 return text;
}
export function parseStats(text){
 const match=typeof text==='string'&&text.startsWith(tag)&&/^([a-f0-9]{32}) ([1-9]\d*)((?: [a-f0-9]{64}){0,2})$/.exec(text.slice(tag.length));
 requireValue(match&&Number.isSafeInteger(+match[2])&&match[0]===text.slice(tag.length),'无法核对编辑器请求，请从地图重新发布。');
 return {key:match[1],revision:+match[2],keys:match[3].split(' ').filter(Boolean)};
}
async function resolveChoices(p,data,keys){
 const choices=p.nodes.filter(keySelector);
 requireValue(keys.length===choices.length);
 const filters=[];
 for(const [index,n] of choices.entries()){
   const field=n.config.dimension;
   const rows=data[n.source],matches=[];
   for(const row of rows)if(await fingerprint(n.id,row[field])===keys[index])matches.push(row);
   requireValue(matches.length===1,'已选对象不可读或主键不唯一，请刷新地图后重试。');
   filters.push({owner:n.id,source:n.source,field,values:[matches[0][field]]});
 }
 return filters;
}
function describing(n,i){
 const {operation,measure}=n.config;
 const op=operation||(measure?'SUM':'COUNT');
 requireValue(['SUM','COUNT','AVG','MIN','MAX','DISTINCT'].includes(op)&&!n.config.related);
 return {id:'value'+i,title:title(n),type:types[n.component]||'bar',source:n.source,operation:op,
   ...op!=='COUNT'?{measure}:{},...n.where?{where:n.where,equals:n.equals}:{}};
}
function comparison(p,data,filters,views){
 const cards=boardCards(p),pairs=pairsFor(p,cards);
 requireValue(pairs.length>0&&pairs.length*2===measures(p).length);
 const metrics=pairs.map(([node],i)=>describing(node,i));
 const parent=sourceOf(p,filters[0].source);
 for(const metric of metrics){
   if(metric.source===parent.id)metric.match=parent.key;
   else{
     const edges=p.relations.filter(e=>e.kind==='key'&&e.from===parent.id&&e.to===metric.source&&e.left===parent.key);
     requireValue(edges.length===1);
     metric.match=edges[0].right;
   }
 }
 const sides=p.maps.map((m,i)=>{
   const rule=p.filterBindings.find(b=>b.targets?.includes(pairs[0][i].id)&&filters.some(f=>f.owner===b.from));
   const filter=filters.find(f=>f.owner===rule?.from);
   requireValue(filter);
   const selector=p.nodes.find(n=>n.id===filter.owner),value=filter.values[0];
   const labelField=selector.config.labelField;
   const row=data[parent.id].find(r=>r[parent.key]===value);
   const label=labelField&&row[labelField]||value;
   const side=i?'右图':'左图';
   return {value,side,labelField,label:side+' · '+String(label)};
 });
 const rows=sides.map(({label},i)=>({label,...Object.fromEntries(pairs.map((pair,j)=>[metrics[j].id,reading(pair[i],views).value]))}));
 return {kind:'pair',dimension:'对比对象',metrics,rows,parent:parent.id,sides};
}
function single(p,views){
 const cards=boardCards(p),charts=measures(p).filter(n=>n.component!=='ChoraFormula');
 requireValue(cards.length||charts.length,'地图还没有可发布的统计。请先添加指标、分类图或时间趋势。');
 requireValue(cards.length+charts.length===measures(p).length);
 const metrics=(charts.length?charts:cards).map(describing);
 if(!charts.length)return {kind:'total',dimension:'范围',metrics,rows:[{label:'汇总',
   ...Object.fromEntries(cards.map((n,i)=>[metrics[i].id,reading(n,views).value]))}]};
 const [first]=charts,{dimension,stepSize='hour'}=first.config;
 const time=first.component==='ChoraTimeSeries';
 requireValue(charts.every(n=>n.source===first.source&&n.where===first.where&&n.equals===first.equals&&
   n.config.dimension===dimension&&(n.component==='ChoraTimeSeries')===time&&(!time||(n.config.stepSize??'hour')===stepSize)));
 const series=charts.map(n=>groups(views[n.id].rows,n.config,time));
 const lookups=series.map(items=>new Map(items.map(t=>[t.name,t.value])));
 const rows=series[0].map(({name})=>({
   label:time?new Date(name+8*3600000).toISOString().slice(0,16).replace('T',' '):name,
   ...Object.fromEntries(metrics.map((m,i)=>[m.id,lookups[i].get(name)]))
 }));
 requireValue(series.every(items=>items.length===rows.length));
 return {kind:'groups',dimension:sourceOf(p,first.source).display.labels[dimension],field:dimension,
   ...(time?{stepSize}:{}),metrics,rows,excluded:cards.map(title)};
}

export async function statistics(p,data,keys){
 const profile=coverageProfile(p);
 if(profile){
   requireValue(!keys.length);
   return {kind:'coverage',profile,expected:coverageStats(profile,data),metrics:[{title:'覆盖网格数'},{title:'日需求量（单/日）'}]};
 }
 requireValue(!p.maps.some(m=>m.focus)&&!p.nodes.some(n=>n.config?.related)&&
   !measures(p).some(n=>p.links.some(l=>l.to.startsWith(n.id+'.'))));
 const filters=await resolveChoices(p,data,keys);
 const views=scoped(p,data,filters);
 const stats=filters.length?comparison(p,data,filters,views):single(p,views);
 requireValue(stats.rows.length&&stats.rows.every(row=>row.label&&stats.metrics.every(m=>Number.isFinite(row[m.id]))),
   '统计结果为空或存在缺失值，请核对数据和所选范围。');
 requireValue(new Set(stats.metrics.map(m=>m.title)).size===stats.metrics.length,'存在重名指标，请先区分名称。');
 return stats;
}
export function verifyRows(rows,stats){
 if(stats.kind==='coverage')return checkStats(rows,stats.expected);
 const message='平台统计与地图重算结果不一致，请刷新本体数据后重新核对。';
 requireValue(Array.isArray(rows)&&rows.length===stats.rows.length,message);
 const expected=new Map(stats.rows.map(row=>[row.label,row]));
 for(const row of rows){
   requireValue(row&&expected.has(row.label)&&sameConfig(row,expected.get(row.label)),message);
   expected.delete(row.label);
 }
}
