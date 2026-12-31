import {flatPolygonFill} from './flat-fill.mjs';
import {directoryMap,overlayContext} from './map-surface.mjs';
import {h,ref,watch,onMounted,onBeforeUnmount} from 'vue';
import * as maplibregl from 'maplibre-gl';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {PathLayer,PolygonLayer,ScatterplotLayer,TextLayer} from '@deck.gl/layers';
import {createMap} from '../basemap.mjs';
import {baseStyle} from '../base.mjs';

// Limit the wait for background tiles after the business layer is ready.
// Edge cold runs took up to 2.4s from overlay to complete tiles. Never block on idle indefinitely.
const basemapGraceMs=3000;
const firstDrawTimeoutMs=15000;
const colors=[[0,133,125],[97,80,191],[217,106,20],[115,132,148]];
export function circle([x,y],meters){
 const a=meters/6371008.8,b=y*Math.PI/180;
 return Array.from({length:97},(_,i)=>{
   const t=2*Math.PI*i/96;
   const lat=Math.asin(Math.sin(b)*Math.cos(a)+Math.cos(b)*Math.sin(a)*Math.cos(t));
   return [x+Math.atan2(Math.sin(t)*Math.sin(a)*Math.cos(b),Math.cos(a)-Math.sin(b)*Math.sin(lat))*180/Math.PI,lat*180/Math.PI];
 });
}
function geometry({data,view,focus,choose}){
 const {q,shown,ids}=view;
 const sites=ids.map((i,k)=>({...data.options[i],color:colors[k]}));
 const rows=shown.map(r=>({...r,color:colors[r.hits.length===2?2:r.hits.length?ids.indexOf(r.hits[0]):3]}));
 const paths=[],links=[];
 const marks=rows.filter(r=>r.id===focus);
 const footprints=rows.filter(r=>r.ring.length>=3);
 const zones=data.unit==='m'?sites.map(s=>({...s,ring:circle(s.xy,q.limit)})):[];
 for(const row of rows)for(const [k,id] of ids.entries()){
   const a=row.options[id],selected=row.id===focus;
   if(!selected&&!row.hits.includes(id))continue;
   if(a.cost===null)continue;
   const color=sites[k].color;
   if(data.unit==='m'){
     if(selected)links.push({line:[a.xy,row.xy],color});
   }else if(a.line.length){
     if(a.line.length>1)paths.push({line:a.line,color,selected});
     if(selected)links.push({line:[a.xy,a.line[0]],color},{line:[a.line.at(-1),row.xy],color});
   }
 }
 const pts=[...sites,...rows].map(r=>r.xy).concat(zones.flatMap(z=>z.ring),paths.flatMap(p=>p.line));
 const onClick=({object})=>{if(object)choose(object.id)};
 const position=r=>r.xy;
 const layers=[
   new PolygonLayer({_subLayerProps:flatPolygonFill,id:'reach-areas',data:zones,getPolygon:r=>r.ring,getFillColor:r=>[...r.color,32],getLineColor:r=>r.color,lineWidthUnits:'pixels',getLineWidth:2}),
   new PolygonLayer({_subLayerProps:flatPolygonFill,id:'reach-land',data:footprints,getPolygon:r=>r.ring,getFillColor:r=>[...r.color,135],getLineColor:r=>r.color,lineWidthUnits:'pixels',getLineWidth:1,pickable:true,onClick}),
   new PathLayer({id:'reach-roads',data:paths.sort((a,b)=>Number(a.selected)-Number(b.selected)),getPath:r=>r.line,getColor:r=>[...r.color,r.selected?255:110],widthUnits:'pixels',getWidth:r=>r.selected?5:2.5}),
   new PathLayer({id:'reach-access',data:links,getPath:r=>r.line,getColor:[100,105,117],widthUnits:'pixels',getWidth:2}),
   new ScatterplotLayer({id:'reach-items',data:rows,getPosition:position,getFillColor:r=>r.color,getRadius:r=>r.id===focus?9:5,
     updateTriggers:{getRadius:focus},radiusUnits:'pixels',lineWidthUnits:'pixels',stroked:true,getLineWidth:1.5,getLineColor:[255,255,255],pickable:true,onClick}),
   new ScatterplotLayer({id:'reach-sites',data:sites,getPosition:position,getRadius:9,radiusUnits:'pixels',stroked:true,getLineWidth:3,lineWidthUnits:'pixels',getFillColor:[25,48,66],getLineColor:r=>r.color}),
   new TextLayer({id:'reach-text',data:[...sites,...marks],getPosition:position,getText:r=>r.name.slice(0,16),getColor:[18,44,66],getSize:14,fontFamily:'sans-serif',characterSet:'auto',getPixelOffset:[0,-23],background:true,getBackgroundColor:[255,255,255,230],backgroundPadding:[5,3,5,3]})
 ];
 return {layers,pts};
}
export const ReachMap=directoryMap({name:'ChoraReachMap',props:['data','view','focus','choose','state','registry'],setup(props){
 const graphics=overlayContext();
 const host=ref(),issue=ref(''),ready=ref(false);
 let map,overlay,waiting,bounds,deadline,grace;
 let tilesPainted=false,hasTiles=false;
 const state=props.state,id=state.p.layers[0].map;
 const viewport=ref(false);
 function capture(){
   if(issue.value)throw Error(issue.value);
   if(!ready.value||!hasTiles||!map.loaded()||!map.areTilesLoaded()||!overlay.getCanvas()?.clientWidth)return null;
   return {attribution:map.getContainer().querySelector('.maplibregl-ctrl-attrib-inner')?.textContent??''};
 }
 const runtime={
   ...(state.adapters.captureMap?{capture}:{}),
   camera:()=>({center:map.getCenter().toArray(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()}),
   selection:()=>null,autoFit:()=>true,viewport,
   sync:v=>map.jumpTo(v),stopView:()=>{viewport.value=false},
   clear:()=>props.choose(null),close:()=>props.choose(null),
   run:action=>{if(action==='fit')fit()},
   attachOverlay:attach=>attach(map),
   locate:(_,rows)=>{
     const source=state.p.sources[0],row=rows[0];
     if(row)map.jumpTo({center:[row[source.x],row[source.y]]});
   }
 };
 const fit=()=>{if(map&&bounds)map.fitBounds(bounds,{padding:48,maxZoom:16,duration:0})};
 function paint(reframe){
   if(!overlay)return;
   const {layers,pts}=geometry(props);
   bounds=pts.reduce((b,p)=>b.extend(p),new maplibregl.LngLatBounds());
   overlay.setProps({layers});
   if(reframe)fit();
 }
 function stopWaiting(){
   clearTimeout(deadline);
   clearTimeout(grace);
   map?.off('sourcedata',tileLoaded);
   map?.off('idle',checkTiles);
 }
 function reveal(){
   stopWaiting();
   if(map)ready.value=true;
 }
 function tileLoaded(event){
   if(event.tile?.state==='loaded')hasTiles=true;
 }
 function checkTiles(){
   // The initial empty style can report idle before the actual basemap is installed.
   if(!hasTiles||!map.areTilesLoaded())return;
   tilesPainted=true;
   if(grace!==undefined)reveal();
 }
 function firstDraw({gl}){
   if(!map||ready.value||grace!==undefined||issue.value)return;
   // Deck can render into the default 300 × 150 buffer before observing its host.
   const base=map.getCanvas();
   if(!base.width||!base.height||Math.abs(gl.canvas.width-base.width)>1||
      Math.abs(gl.canvas.height-base.height)>1)return;
   clearTimeout(deadline);
   if(tilesPainted)return reveal();
   grace=setTimeout(reveal,basemapGraceMs);
 }
 function layerFailure(){
   stopWaiting();
   issue.value='图层显示失败，请使用下方明细并刷新重试。';
 }
 function mountMap(){
   try{
     map=createMap(maplibregl,{container:host.value,
       ...(state.adapters.captureMap?{interactive:false,fadeDuration:0,canvasContextAttributes:{preserveDrawingBuffer:true}}:{}),
       style:baseStyle(true),center:props.data.options[0].xy,zoom:14,attributionControl:{compact:true}},fit,
       props.registry?{items:props.registry.items.filter(i=>!props.registry.paused?.includes(i.id)),edit:()=>false}:undefined);
     map.on('sourcedata',tileLoaded);
     map.on('idle',checkTiles);
     overlay=new MapLibreOverlay({interleaved:false,onDeviceInitialized:graphics.device,onWebGLInitialized:graphics.initialized,layers:[],onAfterRender:firstDraw,onError:layerFailure});
     // The overlay snapshots the camera in onAdd. Fit before it can draw any layer.
     paint(!props.resumeView);
     if(props.resumeView)map.jumpTo(props.resumeView.camera);
     deadline=setTimeout(layerFailure,firstDrawTimeoutMs);
     map.addControl(overlay);map.addControl(new maplibregl.NavigationControl({showCompass:false}));
     state.runtime.set(id,runtime);
   }catch{stopWaiting();issue.value='地图初始化失败，请检查浏览器图形支持后重试。'}
 }
 onMounted(()=>{
   const el=host.value;
   if(el.clientWidth&&el.clientHeight)return mountMap();
   waiting=new ResizeObserver(()=>{
     if(!host.value||!el.clientWidth||!el.clientHeight)return;
     waiting.disconnect();
     mountMap();
   });
   waiting.observe(el);
 });
 watch(()=>props.view,()=>paint(true));
 watch(()=>props.focus,()=>paint(false));
 onBeforeUnmount(()=>{if(state.runtime.get(id)===runtime)state.runtime.delete(id);waiting?.disconnect();stopWaiting();graphics.dispose(map,overlay);overlay=null;map=null});
 return ()=>h('div',{class:'rx-map'},[
   h('div',{ref:host,style:{position:'absolute',inset:0,visibility:ready.value?'visible':'hidden'}}),
   issue.value?h('div',{role:'alert'},issue.value):
     ready.value?null:h('div',{role:'status',style:'position:absolute;inset:0;display:grid;place-items:center'},'正在绘制地图…')
 ]);
}});
