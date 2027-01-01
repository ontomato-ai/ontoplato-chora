import {globalStyle} from '../../src/base.mjs';
import {readRegion,useRegion} from '../../src/detail-cache.mjs';
import {defineComponent,h,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import * as libre from 'maplibre-gl';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {PathLayer,ScatterplotLayer} from '@deck.gl/layers';
import {SimpleMeshLayer} from '@deck.gl/mesh-layers';
import {registerOverview} from '../../src/base-overview.mjs';
import {renderProfile,modelKind} from '../../src/multi/globe/mobile-profile.mjs';
import {mobileModels} from '../../src/multi/globe/mobility.mjs';
import {fleet} from '../../src/multi/globe/fleet.mjs';
import {transportMesh} from '../../src/multi/globe/transport-mesh.mjs';
import {WaterlineLayer} from '../../src/multi/globe/optics.mjs';
import {viewGroups} from './reading-widgets.mjs';

function overview(camera){
 if(!camera)return {center:[0,0],zoom:1};
 return {center:[camera.x*360-180,Math.atan(Math.sinh(Math.PI*(1-2*camera.y)))*180/Math.PI],
   zoom:Math.max(0,Math.log2(camera.scale/512)-.5)};
}
function style(){
 const maxzoom=registerOverview(libre);
 if(maxzoom==null)throw Error('缺少概览底图');
 const sea='#103951';
 return {version:8,sources:{earth:{type:'vector',tiles:['choraoverview://world/{z}/{x}/{y}'],maxzoom}},
   layers:[{id:'sea',type:'background',paint:{'background-color':sea}},
     ...['land','lakes'].map(id=>({id,type:'fill',source:'earth','source-layer':id,
       paint:{'fill-color':id==='land'?'#426760':sea,'fill-outline-color':'#72ada9'}}))]};
}
const position=d=>d.position;
function shapes(id,points,profile,z){
 const layers=[],batches=new Map(),dots=[];
 const mobile=mobileModels[profile?.model];
 for(const d of points){
   const kind=profile&&z>=9&&!d.group&&modelKind(d,profile);
   const mesh=kind&&(mobile?transportMesh(kind):fleet()?.[kind]);
   if(!mesh){dots.push(d);continue}
   if(!batches.has(kind))batches.set(kind,{data:[],mesh});
   batches.get(kind).data.push(d);
 }
 if(dots.length)layers.push(new ScatterplotLayer({id:id+'-points',data:dots,getPosition:position,pickable:true,
   radiusUnits:'pixels',getRadius:d=>d.group?10:5,getFillColor:d=>d.group?[126,166,255]:[43,223,218],
   stroked:true,getLineColor:[229,250,255],lineWidthUnits:'pixels',getLineWidth:1}));
 for(const [kind,{mesh,data}] of batches){
   const Model=mobile?SimpleMeshLayer:WaterlineLayer;
   layers.push(new Model({id:id+'-model-'+kind,data,mesh,getPosition:position,pickable:true,
     getOrientation:d=>[0,(mobile?90:-90)-d.heading,0],getColor:[255,255,255],
     sizeScale:mobile?Math.max(1,mobile.scale*2**Math.min(1,mobile.zoom-z)):Math.max(1,2**(12-z)),
     material:{ambient:.75,diffuse:.6,shininess:25}}));
 }
 return layers;
}
function frame(p,z,grouped){
 const layers=[],chosen=[];
 const path=p.cursor<0?p.samples:p.samples.slice(0,p.cursor+1);
 const fix=path.at(-1);
 if(path.length>1)layers.push(new PathLayer({id:'reader-route',data:[path.map(r=>[r[1],r[2],r[5]??0])],getPath:d=>d,
   widthUnits:'pixels',getWidth:4,getColor:[255,190,57]}));
 for(const {layer,points,source} of p.groups){
   const profile=renderProfile(source,(p.all.find(g=>g.layer.id===layer.id)?.points??points).map(pt=>pt.row));
   const visible=grouped(layer,points,z,p.selected?.row).map(pt=>{
     const active=!!pt.row&&pt.row===p.selected?.row;
     const d={source,row:pt.row,group:pt.group,position:active&&fix?[fix[1],fix[2],fix[5]??0]:pt.position??pt.geometry.coordinates,
       heading:(active?fix?.[3]:null)??pt.row?.[layer.bearing]??0};
     if(active)chosen.push(d);
     return d;
   });
   layers.push(...shapes(layer.id,visible,profile,z));
 }
 if(chosen.length)layers.push(new ScatterplotLayer({id:'reader-selection',data:chosen,getPosition:position,
   radiusUnits:'pixels',getRadius:29,filled:false,stroked:true,getLineColor:[255,195,71],getLineWidth:2,lineWidthUnits:'pixels'}));
 return layers;
}

// Owned by the guarded reader. No independent data requests, playback clock or storage.
export const MobileView=defineComponent({
 props:['all','groups','samples','cursor','selected','pick','camera','remember','view','fail'],
 setup(p){
   const host=ref(),grouped=viewGroups(),status=ref('正在加载三维');
   let map,overlay,observer,deadline,disposed=false,region,epoch=0;
   const file=ref(),detail=ref(''),warning=ref('');
   function base(){
     epoch++;
     map.setStyle(style());region?.dispose();region=undefined;detail.value='';
   }
   async function loadFile(event){
     const input=event.target,blob=input.files?.[0];
     input.value='';
     if(!blob)return;
     const token=++epoch;
     warning.value='正在校验离线包';
     try{
       const pack=await readRegion(blob);
       if(token!==epoch||disposed)return;
       const next=useRegion(libre,pack),local=globalStyle(true);
       local.sources.planet=next.source;
       local.layers=local.layers.filter(l=>l.type!=='symbol');
       try{map.setStyle(local)}catch(error){next.dispose();throw error}
       region?.dispose();region=next;
       detail.value=region.message(map);warning.value='';
       if(detail.value.startsWith('超出'))region.focus(map);
     }catch{
       if(token===epoch&&!disposed)warning.value='离线包不可用，请核对范围或重新准备';
     }
   }
   function focus(){
     const group=p.groups.find(g=>g.source.id===p.selected?.source.id);
     const pt=group?.points.find(d=>d.row===p.selected.row);
     const profile=group&&renderProfile(group.source,group.points.map(d=>d.row));
     const fix=p.samples.at(p.cursor);
     return pt?{center:fix?.slice(1,3)??pt.geometry.coordinates,zoom:mobileModels[profile?.model]?.zoom??16.25}:overview(p.camera);
   }
   function fail(){if(!disposed)p.fail()}
   function render(){
     if(!overlay||disposed)return;
     try{
       const layers=frame(p,map.getZoom(),grouped);
       overlay.setProps({layers});
       status.value=layers.some(l=>l.id.includes('-model-'))?'三维模型 · 示意':'三维点位';
     }catch{fail()}
   }
   function moved(){
     if(region)detail.value=region.message(map);
     p.remember({center:map.getCenter().toArray(),pitch:map.getPitch(),bearing:map.getBearing(),zoom:map.getZoom()});
     render();
   }
   function click({object:d}){
     if(d?.group)map.jumpTo({center:d.position,zoom:map.getZoom()+2});
     else if(d)p.pick(d.source,d.row);
   }
   onMounted(()=>{
     try{
       map=new libre.Map({container:host.value,style:style(),attributionControl:false,pitch:54,bearing:25,...(p.view??focus())});
       observer=new ResizeObserver(()=>map.resize());observer.observe(host.value);
       deadline=setTimeout(fail,15000);
       map.on('error',()=>{
         if(disposed)return;
         if(!region)return fail();
         base();warning.value='详细底图不可用，已恢复概览';
       });
       map.once('load',()=>{
         if(disposed)return;
         try{
           overlay=new MapLibreOverlay({interleaved:false,onClick:click,onError:fail,onAfterRender:()=>clearTimeout(deadline),layers:[]});
           map.addControl(overlay);map.on('moveend',moved);moved();
         }catch{fail()}
       });
     }catch{fail()}
   });
   watch(()=>[p.groups,p.cursor,p.selected],render);
   onBeforeUnmount(()=>{disposed=true;clearTimeout(deadline);observer?.disconnect();map?.remove();region?.dispose()});
   const button=(text,onClick)=>h('button',{type:'button',onClick},text);
   return ()=>h('div',{style:{position:'absolute',inset:0}},[
     h('div',{ref:host,style:{position:'absolute',inset:0},'aria-label':'三维地图'}),
     h('input',{type:'file',accept:'.chora',hidden:true,ref:file,onChange:loadFile}),
     h('nav',[button('离线包',()=>file.value.click()),region&&button('退出离线',base),button('放大',()=>map.zoomIn()),button('缩小',()=>map.zoomOut()),
       p.selected&&button('定位',()=>map.jumpTo(focus())),button('全览',()=>map.jumpTo(overview(p.camera)))]),
     h('small',{style:{maxWidth:'88%'}},[warning.value||status.value,detail.value?
       ' · '+detail.value+' · OpenFreeMap · OpenMapTiles · © OpenStreetMap contributors':' · Natural Earth'])
   ]);
 }
});
