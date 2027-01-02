import {DemoBackups} from './demo-dialog.mjs';
import {regionStore} from './regions/store.mjs';
import {observeBoard} from './preview-runtime.mjs';
import {trackingRequest,loadObservations} from '../../geo-agent/observation-source.mjs';
import {liveStatus} from '../../src/multi/live-status.mjs';
import {sessionTiles} from './session-tiles.mjs';
import {studio} from './studio.mjs';
import {Inspector} from '../../portable/inspector.mjs';
import {Editor} from '../../src/multi/editor.mjs';
import {draftContext,openSessionMap} from './session-draft.mjs';
import {SessionActions} from './session-save.mjs';
import {identity} from '../../portable/protocol.mjs';
import {namedEndpoint} from '../../geo-agent/compose-facts.mjs';
import {gridResolution} from '../../src/grid-resolution.mjs';
import {visualPlan,linkedPlan,rankedRows} from "./explore-thumbnail.mjs";
import {h,ref,watch,onMounted,defineComponent,nextTick,onBeforeUnmount,shallowRef} from 'vue';
import {design,verifyDesign} from '../../geo-agent/design.mjs';
import {Composer} from '../../src/multi/page.mjs';
import {previewOrder} from '../../src/multi/layer-order.mjs';

import {replayContinuation,groupingOnly} from './preview-continuation.mjs';
async function validatedDesign(api,config,question,facts,signal,version,options,owner){
 const item=await options?.early?.(owner,options.ref,config,question,signal)??await design(api,config,question,signal);
 if(version===2&&!facts?.live&&!item.facts.live&&(facts?.hash!==item.facts.hash||config[0]?.view?.component==="ChoraPointLayer"&&groupingOnly(question))&&options?.parent){
   const prior=await options.parent();
   const derived=replayContinuation(prior,config,question);
   if(derived){
     const original=await design(api,prior.config,prior.question,signal);
     verifyDesign(prior.facts,original.facts,3);
     const current=await design(api,derived,prior.question+'\n'+question,signal);
     if(!current.facts.live||Date.parse(current.facts.live.stamp)<Date.parse(original.facts.live.stamp))throw Error('快照时间倒退');
     return {...current,continued:true};
   }
 }
 verifyDesign(facts,item.facts,version);
 return item;
}
export async function replayDesign(api,config,question,facts,signal,version=2,options){
 const owner=options?.actor??await identity(api);
 const [item,context]=await Promise.all([validatedDesign(api,config,question,facts,signal,version,options,owner),
   options?.files&&draftContext(api,options.files,options.ref,owner,options.readVersion)]);
 const tileStore=await sessionTiles(item.plan,item.data,item.config,signal);
 return {...item,owner,question,tileStore,...context&&{context}};
}
import {categoryScale} from '../../src/analysis/symbols.mjs';
import {widgetKinds} from '../../src/multi/model.mjs';

const action=(label,click,attrs={})=>h('button',{type:'button',onClick:click,...attrs},label);
function reveal(root,selector){
 const target=root.querySelector(selector);
 if(!target)return;
 target.scrollIntoView({block:'nearest',inline:'nearest'});
}
function groupKeys(s){
 return s.p.layers.flatMap(layer=>{
   const rows=s.data.value[layer.source];
   if(!layer.category||!rows?.length)return [];
   const values=rows.map(r=>r[layer.category]);
   const colors=categoryScale(values,layer.palette);
   const groups=[...new Set(values)];
   if(groups.length>6)return [];
   return groups.map(v=>h('span',{class:'xp-key'},[h('i',{style:{background:colors(v)}}),String(v??'未分类')]));
 });
}
function toolsFor(root,s,tools,restore,item,show,services,basic){
 const editing=s.edit.value;
 const jump=selector=>nextTick(()=>reveal(root.value,selector));
 const entries=s.p.nodes.map(n=>[n.id,widgetKinds[n.component]+' · '+n.name]);
 return [
   ...liveStatus(h,s.p,s.data.value),
   ...(editing?[]:groupKeys(s)),
   !editing&&s.p.layers.some(l=>l.measure&&s.p.sources.find(a=>a.id===l.source)?.display?.labels?.[l.measure])?
     action('指标排行',()=>{show.value=!show.value},{'aria-expanded':show.value}):null,
   !editing&&entries.length?h('select',{'aria-label':'定位分析组件',value:'',onChange:e=>{
     const id=e.target.value;
     e.target.value='';
     jump('[data-widget="'+CSS.escape(id)+'"]');
   }},[h('option',{value:''},'定位图表与明细'),...entries.map(([id,name])=>h('option',{value:id},name))]):null,
   !editing&&entries.length?action('定位地图',()=>jump('.mx-stage'),{class:'xp-locate'}):null,
   ...tools.view,
   action(editing?'完成编辑':'编辑地图',()=>{
     tools.toggleManual();
     jump('.mx-stage');
   },{'aria-pressed':editing,class:'xp-edit'}),
   editing?action(basic.value?'返回对象编辑':'基础设置',()=>{
     basic.value=!basic.value;s.tab.value='图层';
     jump(basic.value?'.mx-editor':'.ce-object-panel');
   }):null,
   !editing&&item.ref&&services.files?h(DemoBackups,{session:item.ref.split('.')[0],actor:item.owner,files:services.files,
     api:(path,options)=>services.transport(AbortSignal.timeout(30000))(path,options)}):null,
   h(SessionActions,{state:s,item,services,enter:()=>{
     basic.value=false;
     if(!s.edit.value)tools.toggleManual();
   }}),
   action('收起地图',services.requestClose,{class:'xp-collapse'}),
   editing?action('还原原图',restore):null,
   show.value&&!editing?h('div',{class:'xp-ranks'},rankView(root,s,item,show)):null
 ];
}
const SessionMap=defineComponent({props:['item','styleText','services'],setup(props){
 const root=ref(),revision=ref(0),show=ref(false);
 let item={...props.item};
 let deliver;
 const cameras=item.cameras;
 const pending=item.pending?new Promise(resolve=>{deliver=resolve}):null;
 if(pending){
   watch(()=>props.item,next=>{
     if(!item.pending||next.pending)return;
     item={...next};
     deliver();
   },{flush:'sync'});
   onBeforeUnmount(()=>deliver());
 }
 async function rows(source){
   if(item.pending)await pending;
   if(monitor.signal.aborted)throw new DOMException('已收起','AbortError');
   return item.data[source.id];
 }
 const basic=ref(false);
 let ui=studio();
 const services={...props.services,replace(next,saved){
   item={...item,...next,local:{plan:next.plan,saved}};
   ui=studio();basic.value=false;show.value=false;revision.value++;
 }};
 const reset=()=>{if(item.expanded)return services.reload();item.local=null;ui=studio();basic.value=false;revision.value++;show.value=false};
 let observing=false;
 const monitor=new AbortController();
 const block=active=>{
   for(const el of root.value?.querySelectorAll('.mx > :not(.mx-head)')??[])el.inert=!!active;
 };
 if(pending){
   onMounted(()=>block(props.item.pending));
   watch(()=>props.item.pending,block,{flush:'post'});
 }

 onBeforeUnmount(()=>monitor.abort());
 function actions(state,tools){
   if(props.item.pending)return [
     h('span',{class:'xp-opening-status',role:'status'},'正在核验权限并加载数据…'),
     action('收起地图',services.requestClose,{class:'xp-collapse'})
   ];
   if(services.capture&&!observing&&!services.hasImage?.()){
     observing=true;
     observeBoard(root,state,monitor.signal,image=>services.capture(state.edit.value||state.filters.size||state.sessions.size?null:image,interactiveGlobe()&&!!root.value?.querySelector('.ge-mode[data-globe="true"]')));
   }
   return toolsFor(root,state,tools,reset,item,show,services,basic);
 }
 const initial=()=>item.local?.plan??item.restored??item.plan;
 const interactiveGlobe=()=>services.interactive&&(initial().maps.some(m=>m.globe)||initial().layers.some(l=>l.voyage)||
   initial().nodes.some(n=>n.component==='ChoraPlayback'&&n.config?.track&&n.config.targetLayer));

 return ()=>h('div',{ref:root,class:['ce-root ce-map-view xp-design',props.item.pending&&'xp-opening'],'aria-busy':!!props.item.pending},[
   h('style',props.styleText),
   h(Composer,{key:revision.value,plan:initial(),reader:rows,
     adapters:{regions:()=>regionStore(services.files,services.transport,async()=>{if(item.pending)await pending;return item.owner}),openingCameras:revision.value?undefined:cameras,boardPreview:!!services.capture,interactiveGlobe:interactiveGlobe(),trackRequest:(params,signal)=>trackingRequest(services.transport(signal),params,signal),
       loadHistory:(options,signal,report)=>loadObservations(services.transport(signal),options,signal,report),get studio(){return basic.value?null:ui},fixedBindings:item.plan.sources.map(s=>s.id),foldEditors:true,gridResolution,lockSources:true,externalRefresh:true,
       allowAnalysis:()=>false,tileStore:item.tileStore}},
     {
       inspector:({state})=>basic.value?h(Editor):h(Inspector,{state}),
       authorTools:({state,tools})=>actions(state,tools)
     })
 ]);
}});
export function prepareDesign({context,...item},services,signal){
 return openSessionMap({...item,plan:linkedPlan(visualPlan(previewOrder(item.plan),item.data,item.config),item.data)},services,signal,context);
}
const BoundMap=defineComponent({props:['item','styleText','services'],setup(props){
 const current=shallowRef(),issue=ref(''),stop=new AbortController();
 const {item,services}=props;
 onBeforeUnmount(()=>stop.abort());
 openSessionMap({...item,plan:linkedPlan(visualPlan(previewOrder(item.plan),item.data,item.config),item.data)},services,stop.signal).then(result=>{current.value=result},()=>{
   issue.value='无法核对关联草稿，请检查权限和网络后重试。';
 });
 return ()=>current.value?h(SessionMap,{item:current.value,styleText:props.styleText,services}):
   h('p',{role:'status'},issue.value||'正在核对关联草稿…');
}});
export function renderSavedDesign(item,style,services){
 return h(SessionMap,{item,styleText:style,services});
}
export function renderDesign(item,style,services){
 return h(BoundMap,{item,styleText:style,services});
}

function rankView(root,s,item,show){
 const result=[];
 for(const layer of s.p.layers){
   if(layer.visible===false||!['Column','Point','Polygon','Choropleth'].includes(layer.type))continue;
   const source=s.p.sources.find(x=>x.id===layer.source);
   const {key,display}=source;
   const field=layer.measure;
   if(!key||!display?.labels?.[field])continue;
   const rows=s.views.value[layer.id]?.rows??[];
   const rank=rankedRows(rows,key,field);
   if(!rank)continue;
   const names=Object.keys(display.labels).filter(k=>display.labels[k].endsWith('名称'));
   const i=s.p.sources.indexOf(source);
   const target=item.config[i]?.join?.type;
   result.push(h('section',{class:'xp-rank'},[
     h('strong',source.name+' · '+display.labels[field]),
     h('small','当前有效 '+rank.ordered.length+' 条，极差 '+format(rank.spread)+'，缺失 '+rank.missing+' 条'),
     h('div',rank.ordered.slice(0,8).map(row=>{
       const name=names.map(k=>row[k]).find(Boolean)??row[key];
       const end=target&&namedEndpoint(item.plan,item.data,target,row);
       return action([h('span',String(name)+(end?' → '+end:'')),h('b',format(row[field]))],()=>{
         s.select(layer,{ids:[row[key]]});
         s.runtime.get(layer.map)?.locate(layer,[row]);
         show.value=false;nextTick(()=>reveal(root.value,'.mx-stage'));
       });
     }))
   ]));
 }
 return result;
}
const format=value=>value.toLocaleString('zh-CN',{maximumFractionDigits:2});
