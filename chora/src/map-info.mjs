import {computed,h,inject,ref,watch} from 'vue';
import {featureCards} from './info-card-data.mjs';
import {infoPreferences,InfoView} from './info-card.mjs';

function position(map,xy,hover){
  const {clientWidth:w,clientHeight:h}=map.getContainer(),{x,y}=map.project(xy);
  const width=Math.min(hover?240:306,w-16);
  const left=x+width+24<=w?x+18:x-width-18;
  const top=y<h/2?{top:Math.max(8,y-45)+'px',maxHeight:Math.max(120,h-y+35)+'px'}:
    {bottom:Math.max(8,h-y-45)+'px',maxHeight:Math.max(120,y+35)+'px'};
  return {left:Math.max(8,Math.min(w-width-8,left))+'px',...top};
}
export function useMapInfo(member,metric,result,markers){
  const binding=inject('choraInfo',null);
  const cfg=binding?.config??member.projection?.config??{};
  const hovered=ref(null),local=ref(null),active=binding?.active??local;
  const only=ref(false),frame=ref(0);
  let map;
  const prefs=infoPreferences(cfg);
  const model=computed(()=>{
    if(prefs.error)return {error:prefs.error};
    try{
      if(binding?.cards)return {cards:binding.cards.value};
      if(metric.value.status!=='ready')return {};
      const data=metric.value.value;
      const rows=result.value?.contextRows??result.value?.rows??data.rows.filter(r=>
        !member.inputs.value.selectedPeriod||r[cfg.period]===member.inputs.value.selectedPeriod);
      return {cards:featureCards({...data,rows},cfg)};
    }catch{return {error:'信息卡配置无效，请检查展示字段'};}
  });
  function choose(id){
    hovered.value=null;
    if(binding)binding.choose(id);
    else local.value=id;
  }
  function highlight(){
    for(const [id,m] of markers){
      const el=m.getElement();
      el.setAttribute('aria-pressed',String(active.value===id));
      el.dataset.muted=String(!!active.value&&active.value!==id);
    }
  }
  function attach(instance){
    map=instance;
    const refresh=()=>{if(active.value||hovered.value)frame.value++};
    map.on('move',refresh);map.on('resize',refresh);
    map.on('click',event=>{
      if(active.value&&!event.originalEvent.target.closest('.device-pin')&&markers.size&&
        !map.queryRenderedFeatures(event.point,{layers:['device-points']}).length)choose(null);
    });
  }
  function events(el,id){
    const show=()=>{if(!active.value)hovered.value=id};
    const hide=()=>{if(hovered.value===id)hovered.value=null};
    el.onpointerenter=show;el.onpointerleave=hide;el.onfocus=show;el.onblur=hide;
    el.onclick=e=>{e.stopPropagation();choose(active.value===id?null:id)};
  }
  function dismiss(){
    const previous=markers.get(active.value)?.getElement();
    choose(null);previous?.focus({preventScroll:true});hovered.value=null;
  }
  watch(active,()=>{only.value=false;hovered.value=null;prefs.settings=false;highlight()});
  const visible=computed(()=>{
    const data=result.value;
    const all=data?.context??data?.features??[];
    return only.value&&active.value?all.filter(f=>String(f.properties.device)===active.value):all;
  });
  watch(visible,points=>{
    if(active.value&&!points.some(f=>String(f.properties.device)===active.value))choose(null);
  });
  function render(){
    if(prefs.error)return h('div',{class:'ci-box','data-mode':'panel',role:'alert'},prefs.error);
    const id=active.value??(prefs.hover?hovered.value:null);
    if(!map||!id||!markers.has(id)||binding?.floating&&active.value)return null;
    if(model.value.error)return h('div',{class:'ci-box','data-mode':'panel',role:'alert'},[model.value.error,h('button',{onClick:dismiss},'关闭')]);
    const card=model.value.cards?.get(id);
    if(!card)return null;
    const mode=active.value?prefs.mode:'hover';
    const xy=markers.get(id).getLngLat();
    return h(InfoView,{key:id+mode,card,prefs,mode,close:dismiss,only:only.value,
      isolateLabel:binding?.cards?'只看此设备':'只看此对象',isolate:()=>{only.value=!only.value},position:mode==='panel'?{}:position(map,xy,mode==='hover')});
  }
  return {visible,active,events,highlight,attach,dismiss,render:()=>{void frame.value;return render()},
    sync(){if(!markers.has(hovered.value))hovered.value=null;frame.value++;highlight()}};
}
