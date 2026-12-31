import {ViewportTable,ObservationPlayback} from './motion-ui.mjs';
import {categoryMarks} from './category-marks.mjs';
import {visibleGroups} from './chart-mode.mjs';
import {columnPair} from './layer-order.mjs';
import {columnFor,itemLabel,categoryValue} from '../business-labels.mjs';
import {computed,defineComponent,h,inject,provide,ref,onBeforeUnmount} from 'vue';
import * as official from '../official-widgets.mjs';
import {ChoraInfoCard} from '../info-card.mjs';
import {playback} from '../playback.mjs';
import {Timeline} from '../timeline.mjs';
import {beijingTime} from '../beijing-time.mjs';
import {contextKey} from './state.mjs';
import {scatterSelection} from '../comparative-widget-data.mjs';
import {nameOf,instant} from './model.mjs';
import {canonical,inputs as inputKinds} from './contract.mjs';
import {bucket,comparativeGroups,groups,hourlyCountLine,pressureSeries} from './series.mjs';
import * as controls from './filters.mjs';
const types={...official,ChoraInfoCard};
const labels={id:'编号',status:'状态',name:'名称',note:'说明'};
export const Widget=defineComponent({props:['node'],setup(props){
  const state=inject(contextKey),n=props.node,cfg=n.config??{};
  const id=n.id,component=nameOf(n.component),kind=canonical(component);
  const source=state.p.sources.find(a=>a.id===n.source);
  const columnLabels=source?.display?.labels??{};
  const categories=['ChoraCategory','ChoraPie','ChoraBar'].includes(kind);
  const show=value=>String(categoryValue(columnLabels[cfg.dimension],value));
  const view=computed(()=>state.views.value[id]);
  const filter=computed(()=>state.filters.get(id));
  const comparative=['ChoraComparativeCategory','ChoraComparativePie'].includes(kind);
  const grouped=categories||kind==='ChoraComparativeFormula'&&!!cfg.operation;
  const config=comparative?{dimension:'name',series:'series',measure:'value',operation:cfg.operation}:
    grouped?{dimension:'name',measure:'value',operation:cfg.operation}:
    kind==='ChoraFormula'&&!cfg.operation&&!cfg.measure?{...cfg,operation:'COUNT'}:cfg;
  const chart=computed(()=>{
    try{
      const raw=view.value.rows;
      const rows=comparative?comparativeGroups(raw,cfg).map(r=>({...r,name:show(r.name),series:String(categoryValue(columnLabels[cfg.series],r.series))})):
        grouped?visibleGroups(groups(raw,cfg,false),cfg).map(r=>({...r,name:show(r.name)})):
        kind==='ChoraScatterPlot'?raw.filter(r=>Number.isFinite(r[cfg.x])&&Number.isFinite(r[cfg.y])):raw;
      const sourceColumns=!grouped&&!comparative&&state.snapshot?.[n.source]?.columns;
      if(sourceColumns?.length)return {status:'ready',value:{rows,columns:sourceColumns.map(c=>columnFor(source,c))}};
      const keys=comparative?['series','name','value']:grouped?['name','value']:!raw.length&&state.p.spatialProject&&source?.fields?
        Object.keys(source.fields):state.fields(n.source);
      return {status:'ready',value:{rows,columns:keys.map(key=>columnFor(grouped||comparative?null:source,{key,label:columnLabels[key]??labels[key]??key}))}};
    }catch(e){return {status:'error',message:e.message}}
  });
  const inputs=computed(()=>{
    const linked={};
    if(cfg.palette)linked.palette=cfg.palette;
    if(kind==='ChoraRange')linked.selectedRange=filter.value?.range??null;
    const {highlight,rows}=view.value;
    const selected=highlight?rows.filter(row=>highlight.has(row)):[];
    if(categories||['ChoraComparativeCategory','ChoraComparativePie'].includes(kind))linked.selectedCategories=JSON.stringify(highlight?[...new Set(selected.map(r=>show(r[cfg.dimension])))]:filter.value?.values?.map(show)??[]);
    if(kind==='ChoraInfoCard'&&selected.length===1)linked.selectedDevice=selected[0][cfg.device];
    for(const link of state.p.links.filter(a=>a.to.startsWith(id+'.'))){
      const [origin,port]=link.from.split('.');
      const pick=state.filters.get('pick');
      const paired=kind==='ChoraInfoCard'&&port==='activeId'&&pick&&
        columnPair(state.p.layers.find(l=>l.id===pick.owner),state.p.layers.find(l=>l.id===origin));
      const f=state.filters.get(origin)??(pick?.owner===origin||paired?pick:null);
      linked[link.to.split('.')[1]]=port==='activeId'?f?.values?.[0]??null:f?JSON.stringify(f.values??f.range):null;
    }
    if(kind==='ChoraInfoCard'&&rows.length===1&&state.p.maps.length===1&&state.p.maps[0].focus?.source===n.source)
      linked.selectedDevice=rows[0][cfg.device];
    return linked;
  });
  const set=data=>state.set(id,data?{owner:id,source:n.source,label:itemLabel(source,n),field:cfg.dimension,...data}:null);
  function output(key,port,value){
    if(key!==id)return;
    if(port==='scatterPoint'&&kind==='ChoraScatterPlot'){
      const next=scatterSelection(view.value.rows,source?.key,cfg,value,filter.value);
      if(next!==undefined)set(next);
      return;
    }
    if(port==='rowHover'||port==='rowClick'){
      state.rowEvent(n,port,value);return;
    }
    if(port==='minimum'||port==='maximum'){
      const range=[...(filter.value?.range??[-Infinity,Infinity])];range[port==='minimum'?0:1]=value??(port==='minimum'?-Infinity:Infinity);
      set(range.some(Number.isFinite)?{range,field:cfg.measure}:null);
      return;
    }
    if(port!=='selection')return;
    const values=value==null?null:JSON.parse(value);
    if(!values?.length){set(null);return}
    if(kind==='ChoraPlayback'){set({range:values,time:true,field:cfg.period});return}
    if(kind==='ChoraHistogram'){set({bins:values,field:cfg.measure});return}
    const originals=new Map(state.data.value[n.source].map(r=>[show(r[cfg.dimension]),r[cfg.dimension]]));
    set({values:values.map(v=>originals.get(v)??v)});
  }
  provide('metricMember',{key:id,managed:true,inputs,projection:{config},data:{use:()=>chart}});
  provide('analysisPanel',{instance:{output}});
  const step=ref(cfg.stepSize??'hour');
  const changeStep=value=>{step.value=value;set(null)};
  const change=range=>set(range?{range:[range[0],bucket(range[1],step.value,true)-1],time:true}:null);
  const selected=computed(()=>cfg.samples?state.observation(n):null);
  const times=computed(previous=>{
    if(cfg.samples)return selected.value?.samples.map(r=>r[0])??[];
    const next=[...new Set(view.value.rows.map(r=>instant(r[cfg.period])).filter(Number.isFinite))].sort((a,b)=>a-b);
    return previous?.length===next.length&&next.every((t,i)=>t===previous[i])?previous:next;
  });
  const seek=range=>{
    if(!cfg.samples)return set(range?{range,time:true,field:cfg.period}:null);
    if(!range||!selected.value)return state.cursors.delete(id);
    state.cursors.set(id,{key:selected.value.key,time:range[1]});
  };
  if(cfg.samples)onBeforeUnmount(()=>state.cursors.delete(id));
  const clock=kind==='ChoraPlayback'?playback(times,seek,
    time=>beijingTime(new Date(time).toISOString())):null;
  return ()=>{
    if(state.errors[n.source]||state.errors[cfg.related?.source])return h('p','数据不可用');
    if(Object.hasOwn(inputKinds,kind)&&state.sessions.has(n.source))return h('small','回放中 · 返回实时后可筛选');
    if(Object.hasOwn(inputKinds,kind))return h(controls[kind],{node:n});
    if(state.p.spatialProject&&!view.value.rows.length&&kind!=='ChoraFormula')
      return h('p',{role:'status'},state.rows[n.source]?.length?'当前筛选下没有记录':'当前可见范围内没有记录');
    if(chart.value.message)return h('p',{role:'alert'},chart.value.message);
    if(kind==='ChoraTable'&&cfg.viewport)return h(ViewportTable,{state,node:n});
    if(clock&&cfg.history&&state.adapters.loadHistory)return h(ObservationPlayback,{state,node:n});
    if(clock&&cfg.samples){
      const track=selected.value;
      if(!track)return h('p',{role:'status'},'点选一个对象，或搜索到唯一结果，查看最近轨迹。');
      const layer=state.p.layers.find(l=>l.id===cfg.targetLayer);
      const fit=()=>state.runtime.get(layer.map)?.fitTrack(track.samples);
      const current=state.cursors.get(id);
      const sample=track.samples.find(r=>r[0]===current?.time);
      return h('div',{class:'mx-observations'},[
        h('strong',String(track.key)+' · '+track.samples.length+' 个观测点'),
        h('button',{type:'button',onClick:fit},'定位轨迹'),
        track.samples.length>1?clock():h('p','只有一个观测点，暂时无法连线。'),
        sample?h('small','历史位置 '+sample[1].toFixed(5)+'°, '+sample[2].toFixed(5)+'° · 北京时间。其他指标为当前快照。'):null
      ]);
    }
    if(clock)return times.value.length?clock():h('p',view.value.rows.length?'请绑定有效时间列':'当前筛选下没有可回放记录');
    if(!view.value.rows.length&&(categories||kind==='ChoraTable'))return h('p',{role:'status'},'当前筛选下没有记录');
    if(kind==='ChoraTimeSeries'){
      const range=filter.value?.range;
      try{
        const values=groups(view.value.rows,{...cfg,stepSize:step.value},true);
        const pressure=cfg.operation==='MIN'&&/气压[（(]?百帕[）)]?/.test(columnLabels[cfg.measure]??n.name);
        const category=pressure&&state.p.layers?.find(l=>l.source===n.source&&l.category)?.category;
        const line=category?pressureSeries(values,view.value.rows,{...cfg,stepSize:step.value},category):values;
        const hours=state.snapshot&&cfg.operation==='COUNT'&&step.value==='hour';
        return h(Timeline,{title:itemLabel(source,n)||'分时统计',key:step.value,expanded:['primary','split'].includes(n.layout),step:step.value,changeStep,compact:n.side==='top'||state.p.panels?.some(a=>a.id===n.panel&&a.side==='top'),unit:cfg.unit??(pressure?' 百帕':undefined),accent:'#2677b6',period:range?[range[0],bucket(range[1],step.value)]:null,
        series:hours?hourlyCountLine(values):line,change})}catch(e){return h('p',{role:'alert'},e.message)}
    }
    if(kind==='ChoraBar'&&cfg.mark)return categoryMarks(chart.value.value.rows,cfg,inputs.value.selectedCategories,v=>output(id,'selection',v));
    return h(types[kind]);
  };
}});
export const widgetType=n=>canonical(nameOf(n.component));
