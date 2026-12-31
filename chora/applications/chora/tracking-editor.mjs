import {h,ref,computed} from 'vue';
import {inspectTracking,pointSources} from '../../src/multi/tracking.mjs';
import {identityOf} from './object-identities.mjs';
import {fieldLabel} from '../../src/business-labels.mjs';

const button=(title,onClick,attrs={})=>h('button',{type:'button',onClick,...attrs},title);
export function trackingEditor(s){
 const draft=ref(null),message=ref('');
 const sources=()=>pointSources(s.p);
 const fields=src=>Object.keys(src.display.labels).filter(k=>![src.x,src.y,src.geometry].includes(k));
 function open(){
   message.value='';
   try{
     draft.value={version:1,sides:sources().map((src,i)=>{
       const map=s.p.maps[i].id,old=s.p.tracking?.sides.find(v=>v.map===map&&v.source===src.id);
       if(old)return {...old,metrics:[...old.metrics]};
       const key=identityOf(src).key;
       const measure=s.p.layers.find(l=>l.map===map&&l.type==='Point')?.measure;
       return {map,source:src.id,key,join:key,metrics:fields(src).includes(measure)?[measure]:[]};
     })};
   }catch(e){message.value=e.message}
 }
 const status=computed(()=>{
   if(!draft.value)return {};
   try{return {summary:inspectTracking(s.p,draft.value,s.data.value)}}
   catch(e){return {error:e.message}}
 });
 function side(v,i){
   const src=s.p.sources.find(x=>x.id===v.source);
   if(!src)return null;
   const keys=fields(src),rows=s.data.value[src.id]??[],dual=draft.value.sides.length===2;
   const label=dual?(i?'右图':'左图'):'地图';
   const name=k=>fieldLabel(src,k)===k?k:fieldLabel(src,k)+' · '+k;
   const select=(title,prop)=>h('label',[title,h('select',{'aria-label':label+title,value:v[prop],onChange:e=>{
     v[prop]=e.target.value;
     if(!dual)v.join=v.key;
     v.metrics=v.metrics.filter(k=>![v.key,v.join].includes(k));
   }},keys.map(k=>h('option',{value:k},name(k))))]);
   const numbers=keys.filter(k=>![src.key,v.key,v.join].includes(k)&&rows.some(r=>Number.isFinite(r[k])));
   return h('section',[h('strong',label+' · '+(s.p.maps[i]?.name||src.type)),
     select('业务唯一标识','key'),dual?select('跨图关联字段','join'):null,
     h('span','追踪指标'),numbers.length?numbers.map(k=>h('label',{class:'df-check'},[
       h('input',{type:'checkbox','aria-label':label+'追踪 '+k,checked:v.metrics.includes(k),
         onChange:e=>{v.metrics=e.target.checked?[...v.metrics,k]:v.metrics.filter(x=>x!==k)}}),name(k)])):h('small','没有可选数值，可只追踪对象和位置。')]);
 }
 function reset(){delete s.p.tracking;draft.value=null;message.value='已恢复自动识别，请保存地图。'}
 function apply(){
   inspectTracking(s.p,draft.value,s.data.value);
   s.p.tracking=JSON.parse(JSON.stringify(draft.value));draft.value=null;message.value='已应用，请保存地图。';
 }
 return ()=>draft.value?h('div',{class:'df-track'},[
   h('header',[h('strong','对象追踪'),button('×',()=>draft.value=null,{'aria-label':'取消对象追踪设置'})]),
   h('small','唯一标识用于追踪同一对象。双图按关联字段的值匹配，指标可多选。'),
   ...draft.value.sides.map(side),h('small',{role:'status'},status.value.error||status.value.summary),
   button('应用追踪设置',apply,{class:'mx-primary',disabled:!!status.value.error}),
   s.p.tracking?button('恢复自动识别',reset):null
 ]):[button(s.p.tracking?'对象追踪 · 已配置':'对象追踪',open),message.value?h('small',{role:'status'},message.value):null];
}
