import {computed,h,ref,shallowRef,watch,onBeforeUnmount} from 'vue';
import {GeoJsonLayer,ScatterplotLayer,PathLayer} from '@deck.gl/layers';
import * as maplibregl from 'maplibre-gl';
import {quickQuery} from './quick-query.mjs';

const modes={radius:'查找周边',nearest:'查找最近',distance:'测距'};
const button=(name,onClick,attrs)=>h('button',{type:'button',onClick,...attrs},name);
// Presets and the initial slider span are display choices. Manual entry may exceed them.
const presets=[500,1000,5000],sliderSpan=10000;
const lengthText=m=>m>=1000?(m/1000).toFixed(3)+' 公里':m.toFixed(1)+' 米';
const color=[0,122,116];
function highlights(points,{range,hits},op){
  if(!points.length)return [];
  const layers=[];
  if(range)layers.push(new GeoJsonLayer({id:'quick:area',data:range,getFillColor:[0,150,137,35],
    getLineColor:color,lineWidthMinPixels:2,wrapLongitude:true}));
  const path=points.map(p=>p.xy);
  const lines=op==='nearest'?hits?.map(r=>[path[0],r.item.position]):path.length===2?[path]:[];
  if(lines?.length)layers.push(new PathLayer({id:'quick:line',data:lines,getPath:d=>d,getColor:color,widthMinPixels:3,wrapLongitude:true}));
  if(hits?.length)layers.push(new ScatterplotLayer({id:'quick:hits',data:hits,getPosition:d=>d.item.position,
    stroked:true,filled:false,getLineColor:color,lineWidthMinPixels:3,radiusMinPixels:10}));
  layers.push(new ScatterplotLayer({id:'quick:center',data:path,getPosition:d=>d,getFillColor:[219,85,24],
    stroked:true,getLineColor:[255,255,255],lineWidthMinPixels:2,radiusMinPixels:7}));
  return layers;
}
export function quickMap(state,active,drawing,closeCard,getMap){
  const compact=ref(false),options=ref(false);
  const multiple=computed(()=>state.p.maps.length>1);
  const mode=ref(''),target=ref(''),points=shallowRef([]),radius=ref(1000),unit=ref(1),exclude=ref(true);
  const enabled=computed(()=>!state.adapters.captureMap&&(state.adapters.allowAnalysis?.()??true));
  const groups=computed(()=>active.value.flatMap(layer=>{
    const entry=state.rendered.value[layer.id];
    const items=(entry?.fitPoints??entry?.data??[]).filter(d=>!d.group&&d.position&&d.geometry?.type==='Point');
    return items.length?[{layer,items}]:[];
  }));
  const current=computed(()=>mode.value?groups.value.find(g=>g.layer.id===target.value):null);
  const result=computed(()=>{
    if(!mode.value)return {};
    try{return quickQuery(mode.value,points.value,current.value?.items??[],radius.value,exclude.value)}
    catch(e){return {error:e.message}}
  });
  const layers=computed(()=>highlights(points.value,result.value,mode.value));
  const clear=()=>{points.value=[]};
  function stop(){mode.value='';clear()}
  watch(()=>drawing.value.mode,v=>{if(v)stop()});
  watch(enabled,v=>{if(!v)stop()},{flush:'sync'});
  watch(current,g=>{
    const first=points.value[0];
    if(mode.value&&mode.value!=='distance'&&first?.key!=null&&
      !g?.items.some(d=>d.key===first.key&&d.position.every((v,i)=>v===first.xy[i])))clear();
  });
  function name(item,layer){return String(item.row[layer.label]??item.row.name??item.key)}
  function origin({item,layer}){return {key:item.key,xy:item.position,label:name(item,layer)}}
  function start(op,hit){
    compact.value=false;options.value=false;
    closeCard(hit);
    target.value=hit?.layer.id??groups.value.find(g=>g.layer.id===state.active.value)?.layer.id??groups.value[0]?.layer.id;
    points.value=hit?[origin(hit)]:[];
    mode.value=op;
  }
  function pick(xy,hits){
    options.value=false;
    const hit=hits.find(h=>!h.item.group&&h.item.position&&h.item.geometry?.type==='Point'&&
      (mode.value==='distance'||h.layer.id===target.value));
    const point=hit?origin(hit):{xy,label:xy.map(v=>v.toFixed(5)).join(', ')};
    points.value=mode.value==='distance'&&points.value.length===1?[points.value[0],point]:[point];
  }
  function change(op){
    if(op!==mode.value){
      options.value=false;
      if(op==='distance'||mode.value==='distance')clear();
      mode.value=op;
    }
  }
  const toolbar=()=>enabled.value?button('空间分析',()=>mode.value?stop():start('radius'),
    {disabled:!!drawing.value.mode,'aria-pressed':!!mode.value,class:'mx-action',title:'查找周边、最近对象或测距'}):null;
  const actions=hit=>enabled.value&&!drawing.value.mode&&!hit.item.group&&hit.item.position&&hit.item.geometry?.type==='Point'?
    ['radius','nearest'].map(op=>button(modes[op],()=>start(op,hit))):null;

  radiusGrip(result,points,radius,getMap);
  function radiusFields(){
    return [
      h('input',{type:'number',min:0,step:'any','aria-label':'半径',value:radius.value==null?'':radius.value/unit.value,
        onInput:e=>radius.value=e.target.value===''?null:e.target.valueAsNumber*unit.value}),
      h('select',{'aria-label':'距离单位',value:unit.value,onChange:e=>unit.value=Number(e.target.value)},
        [h('option',{value:1},'米'),h('option',{value:1000},'公里')])
    ];
  }
  function distanceControls(){
    return [h('div',{class:'qa-row'},[
      ...presets.map(m=>button(m<1000?'500 米':m/1000+' 公里',()=>radius.value=m,{'aria-pressed':radius.value===m})),
      ...multiple.value?[]:radiusFields()
    ]),h('input',{type:'range','aria-label':'调整半径（米）',min:1,max:Math.max(sliderSpan,radius.value||0),value:radius.value,
      onInput:e=>radius.value=e.target.valueAsNumber}),
      points.value[0]?.key!=null?h('label',[h('input',{type:'checkbox',checked:exclude.value,onChange:e=>exclude.value=e.target.checked}),' 排除中心对象']):null];
  }
  const limit=ref(20);
  watch(result,()=>limit.value=20);
  function summary(){
    const {hits,meters,error}=result.value;
    if(error)return h('span',{role:'alert'},error);
    if(mode.value==='distance')return meters==null?(points.value.length?'请点选终点':'请在地图上点选起点'):'直线距离 '+lengthText(meters)+' · 再点重新测量';
    if(!current.value)return '当前没有可查询的点位，请检查图层和筛选';
    if(!hits)return '点击地图任意位置或图层中的点作为中心';
    if(!hits.length)return '没有匹配的点位';
    return h('details',{key:mode.value,onToggle:e=>{if(e.target.open)options.value=false}},[
      h('summary',hits.length+' 个点位 · 查看明细'),h('div',{class:'qa-list'},[
      ...hits.slice(0,limit.value).map(({item,meters})=>button(name(item,current.value.layer)+' · '+lengthText(meters),
        ()=>getMap().jumpTo({center:item.position}))),
      hits.length>limit.value?button('显示更多',()=>limit.value+=20):null])]);
  }
  function panel(){
    if(!mode.value)return null;
    const measure=mode.value==='distance';
    if(compact.value)return h('section',{class:'qa-map qa-mini'},[
      button('展开 · '+modes[mode.value],()=>compact.value=false),
      h('span',{role:'status'},measure?(result.value.meters!=null?lengthText(result.value.meters):points.value.length?'请选择终点':'请选择起点'):
        result.value.hits?result.value.hits.length+' 个点位':'请选中心'),
      button('×',stop,{'aria-label':'关闭快捷分析'})]);
    const small=multiple.value,expanded=!small||options.value;
    const chosen=points.value[0];
    const controls=small?[
      h('select',{'aria-label':'快捷分析方式',value:mode.value,onChange:e=>change(e.target.value)},
        Object.entries(modes).map(([op,title])=>h('option',{value:op},title))),
      ...mode.value==='radius'?radiusFields():[],
      button('设置',()=>options.value=!options.value,{'aria-expanded':options.value})
    ]:Object.entries(modes).map(([op,title])=>button(title,()=>change(op),{'aria-pressed':mode.value===op}));
    return h('section',{class:['qa-map',{'qa-pair':small}],'aria-label':'地图快捷分析'},[
      h('div',{class:'qa-row'},[...controls,
        button('−',()=>compact.value=true,{'aria-label':'收起快捷分析'}),button('×',stop,{'aria-label':'关闭快捷分析'})]),
      expanded&&!measure&&groups.value.length?h('select',{'aria-label':'查询图层',value:target.value,onChange:e=>{target.value=e.target.value;clear()}},
        [!current.value?h('option',{value:target.value},'请选择点图层'):null,...groups.value.map(({layer})=>h('option',{value:layer.id},layer.name||layer.id))]):null,
      chosen&&expanded?h('div',{class:'qa-row'},[h('span',(measure?'起点':'中心')+' · '+chosen.label),button('清除',clear)]):null,
      expanded&&mode.value==='radius'?distanceControls():null,
      h('div',{class:'qa-feedback'},[
        h('div',{role:'status',key:expanded?'full':'brief'},summary()),
        chosen&&!expanded?button('清除',clear):null])
    ]);
  }
  return {mode,stop,pick,panel,actions,toolbar,layers};
}

// MapLibre's on() returns a subscription, not a marker.
function radiusGrip(result,points,radius,getMap){
  let handle,dragging=false;
  function remove(){handle?.remove();handle=null;dragging=false}
  onBeforeUnmount(remove);
  function place(){
    const ring=result.value.range?.coordinates[0];
    if(ring)handle.setLngLat(ring[0]);
  }
  function finish(){
    dragging=false;
    const xy=handle.getLngLat().wrap().toArray();
    const {meters}=quickQuery('distance',[points.value[0],{xy}]);
    radius.value=Math.max(1,Math.round(meters));
    place();
  }
  watch(()=>result.value.range,range=>{
    if(!range){remove();return}
    if(dragging)return;
    if(handle){place();return}
    const dot=document.createElement('span');
    dot.className='qa-grip';dot.title='拖动调整半径';
    handle=new maplibregl.Marker({element:dot,draggable:true});
    handle.on('dragstart',()=>{dragging=true});
    handle.on('dragend',finish);
    place();
    handle.addTo(getMap());
  });
}
