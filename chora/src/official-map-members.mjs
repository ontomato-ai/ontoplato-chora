import {computed,defineComponent,h,inject,provide,ref,watch} from 'vue';
import {useMember,useMemberOutput,usePanelContext} from '@ontomato/sdk/panel';
import {mapDisplay} from './map-display.mjs';
import {backgrounds,mapKinds} from './display-style.mjs';
import {deckCandidate} from './deck-command.mjs';
import {readEffects,styleColors} from './style-values.mjs';
import inside from '@turf/boolean-point-in-polygon';
import {DevicePoints} from './point-component.mjs';
import {pointFeatures} from './point-data.mjs';
import {selectionDrawing} from './device-selection.mjs';
export {ChoraInfoCard} from './info-card.mjs';
import {selectedKey} from './info-card-data.mjs';
import {OfficialSurface} from './official-surface.mjs';

export const ChoraFeatureSelection=defineComponent({name:'ChoraFeatureSelection',setup(){
  const member=useMember(),metric=member.data.use('metric'),ring=ref(null);
  const cfg=member.projection.config,controls={};
  const composition=inject('compositionMap',null);
  // Keep the point set stable across style changes so the map retains pan and zoom.
  const filters=computed(previous=>{
    const {selectedPeriod,selectedDevice,selectedCategories,selectedTimes}=member.inputs.value;
    const next={selectedPeriod,selectedDevice,selectedCategories,selectedTimes};
    return previous&&Object.keys(next).every(k=>previous[k]===next[k])?previous:next;
  });
  const base=computed(()=>{
    if(metric.value.status!=='ready')return null;
    const {selectedPeriod,selectedDevice,selectedCategories,selectedTimes}=filters.value;
    try{
      const selected=selectedCategories==null?null:JSON.parse(selectedCategories);
      const times=selectedTimes==null?null:JSON.parse(selectedTimes);
      if(selected!==null&&(!Array.isArray(selected)||!selected.every(id=>typeof id==='string')))return {error:true};
      if(times!==null&&(!(cfg.period||cfg.replayTime)||!Array.isArray(times)||!times.length||!times.every(Number.isFinite)))return {error:true};
      const data=metric.value.value;
      const rows=data.rows.filter(r=>(!selectedPeriod||r[cfg.period]===selectedPeriod)&&
        (times===null||(Date.parse(r[cfg.replayTime??cfg.period])>=times[0]&&Date.parse(r[cfg.replayTime??cfg.period])<=times.at(-1))));
      const single=composition&&selectedDevice!=null;
      return {...pointFeatures({...data,rows},cfg,selectedPeriod,single?null:selectedDevice),rows,
        selected:single?[selectedDevice]:selected};
    }catch(error){if(error instanceof SyntaxError)return {error:true};throw error}
  });
  const notice=ref(''),picked=ref(null);
  const geometry=computed(()=>ring.value?{type:'Polygon',coordinates:[ring.value]}:null);
  const scoped=computed(()=>(base.value?.features??[]).filter(f=>!geometry.value||inside(f,geometry.value)));
  const result=computed(()=>{
    const data=base.value;
    if(!data||data.error)return data;
    const selected=data.selected?.length?new Set(data.selected):null;
    const features=scoped.value.filter(f=>!selected||selected.has(String(f.properties.device)));
    const ids=new Set(features.map(f=>String(f.properties.device)));
    return {features,context:active.value?scoped.value:features,contextRows:data.rows,invalid:data.invalid,rows:data.rows.filter(r=>ids.has(String(r[cfg.device])))};
  });
  provide('choraPointResult',result);
  const display=computed(()=>{
    const inputs=member.inputs.value;
    const options={};
    for(const [key,choices] of Object.entries({mapKind:mapKinds,background:backgrounds})){
      if(inputs[key]==null)continue;
      if(!Object.hasOwn(choices,inputs[key]))return null;
      options[key]=inputs[key];
    }
    try{
      if(inputs.camera)options.camera=deckCandidate({initialViewState:JSON.parse(inputs.camera)}).view;
      if(inputs.palette!=null){styleColors(inputs.palette,5);options.palette=inputs.palette}
      if(inputs.effects!=null)options.effects=readEffects(JSON.parse(inputs.effects));
    }catch{return null}
    return options;
  });
  const active=computed(()=>{try{return selectedKey(picked.value)}catch{return null}});
  provide('choraInfo',{config:cfg,active,floating:composition?.floating,choose:id=>{picked.value=id==null?null:JSON.stringify([id])}});
  function pick(ids){
    const current=base.value?.selected??(active.value?[active.value]:[]);
    picked.value=JSON.stringify(ids.length===current.length&&ids.every(id=>current.includes(id))?[]:ids);
  }
  if(composition)watch(()=>member.inputs.value.selectedDevice,v=>{
    if(v!==undefined&&active.value!==v)picked.value=v==null?null:JSON.stringify([v]);
  },{immediate:true});
  watch(()=>member.inputs.value.selectedCategories,v=>{if(v!==undefined)picked.value=v??null},{immediate:true});
  provide('choraDisplay',{display,create:map=>mapDisplay(map,{pick,notice:v=>notice.value=v,
    source:()=>({cfg,rows:result.value?.rows??[],all:metric.value.value?.rows??[]})})});
  const points=computed(()=>result.value?.features??[]);
  const panel=usePanelContext();
  function publish(port,read){
    useMemberOutput(port,read);
    if(!member.scoped)watch(read,value=>panel.instance.output(member.key,port,value));
  }
  publish('picked',()=>picked.value);
  publish('activeId',()=>active.value);
  publish('geometry',()=>geometry.value?JSON.stringify(geometry.value):null);
  publish('selection',()=>geometry.value?JSON.stringify(scoped.value.map(f=>String(f.properties.device))):null);
  provide('inspectionDrawing',map=>selectionDrawing(map,controls,id=>points.value.find(f=>String(f.properties.device)===id)?.geometry.coordinates,value=>{if(composition)picked.value=null;ring.value=value},{showLegend:false}));
  const control=(key,label)=>h('button',{type:'button',hidden:!composition||['finish','undo'].includes(key),ref:el=>controls[key]=el},label);
  return ()=>h('section',{class:'chora-selection-map'},[
    h('style',`.chora-selection-map .rectangle-input{position:absolute;inset:0;z-index:5;touch-action:none;cursor:crosshair}.chora-selection-map .rectangle-preview{position:absolute;border:2px solid #086c65;pointer-events:none}.chora-selection-map .polygon-preview{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;fill:#148d8038;stroke:#086c65}`),
    h('div',{class:composition?'cp-tools':undefined},[control('box','矩形圈选'),control('polygon','多边形圈选'),control('finish','完成圈选'),control('undo','撤销顶点'),control('clear','清除选区'),h('span',{hidden:true,role:'status',ref:el=>controls.status=el})]),
    display.value?null:h('p',{role:'alert'},'地图样式参数无效，已恢复默认样式'),
    notice.value?h('p',{role:'alert'},notice.value):null,
    base.value?.selected?.length?h('button',{type:'button',onClick:()=>pick([])},'清除对象选择'):null,
    h(DevicePoints,{mapOnly:true})
  ]);
}});

export const ChoraLegend=defineComponent({name:'ChoraLegend',setup(){
  const member=useMember(),metric=member.data.use('metric'),collapsed=ref(false);
  return ()=>{
    const cfg=member.projection.config,view=metric.value;
    if(view.status!=='ready')return h('p',{role:'status'},view.status==='loading'?'正在读取图例':view.status==='empty'?'当前没有图例':'无法读取图例');
    const rows=view.value.rows;
    if(!rows.every(r=>typeof r[cfg.label]==='string'&&typeof r[cfg.color]==='string'&&/^#[0-9a-f]{6}$/i.test(r[cfg.color])))return h('p',{role:'status'},'图例需要标签文本和六位十六进制颜色');
    return h(OfficialSurface,{type:'LegendWidgetUI',options:{title:'图例',collapsed:collapsed.value,onChangeCollapsed:v=>{collapsed.value=v},
      layers:[{id:'symbols',title:'图层符号',switchable:false,collapsible:false,showOpacityControl:false,
        legend:{type:'category',labels:rows.map(r=>r[cfg.label]),colors:rows.map(r=>r[cfg.color])}}]}});
  };
}});
