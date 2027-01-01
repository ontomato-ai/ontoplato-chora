import {movementOptions} from './movement-options.mjs';
import {fleetFields,allowsTour} from './map-scene.mjs';
import {trackingTools} from '../src/multi/contract.mjs';
import {inspectSources} from './map-choice.mjs';
import {materialize,resolveSpec} from './personal-map.mjs';
import {profile} from './design.mjs';
import {optionsFor} from './session-options.mjs';
import {observationLink,archiveOptions} from './observation-source.mjs';
import {samplesOf} from '../src/multi/observations.mjs';

// Requested order is not evidence of which source has one row per object.
// Visit possible parents first. Only verified series can defer reading a detail.
async function inspectionOrder(api,entries){
 const classNames=entries.map(([type])=>type);
 if(classNames.length<2)return entries;
 const raw=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames}});
 const schema=raw.data??raw;
 const detail=new Set(classNames.filter(h=>classNames.some(t=>observationLink(schema,t,h))));
 return [...entries].sort(([a],[b])=>Number(detail.has(a))-Number(detail.has(b)));
}
function seriesOptions(rows,options){
 const pairs=[];
 const counts=[];
 for(const samples of options.sequences){
   const series=rows.map(r=>samplesOf(r[samples]));
   const last=series.map(s=>s.at(-1)[0]);
   counts.push({samples,min:series.reduce((n,s)=>Math.min(n,s.length),Infinity),
     max:series.reduce((n,s)=>Math.max(n,s.length),0)});
   for(const period of options.dates){
     if(rows.every((r,i)=>Date.parse(r[period])===last[i]))pairs.push({samples,period});
   }
 }
 return {pairs,counts};
}
async function movingOptions(api,source,rows,options){
 const {pairs,counts}=seriesOptions(rows,options);
 const links=await archiveOptions(api,source,pairs);
 const candidates=movementOptions(source,rows,options,pairs);
 if(candidates.length)options.currentTracks=candidates;
 options.sampleCounts=counts;
 options.histories=links.map(r=>r.history);
 options.historyLinks=links;
 if(links.length)options.trackingTools=trackingTools;
 options.motion='实时点图使用 view.component=ChoraPointLayer。按任务选 view.category 分类、bearing 方向、velocity 速度、stateField 状态、nameField 名称、adaptive 布尔缩放聚合、observed 逐对象时间。fadeMinutes 仅限原话给定的淡化分钟数。ChoraTable config.viewport=true 支持视野清单和多选。'+
   (links.length?'分时回看和多对象对照可从 historyLinks 选 config.history、track 及同一组 period、samples，view.observed 与 period 一致，运动字段限 shared。历史时段按需查询，按报告时间筛当前对象可另选 ChoraDateRangeControl。':'未核实到兼容的历史来源。');
}
export function playbackGuidance(sources){
 if(!sources.some(s=>s.options?.historyLinks?.length))return '';
 return '已发现可查历史的动态来源。先按用户目的决定回放范围，再提交设计。实时点位的 view.component 必填 ChoraPointLayer。'+
   '做完整的实时追踪应用时，应能从现在的位置查过去的行程，包括按时段回看、勾选多项对照。只写 samples 是单对象短预览，点数见 sampleCounts。'+
   '需要按需查询时，从 historyLinks 自选符合业务语义的历史表和 series，把 history、track、period、samples 四项并列写入 ChoraPlayback.config，观察时间用 view.observed=period，时间轴宜独占底部。'+
   '产品型追踪还要考虑常看对象、进出区域、持续提醒、行程中断、停留和变速复盘、跨来源对照。自行评估 trackingTools 中每项是否有用，所选键写入 ChoraPlayback.config.tools 字符串数组，未选的不会出现。overlay 是可按需选择数据的入口，不预设辅助数据存在。'+
   '按清单宽度、筛选数和地图主次选择 side 与 panel。窄屏先保证可定位，再展开分析。'+
   '按当前对象最后报告日期筛选可单独选 ChoraDateRangeControl。只问当前分布不必加回放，明确只看最近采样则省略 history。'+
   'live 仅允许一个图层。所有组件共用这一个 widgets 数组，回放也放在其中。ChoraControlBar 只放输入控件或地图控制项，图表和范围统计不放入该栏。同源点选和明细自动联动，不填 links。';
}
export async function discoverFields(api,args,question,previous=new Set()){
 const entries=await inspectSources(api,args);
 const sources=new Map(),unavailable=[],related=new Set(previous);
 for(const [type,attrs] of await inspectionOrder(api,entries)){
   if(related.has(type)){
     const fields=attrs.map(([field,label,type,key])=>({field,label,type,key}));
     sources.set(type,{type,fields,use:'关联历史候选。仅核对字段，作为 history 按需查询，不重复计入当前对象。'});
     continue;
   }
   let spec;
   try{spec=await resolveSpec(api,{kind:'ontology',type})}
   catch(error){
     if(error.message!=='来源绑定无效')throw error;
     unavailable.push({type,reason:'无法唯一确定空间字段，禁止用于制图'});
     continue;
   }
   const {plan,data}=await materialize(api,spec,type);
   const fields=profile(data.sites,attrs,question);
   const options=optionsFor(plan,data.sites,fields);
   const fleet=spec.x&&fleetFields(plan.sources[0],data.sites);
   if(fleet)options.fleet={...fleet,scenes:options.sequences?.length===1?
     ['fleet','track','voyage','follow',...allowsTour(question)?['tour']:[]]:['fleet']};
   if(options.sequences&&options.batches){
     await movingOptions(api,spec,data.sites,options);
     for(const candidate of options.histories)related.add(candidate);
   }
   sources.set(type,{type,geometry:plan.layers[0].type,count:data.sites.length,fields,options});
 }
 return {sources:entries.map(([t])=>sources.get(t)).filter(Boolean),unavailable};
}
