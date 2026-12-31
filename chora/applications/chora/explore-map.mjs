import {defineComponent,h,onMounted,onBeforeUnmount,ref,watch} from 'vue';
import * as ml from 'maplibre-gl';
import {baseStyle} from '../../src/base.mjs';

export const xy=p=>[p.longitude,p.latitude];
export const dot=(p,color,r=5,label='',id=p.id)=>({geometry:{type:'Point',coordinates:xy(p)},properties:{color,r,label,id}});
export const line=(points,color,width=2)=>({geometry:{type:'LineString',coordinates:points.map(xy)},properties:{color,width}});
export const cyan='#007f88',blue='#3564cf',orange='#d95b17',gray='#778595',violet='#8c47b0';
export const ExploreMap=defineComponent({props:['scene','pick','zoom','preview'],setup(p){
 const host=ref(),status=ref('加载地图…');
 let map,observer,last;
 function fit(full=false){
   map.resize();
   const bounds=new ml.LngLatBounds();
   for(const point of (full&&p.scene.all||p.scene.focus))bounds.extend(xy(point));
   if(!bounds.isEmpty())map.fitBounds(bounds,{padding:38,maxZoom:15,duration:0});
 }
 function draw(){
   if(!map?.getSource('explore'))return;
   map.getSource('explore').setData({type:'FeatureCollection',features:p.scene.shapes.map(f=>({...f,type:'Feature'}))});
   if(last!==p.scene.fit){last=p.scene.fit;fit()}
 }
 function ready(){
   map.addSource('explore',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
   const layer=(id,type,geometry,paint,layout={})=>map.addLayer({id,type,source:'explore',filter:['==',['geometry-type'],geometry],paint,layout});
   const color=['get','color'];
   layer('areas','fill','Polygon',{'fill-color':color,'fill-opacity':['coalesce',['get','alpha'],0.14],'fill-outline-color':color});
   layer('links','line','LineString',{'line-color':color,'line-width':['get','width'],'line-opacity':['coalesce',['get','lineAlpha'],0.73]});
   layer('pins','circle','Point',{'circle-color':color,'circle-radius':['get','r'],'circle-stroke-width':1,'circle-stroke-color':'#fff','circle-opacity':0.91});
   layer('tags','symbol','Point',{'text-color':'#142c49','text-halo-color':'white','text-halo-width':1.7},
    {'text-field':['get','label'],'text-size':12,'text-font':['sans-serif'],'text-offset':[0,1.25],'text-anchor':'top'});
   map.on('click','areas',e=>{
     if(map.queryRenderedFeatures(e.point,{layers:['pins']}).length)return;
     const id=e.features[0].properties.id;
     if(id)p.pick(id);
   });
   map.on('click','pins',e=>p.pick(e.features[0].properties.id));
   map.on('mouseenter','pins',()=>{map.getCanvas().style.cursor='pointer'});
   map.on('mouseleave','pins',()=>{map.getCanvas().style.cursor=''});
   map.on('zoomend',()=>p.zoom(map.getZoom()));
   status.value='';draw();
 }
 onMounted(()=>{
   try{
     map=new ml.Map({container:host.value,interactive:!p.preview,style:baseStyle(true),center:[110,32],zoom:3,renderWorldCopies:false,attributionControl:false});
     map.on('error',e=>{if(e.sourceId==='planet')status.value='底图资源异常，专题数据可单独查看'});
     map.once('style.load',ready);if(!p.preview)map.addControl(new ml.NavigationControl({showCompass:false}),'top-left');
     observer=new ResizeObserver(()=>{map.resize();if(last!==undefined)fit()});observer.observe(host.value);
   }catch{status.value='地图初始化失败，请检查 WebGL 后重新打开'}
 });
 watch(()=>p.scene,draw);
 onBeforeUnmount(()=>{observer?.disconnect();map?.remove()});
 return ()=>h('div',{class:'xp-frame'},[h('div',{class:'xp-map',ref:host}),!p.preview&&h('button',{class:'xp-reset',onClick:()=>fit(true)},'定位全图'),
   h('small',{class:'xp-source'},status.value||'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors')]);
}});
