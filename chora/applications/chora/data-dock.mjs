import {trackingEditor} from './tracking-editor.mjs';
import {h,ref,computed,defineComponent,onBeforeUnmount,watch} from 'vue';
import {preparedOptions,bindRequests} from './design-relations.mjs';
import {advise,designIntent} from './field-design.mjs';
import {bind,clear,recommend,styles} from './drag-preview.mjs';
export {dockEvents} from './drag-preview.mjs';
import {fieldLabel,sourceLabel} from '../../src/business-labels.mjs';
import {distribution} from './field-binding.mjs';
import {formatSample} from './choice-data.mjs';
import {picker} from './data-choice.mjs';

const btn=(name,onClick,attrs={})=>h('button',{type:'button',onClick,...attrs},name);
function bucket(d,value){
 if(!Number.isFinite(value))return -1;
 return d.min===d.max?0:Math.min(d.bins.length-1,Math.floor((value-d.min)/((d.max-d.min)/d.bins.length)));
}
function linkedStats(d,rows,key){
 if(!rows||!d.bins||rows.length===d.count+d.missing)return null;
 const bins=d.bins.map(()=>0);
 for(const row of rows){const i=bucket(d,row[key]);if(i>=0)bins[i]++}
 return {bins};
}
export function profile(stats,inspect,select,chosen,linked){
 if(!stats.count)return h('small','无有效值');
 const {bins,top}=stats;
 return h('section',{class:'df-profile'},[
   h('small','当前已加载 · 有效 '+stats.count+' · 缺失 '+stats.missing+' · 不同值 '+stats.distinct),
   bins?[h('div',{class:'df-hist','aria-label':'数值分布'},bins.map((n,i)=>{
     const edge=j=>formatSample(stats.min+(stats.max-stats.min)*j/bins.length);
     const label=(bins.length===1?edge(i):edge(i)+' ≤ 值 '+(i===bins.length-1?'≤':'<')+' '+edge(i+1))+' · '+n+' 条';
     const show=()=>inspect(label);
     return btn([h('i',{style:{height:n?Math.max(3,100*n/Math.max(...bins))+'%':'0'}}),linked?.bins?.[i]?h('em',{style:{height:Math.max(3,100*linked.bins[i]/Math.max(...bins))+'%'}}):null],()=>{show();select(i)},
       {'aria-pressed':chosen===i,title:label,'aria-label':label,onFocus:show,onPointerenter:show});
   })),h('div',{class:'df-range'},[['最小',stats.min],['平均',stats.mean],['最大',stats.max]].map(([k,v])=>h('span',[k,h('b',{title:String(v)},formatSample(v))])))]:
   top.map(([v,n])=>btn([h('span',{title:String(v)},String(v)),h('progress',{max:stats.count,value:n}),String(n)],()=>select(v),{class:"df-top","aria-pressed":chosen===v}))
 ]);
}
export const DataDock=defineComponent({
 props:['state'],
 setup({state:s}){
   const tracking=trackingEditor(s);
   const ui=s.adapters.studio,query=ref(''),selected=ref('');
   const sources=computed(()=>s.p.sources.filter(v=>v.kind!=='tile'&&v.display?.labels));
   const targetSource=computed(()=>ui.mode==='组件'?s.p.nodes.find(n=>n.id===ui.selected)?.source:null);
   const src=computed(()=>sources.value.find(v=>v.id===ui.dockSource)??sources.value.find(v=>v.id===targetSource.value)??sources.value.find(v=>s.p.layers.some(l=>l.id===s.active.value&&l.source===v.id))??sources.value[0]);
   const rows=computed(()=>s.data.value[src.value?.id]??[]);
   const fields=computed(()=>Object.keys(src.value?.display.labels??{}).filter(k=>![src.value.geometry,src.value.x,src.value.y].includes(k)).map(key=>{
     const numeric=key!==src.value.key&&key!==src.value.time&&rows.value.some(r=>Number.isFinite(r[key]))&&rows.value.every(r=>r[key]==null||Number.isFinite(r[key]));
     return {key,numeric,source:src.value.id,label:fieldLabel(src.value,key)};
   }).sort((a,b)=>Number(b.numeric)-Number(a.numeric)));
   const list=computed(()=>fields.value.filter(f=>[f.label,f.key].some(value=>value.toLowerCase().includes(query.value.toLowerCase().trim()))));
   const active=computed(()=>list.value.find(f=>f.key===selected.value)??list.value[0]);
   const stats=computed(()=>active.value&&distribution(rows.value,active.value.key));
   const replacing=ref(false),companion=ref('');
   const extra=computed(()=>fields.value.find(f=>f.key===companion.value));
   const style=ref(''),chosen=ref(null),goal=ref(''),design=ref(false);
   function advice(f){
     const source=src.value;
     const layer=s.p.layers.find(l=>l.id===s.active.value&&l.source===source.id)??s.p.layers.find(l=>l.source===source.id);
     const options=recommend(distribution(rows.value,f.key)).filter(v=>!extra.value||v!=='Heatmap');
     const runtime=s.runtime.get(layer?.map);
     void s.zoom[layer?.map];
     const radius=layer?.type==='Point'?layer.size??7:7;
     return advise(options,rows.value,f.key,runtime?.screenPoint,source,Math.max(1,2*radius));
   }
   const recommended=computed(()=>active.value?.numeric?advice(active.value):null);
   const clarification=ref(),choices=ref({}),thinking=ref(false);
   async function continueDesign(){
     const task=clarification.value;
     if(!task||thinking.value)return;
     thinking.value=true;
     try{
       if(task.base!==JSON.stringify(s.p)||goal.value!==task.text)throw Error('画布或要求已变化，请重新选择。');
       const {next,text}=bindRequests(s.p,task.source,task.graph,task.decision,choices.value,task.text);
       const data=await ui.readDesign(next);
       const intent=designIntent({...s,p:next,data:{value:data}},active.value,text);
       intent.text=task.text;
       if(task.base!==JSON.stringify(s.p)||goal.value!==task.text)throw Error('画布已变化，请重新确认。');
       await ui.optimize(task.agent,task.text,intent,{plan:next,data});
       clarification.value=null;design.value=false;
     }catch(e){ui.dockNote=e.message}
     finally{thinking.value=false}
   }
   function questions(){
     const {decision}=clarification.value;
     const ready=decision.requests.every((r,i)=>{
       const choice=choices.value[i],candidate=r.options[choice?.index];
       return candidate&&(!candidate.many||choice.operation);
     });
     return h('section',{class:'rc-goal', 'aria-label':'确认跨本体指标'},[
       h('strong','确认指标来源和聚合'),
       ...decision.requests.map((r,i)=>{
         const choice=choices.value[i]??{},picked=r.options[choice.index];
         const caption=o=>o.path.map(step=>decision.pool.sources.find(v=>v.id===step.source)?.name||step.source).join(' → ');
         return h('div',{class:'rc-related-choice'},[
           picker({name:'确认 '+r.name,label:picked?picked.label:'为 '+r.name+' 选择来源',value:choice.index,
             headers:['指标','关联路径','取值'],list:()=>r.options.map((o,k)=>({id:String(k),cells:[o.label,caption(o),o.many?'需汇总':'直接取值']})),
             change:k=>choices.value[i]={index:k,operation:''}}),
           picked?.many?h('select',{'aria-label':r.name+'汇总方式',value:choice.operation,onChange:e=>choices.value[i]={...choice,operation:e.target.value}},
             [['','选择汇总'],['AVG','平均'],['SUM','合计'],['MAX','最高'],['MIN','最低']].map(([key,label])=>h('option',{value:key},label))):null
         ]);
       }),
       btn('取消选择',()=>clarification.value=null,{disabled:thinking.value}),
       btn('确认并生成方案',continueDesign,{disabled:!ready||thinking.value,class:'mx-primary'})
     ]);
   }
   async function compose(agent){
     try{
       let intent;
       try{intent=designIntent(s,active.value,goal.value)}
       catch(error){
         if(!ui.designGraph||!/指标|比较条件/.test(error.message)||thinking.value)throw error;
         const base=JSON.stringify(s.p),text=goal.value,source=active.value.source;
         thinking.value=true;
         try{
           const graph=await ui.designGraph();
           if(base!==JSON.stringify(s.p)||text!==goal.value)throw Error('画布已变化，请重新生成。');
           const decision=preparedOptions(s.p,source,graph,text);
           choices.value={};clarification.value={base,source,graph,decision,text,agent};ui.dockNote='';
           return;
         }finally{thinking.value=false}
       }
       ui.dockNote='';await ui.optimize(agent,goal.value,intent);design.value=false;
     }catch(e){ui.dockNote=e.message}
   }
   function controls(){
     if(ui.whole)return btn('停止等待',()=>ui.cancelWhole());
     if(clarification.value)return questions();
     if(!design.value)return btn('助手搭建',()=>design.value=true);
     return h('div',{class:'rc-goal'},[
       h('textarea',{'aria-label':'搭建要求',rows:2,maxLength:160,value:goal.value,placeholder:'突出高值，地图大一些，配上排名和平均值',onInput:e=>goal.value=e.target.value}),
       h('small','可组合多个已绑定指标。地图突出命中对象，新增图表统计同一批命中记录。'),
       h('div',[btn('收起',()=>design.value=false),btn('本地预览',()=>compose(false)),ui.assistant?btn('让助手设计',()=>compose(true),{class:'mx-primary'}):null])
     ]);
   }
   const visible=computed(()=>{
     const layers=s.p.layers.filter(l=>l.source===src.value?.id&&l.visible!==false);
     const l=layers.find(l=>l.id===s.active.value)??layers[0];
     const view=s.views.value[l?.id];
     if(!view)return null;
     return view.highlight?view.rows.filter(r=>view.highlight.has(r)):view.rows;
   });
   function mark(v){
     chosen.value=chosen.value===v?null:v;
   }
   watch([active,chosen,rows,visible,()=>s.p.layers.map(l=>[l.id,l.visible])],()=>{
     const f=active.value,d=stats.value;
     if(!f||chosen.value===null){s.highlightRows([]);if(ui.dockNote.startsWith('高亮 '))ui.dockNote='';return}
     const layers=s.p.layers.filter(l=>l.source===f.source&&l.visible!==false);
     const matched=(visible.value??rows.value).filter(r=>d.bins?bucket(d,r[f.key])===chosen.value:r[f.key]===chosen.value);
     s.highlightRows(layers.flatMap(layer=>matched.map(row=>({layer,row}))),layers.map(l=>l.id));
     ui.dockNote='高亮 '+matched.length+' 条，再点一次取消';
   });
   watch([()=>active.value?.source,()=>active.value?.key],()=>{if(ui.whole?.intent?.build)ui.cancelWhole();design.value=false;companion.value='';style.value='';chosen.value=null});
   function prepare(f){return {...f,extra:f===active.value?extra.value:null,style:f.numeric?(f===active.value&&style.value||advice(f).options[0]):''}}
   function apply(id){try{bind(s,prepare(active.value),id)}catch(e){ui.dockNote=e.message}}
   function start(e,f){
     ui.dragField=prepare(f);ui.dragOptions=f.numeric?advice(f).options.map(id=>({id,label:styles[id]})):[];selected.value=f.key;chosen.value=null;ui.dockNote='拖到地图或图表，松开应用';
     e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('text/plain',f.label);
   }
   function row(f){
     return btn([h('b',{'aria-hidden':'true'},f.numeric?'#':'T'),h('span',f.label),h('small',f.numeric?'数值':'文本')],()=>{selected.value=f.key;ui.dockNote=''},
      {key:f.key,draggable:true,'data-field':f.key,title:[...new Set([f.label,f.key])].join(' · '),'aria-pressed':active.value===f,
       onDragstart:e=>start(e,f),onDragend:()=>{if(ui.dragField)ui.dockNote='';clear(ui)}});
   }
   onBeforeUnmount(()=>{clear(ui);s.highlightRows([])});
   return ()=>{
     const source=src.value,f=active.value;
     const layer=s.p.layers.find(v=>v.id===s.active.value);
     const point=layer?.type==='Point'?layer:s.p.layers.find(l=>l.map===layer?.map&&l.source===layer.source&&l.type==='Point');
     const target=ui.mode==='组件'?ui.selected:ui.mode==='地图'?ui.mapId:layer?.map;
     return h('aside',{class:'df-dock','aria-label':'数据面板'},[
       h('header',[h('strong','数据面板'),...['左','右'].map(side=>btn(side,()=>{ui.dock=side;ui.dockSide=side},{'aria-label':'停靠到'+side+'侧','aria-pressed':ui.dock===side})),
         btn('×',()=>ui.dock='',{'aria-label':'关闭数据面板'})]),
       tracking(),
       replacing.value?ui.replaceSource(s.p,()=>replacing.value=false,source.id):null,
       source?[
         h('div',{class:'rc-source'},[picker({name:'面板数据来源',value:source.id,label:sourceLabel(source),headers:['业务对象','已加载','字段数'],
           list:()=>sources.value.map(v=>({id:v.id,cells:[sourceLabel(v),s.data.value[v.id]?.length??'—',Object.keys(v.display.labels).length]})),
           change:v=>{ui.dockSource=v;query.value='';selected.value='';ui.dockNote=''}}),ui.replaceSource?btn('换源',()=>replacing.value=true,{'aria-label':'更换数据来源'}):null]),
         h('div',{class:'df-combine'},[
           f?.numeric?picker({name:'组合字段',value:companion.value,label:extra.value?'搭配 · '+extra.value.label:'＋ 组合字段',
             headers:['第二字段','地图','分类图表'],list:()=>fields.value.filter(v=>v.key!==f.key).map(v=>({id:v.key,cells:[v.label,'标签',v.numeric?'双指标散点':'按此分组']})),
             change:key=>{companion.value=key;style.value='';ui.dockNote='地图显示第二字段标签，图表'+(extra.value.numeric?'切为散点图':'按第二字段分组')}}):null,
           extra.value?btn('×',()=>{companion.value='';ui.dockNote=''}, {'aria-label':'清除组合'}):null,
           point&&!s.p.analysisRecipe&&ui.metricTools?ui.metricTools({s,layer:point,source:s.p.sources.find(v=>v.id===point.source),dock:true}):null
         ]),
         h('input',{type:'search','aria-label':'查找数据字段',placeholder:'搜索业务名称、字段或单位',value:query.value,onInput:e=>{query.value=e.target.value;ui.dockNote=''}}),
         h('div',{class:'df-fields'},s.errors[source.id]?'读取失败，请刷新数据':s.loading[source.id]?'正在读取…':list.value.length?list.value.map(row):'没有匹配的字段'),
         f&&!s.errors[source.id]&&!s.loading[source.id]?[h('strong',{class:'df-label'},f.label),profile(stats.value,text=>ui.dockNote=text,mark,chosen.value,linkedStats(stats.value,visible.value,f.key)),
           visible.value&&visible.value.length!==rows.value.length?h('small',{class:'df-linked'},'地图联动 · '+visible.value.length+' / '+rows.value.length+' 条'):null,
           f.numeric?h('div',{class:'df-styles'},recommended.value.options.map((v,i)=>btn(styles[v],()=>style.value=v,
             {'aria-pressed':(style.value||recommended.value.options[0])===v,title:i?'地图展示方式':'推荐展示方式','data-style':v}))):null,
           f.numeric&&recommended.value.options.length?h('small',{class:'rc-tip'},'推荐'+styles[recommended.value.options[0]]+' · '+recommended.value.reason):null,
           h('div',{class:'rc-actions'},[btn(ui.mode==='组件'?'应用到当前图表':'应用到当前地图',()=>apply(target),{disabled:!target||!stats.value.count,class:'mx-primary'}),f.numeric&&ui.optimize?controls():null])]:null
       ]:h('p','请先添加业务数据'),
       h('small',{role:'status'},ui.dockNote||'拖动字段到地图或图表。数字用于柱高或统计，文本用于标签或分组。')
     ]);
   };
 }
});
