import {OfficialSurface} from './official-surface.mjs';
import {computed,defineComponent,h,inject,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {useMember,usePanelContext} from '@ontomato/sdk/panel';
import {ArcLayer,ScatterplotLayer} from '@deck.gl/layers';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import * as maplibregl from 'maplibre-gl';
import {baseStyle} from './base.mjs';
import {createMap} from './basemap.mjs';
import {coordinates} from './spatial-assets.mjs';

const pulseUniform={name:'pulse',fs:'layout(std140) uniform pulseUniforms { float phase; } pulse;',uniformTypes:{phase:'f32'}};
export class FlowArcLayer extends ArcLayer {
  static layerName='FlowArcLayer';
  getShaders(){
    const shaders=super.getShaders();
    return {...shaders,modules:[...shaders.modules,pulseUniform],inject:{...shaders.inject,
      'fs:DECKGL_FILTER_COLOR':{order:-10,injection:'float tail = fract(pulse.phase - geometry.uv.x); color.rgb = mix(color.rgb, vec3(1.0, 0.96, 0.65), 1.0-smoothstep(0.0, 0.16, tail));'}}};
  }
  draw(params){
    this.state.model.shaderInputs.setProps({pulse:{phase:this.props.phase}});
    super.draw(params);
  }
}

export const FlowArcs=defineComponent({name:'FlowArcs',emits:['select'],setup(_,ctx){
  const member=useMember(), panel=usePanelContext(), metric=member.data.use('metric');
  const host=ref(null),error=ref(''),selection=ref(null);
  const preview=inject('choraPreviewMapStyle',null);
  const routes=computed(()=>{
    if(metric.value.status!=='ready')return [];
    const cfg=member.projection.config,seen=new Set();
    return metric.value.value.rows.map(row=>{
      const key=row[cfg.route];
      const source=coordinates(row,{longitude:cfg.sourceLongitude,latitude:cfg.sourceLatitude});
      const target=coordinates(row,{longitude:cfg.targetLongitude,latitude:cfg.targetLatitude});
      if(typeof key!=='string'||!key.trim()||seen.has(key)||!source||!target)return null;
      seen.add(key);return {key,source,target};
    });
  });
  const valid=computed(()=>routes.value.every(Boolean));
  const visible=computed(()=>valid.value?routes.value.filter(r=>selection.value===null||r.key===selection.value):[]);
  function select(key){
    if(key===selection.value)return;
    selection.value=key;
    if(!member.scoped)panel.instance.output(member.key,'selection',key);
    ctx.emit('select',key);
  }
  watch(()=>member.inputs.value.selectedRoute,value=>{if(value!==undefined)select(value)},{immediate:true});
  watch(routes,rows=>{if(selection.value!==null&&!rows.some(r=>r?.key===selection.value)&&metric.value.status==='ready')select(null)});
  let map,overlay,observer,frame,active=false;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  function paint(time=0){
    if(!overlay)return;
    const data=visible.value;
    overlay.setProps({layers:[
      new FlowArcLayer({id:'route-arcs',data,phase:(time%2600)/2600,pickable:true,getSourcePosition:r=>r.source,getTargetPosition:r=>r.target,
        getSourceColor:[12,105,137],getTargetColor:[219,83,33],getWidth:7,getHeight:0.55}),
      ...['source','target'].map(side=>new ScatterplotLayer({id:'route-'+side,data,getPosition:r=>r[side],radiusUnits:'pixels',getRadius:4,
        getFillColor:side==='source'?[12,105,137]:[219,83,33]}))
    ]});
  }
  function tick(time){paint(time);frame=requestAnimationFrame(tick)}
  function updateMotion(){cancelAnimationFrame(frame);if(active&&!document.hidden&&!motion.matches&&visible.value.length)frame=requestAnimationFrame(tick);else paint()}
  function fit(){
    if(!map||!valid.value||!routes.value.length)return;
    const bounds=new maplibregl.LngLatBounds();
    for(const r of routes.value){bounds.extend(r.source);bounds.extend(r.target)}
    map.fitBounds(bounds,{padding:48,maxZoom:15,pitch:35,duration:0});
  }
  watch(routes,fit);watch(visible,updateMotion);
  onMounted(()=>{
    try{
      const style=preview??baseStyle(true);
      map=createMap(maplibregl,{container:host.value,style,pitch:35},fit);
      map.addControl(new maplibregl.NavigationControl(),'top-right');
      overlay=new MapLibreOverlay({interleaved:false,pickingRadius:5,onError:e=>{error.value='飞线渲染失败：'+e.message},
        onClick:info=>{if(info.object)select(selection.value===info.object.key?null:info.object.key)},
        getTooltip:info=>info.object?{text:info.object.key}:null});
      map.addControl(overlay);fit();updateMotion();
      observer=new IntersectionObserver(([entry])=>{active=entry.isIntersecting;updateMotion()});observer.observe(host.value);
      motion.addEventListener('change',updateMotion);document.addEventListener('visibilitychange',updateMotion);
    }catch(e){error.value='地图初始化失败：'+e.message}
  });
  onBeforeUnmount(()=>{active=false;cancelAnimationFrame(frame);observer?.disconnect();motion.removeEventListener('change',updateMotion);document.removeEventListener('visibilitychange',updateMotion);map?.remove();overlay=null});
  return ()=>h('section',{'aria-label':'流向飞线'},[
    preview?null:h('link',{rel:'stylesheet',href:new URL('./site/libre.css',import.meta.url).href}),
    h('h3','流向飞线'),h('div',{ref:host,style:{height:'390px',position:'relative'}}),
    h('div',{role:'status'},error.value||(!valid.value?'请检查线路主键是否唯一、起终点坐标是否有效':metric.value.status==='loading'?'正在读取线路':!['ready','empty'].includes(metric.value.status)?'无法读取线路':h(OfficialSurface,{type:'FormulaWidgetUI',options:{data:visible.value.length,animation:false,formatter:n=>'显示 '+n+' 条线路'+(selection.value?' · '+selection.value:'')}}))),
    metric.value.value?.truncation?h('p','仅展示指标返回的部分线路'):null,
    h('button',{type:'button',disabled:selection.value===null,onClick:()=>select(null)},'清除线路选择')
  ]);
}});
