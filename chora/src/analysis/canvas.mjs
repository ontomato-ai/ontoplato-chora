import {defineComponent,h,inject,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import * as maplibregl from 'maplibre-gl';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {GeoJsonLayer,ScatterplotLayer,TextLayer,IconLayer} from '@deck.gl/layers';
import {HeatmapLayer} from '@deck.gl/aggregation-layers';
import {createMap} from '../basemap.mjs';
import {baseStyle} from '../base.mjs';
import {selectionDrawing} from '../selection-drawing.mjs';
import {visibleLabels} from './symbols.mjs';

const rgb=(hex,alpha=230)=>[...hex.slice(1).match(/../g).map(s=>parseInt(s,16)),alpha];
const asFeatures=rows=>rows.filter(r=>r.geometry).map(row=>({type:'Feature',geometry:row.geometry,properties:row}));
const position=d=>d.geometry.coordinates;
function icon(type){
  const path=type==='diamond'?'M16 1L31 16 16 31 1 16Z':'M16 31C12 25 4 18 4 12A12 12 0 1 1 28 12C28 18 20 25 16 31Z';
  return {url:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path d="'+path+'"/></svg>'),width:32,height:32,mask:true};
}
function scene(props,map){
  const {op,base,selected}=props;
  const output=props.output??{rows:[]};
  const layers=[];
  if(base.length)layers.push(new GeoJsonLayer({id:'locations',data:asFeatures(base),pickable:true,
    getPointRadius:5,pointRadiusUnits:'pixels',getFillColor:[115,139,158,145],getLineWidth:1,lineWidthUnits:'pixels',getLineColor:[84,107,122]}));
  if(output.range)layers.push(new GeoJsonLayer({id:'range',data:asFeatures([{geometry:output.range}]),
    getLineColor:[0,113,103],getFillColor:[0,131,123,29],getLineWidth:2,lineWidthUnits:'pixels'}));
  const data=asFeatures(output.rows);
  const max=data.reduce((n,d)=>Math.max(n,d.properties.count??1),1);
  const color=d=>d.properties.id===selected?'#e66c16':d.properties.color??'#007e78';
  if(op==='heatTile'){
    if(data.length)layers.push(new HeatmapLayer({id:'heat',data,getPosition:position,getWeight:d=>d.properties.weight,radiusPixels:34}));
  }else{
    const icons=output.icon&&output.icon!=='circle';
    layers.push(new GeoJsonLayer({id:'result',data:icons?data.filter(d=>d.geometry.type!=='Point'):data,pickable:true,
      pointRadiusUnits:'pixels',getPointRadius:d=>op==='clusterTile'?9+15*Math.sqrt(d.properties.count/max):d.properties.radius??7,
      getFillColor:d=>rgb(color(d),d.geometry.type==='Point'?240:80+Math.round(90*(d.properties.count??0)/max)),
      getLineColor:d=>d.geometry.type==='Point'?[255,255,255]:rgb(color(d)),lineWidthUnits:'pixels',getLineWidth:d=>d.geometry.type.endsWith('LineString')?4:1.4,
      updateTriggers:{getFillColor:[selected,max],getLineColor:[selected],getPointRadius:[op,max]}}));
    const points=data.filter(d=>d.geometry.type==='Point');
    if(icons){
      const image=icon(output.icon);
      layers.push(new IconLayer({id:'symbols',data:points,pickable:true,getPosition:position,getIcon:()=>image,
        getSize:d=>d.properties.radius*3,getColor:d=>rgb(color(d)),updateTriggers:{getColor:[selected]}}));
    }
    const text=d=>op==='clusterTile'?String(d.properties.count):d.properties.text??'';
    const labels=visibleLabels(points,d=>map.project(position(d)),text,13);
    if(labels.length)layers.push(new TextLayer({id:'labels',data:labels,characterSet:'auto',getText:text,getPosition:position,getSize:13,
      getColor:op==='clusterTile'?[255,255,255]:[16,46,63],getPixelOffset:op==='clusterTile'?[0,0]:[0,icons?-42:-33]}));
  }
  const pins=output.center?[output.center]:props.points;
  if(pins?.length)layers.push(new ScatterplotLayer({id:'anchor',data:pins,getPosition:p=>p,getRadius:9,radiusUnits:'pixels',
    filled:false,stroked:true,getLineColor:[225,92,12],lineWidthUnits:'pixels',getLineWidth:3}));
  return layers;
}
export const AnalysisCanvas=defineComponent({
  props:['base','output','op','selected','points','scope','remote'],emits:['position','view','ring'],
  setup(props,{emit}){
    const style=inject('choraPreviewMapStyle',null);
    const host=ref(null),failure=ref(''),controls={};
    let map,overlay,drawing,observer,ready=false;
    function draw(){if(ready)overlay.setProps({layers:scene(props,map)})}
    function view(){
      if(!ready)return;
      if(props.remote){
        const b=map.getBounds();
        emit('view',{bounds:[Math.max(-180,b.getWest()),Math.max(-90,b.getSouth()),Math.min(180,b.getEast()),Math.min(90,b.getNorth())],zoom:map.getZoom()});
      }
      draw();
    }
    function fit(){
      if(!ready)return;
      const box=new maplibregl.LngLatBounds();
      function extend(c){if(Array.isArray(c?.[0]))c.forEach(extend);else if(c)box.extend(c)}
      if(props.remote)extend(props.remote);
      else{
        props.base.forEach(r=>extend(r.geometry?.coordinates));
        props.output?.rows.forEach(r=>extend(r.geometry?.coordinates));
        extend(props.output?.range?.coordinates);
        if(box.isEmpty())props.scope.forEach(r=>extend(r.geometry?.coordinates));
      }
      if(!box.isEmpty())map.fitBounds(box,{padding:props.op==='style'?62:38,maxZoom:17,duration:0});
    }
    function start(){
      failure.value='';
      try{
        map=createMap(maplibregl,{container:host.value,style:style?.layers.length?style:baseStyle(true),boxZoom:false},fit);
        overlay=new MapLibreOverlay({interleaved:false,onError:()=>{failure.value='图层未能渲染，请检查图形环境和数据'}});
        map.addControl(overlay);
        map.on('load',()=>{
          ready=true;
          drawing=selectionDrawing(map,controls,ring=>emit('ring',ring),{showLegend:false});
          fit();view();host.value.dataset.ready='true';
        });
        map.on('moveend',view);
        map.on('click',e=>{
          if(!ready)return;
          const {x,y}=e.point;
          const hit=overlay.pickObject({x,y,radius:5});
          emit('position',{xy:e.lngLat.toArray(),id:hit?.object?.properties?.id,source:hit?.layer?.id});
        });
        observer=new ResizeObserver(()=>{map.resize();if(!props.remote)fit()});observer.observe(host.value);
      }catch(e){failure.value='地图初始化失败，请检查 WebGL 后重试'}
    }
    function stop(){ready=false;observer?.disconnect();map?.remove();map=null;drawing=null}
    onMounted(start);onBeforeUnmount(stop);
    watch(()=>[props.output,props.base,props.selected,props.points],draw);
    watch(()=>props.op,()=>{drawing?.restore(null);fit();view()},{flush:'post'});
    watch(()=>props.output,v=>{if(v&&(v.range||v.fit||props.op==='buffers'))fit()},{flush:'post'});
    watch(()=>props.scope,fit,{flush:'post'});
    function tool(key,text){return h('button',{type:'button',ref:e=>controls[key]=e},text)}
    return ()=>h('section',{class:'sa-chart mx-custom'},[
      h('div',{class:'sa-toolbar'},[
        h('button',{type:'button',onClick:fit},'定位范围'),
        h('button',{type:'button',onClick:()=>map?.zoomIn({duration:0})},'放大'),
        h('button',{type:'button',onClick:()=>map?.zoomOut({duration:0})},'缩小'),
        h('span',{class:'sa-toolbar',hidden:props.op!=='area'},[tool('box','矩形'),tool('polygon','绘制多边形'),tool('undo','撤销顶点'),tool('finish','完成'),tool('clear','清除范围'),h('span',{ref:e=>controls.status=e})])]),
      failure.value?h('p',{role:'alert'},[failure.value,h('button',{type:'button',onClick:()=>{stop();start()}},'重试')]):null,
      h('div',{class:'sa-map',ref:host,'aria-label':'空间分析地图'})]);
  }
});
