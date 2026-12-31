import {createApp,h,provide,markRaw} from 'vue';
import {Composer} from '../../src/multi/page.mjs';
import {chartStyle} from './basemap.mjs';
import {choraPlan,dataset} from './plan.mjs';
import {addProtocol} from 'maplibre-gl';

const {frames,tiles,meshes,attribution}=window.choraArchive;
const bytes=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0)).buffer;
function geometry({indices,...attributes}){
  return {indices:new Uint16Array(bytes(indices)),attributes:Object.fromEntries(Object.entries(attributes)
    .map(([key,value])=>[key,{size:3,value:new Float32Array(bytes(value))}]))};
}
async function worldTile(){
  const img=new Image();
  img.src='./earth.jpg';
  await img.decode();
  const canvas=document.createElement('canvas'),size=2048;
  canvas.height=canvas.width=size;
  const ctx=canvas.getContext('2d');
  for(let y=0;y<size;y++){
    const lat=Math.atan(Math.sinh(Math.PI*(1-2*y/size)));
    ctx.drawImage(img,0,(0.5-lat/Math.PI)*img.height,img.width,1,0,y,size,1);
  }
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob.arrayBuffer()):reject(Error('全球底图编码失败')),'image/jpeg',0.94));
}
const style=chartStyle(tiles);
let world;
addProtocol('aisworld',async()=>({data:(await (world??=worldTile())).slice(0)}));
style.sources.world={type:'raster',tiles:['aisworld://tiles/{z}/{x}/{y}'],tileSize:512,maxzoom:0,
  attribution:'NASA · OpenFreeMap / © OpenStreetMap contributors · <a href="'+attribution.url+'">Fintraffic</a> · <a href="'+attribution.licenseUrl+'">CC BY 4.0</a>'};
style.layers.splice(1,0,{id:'world',type:'raster',source:'world',maxzoom:5});
for(const layer of style.layers.slice(2))layer.minzoom=Math.max(4,layer.minzoom??0);
for(const layer of style.layers){
  const color={landcover:'#42756b',park:'#315e56',landuse:'#29495c',water:'#0e334c'};
  if(layer.id.startsWith('area'))layer.paint['fill-color']='#325467';
  if(color[layer['source-layer']])layer.paint['fill-color']=color[layer['source-layer']];
  if(layer['source-layer']==='water')layer.paint['fill-outline-color']='#579ca6';
  if(layer['source-layer']==='transportation')layer.paint['line-color']='#5b7d8b';
  if(layer.type==='symbol')Object.assign(layer.paint,{'text-color':'#d6edf2','text-halo-color':'#183f50'});
}
const plan=choraPlan();
plan.layers[0].labelColor='#edfaff';
plan.layers[0].size=4;
plan.title='芬兰湾 · AIS 船舶回放';
plan.nodes=plan.nodes.slice(0,3);
plan.maps[0].center=[24.981,60.159];
plan.maps[0].zoom=13.2;
const initial=Math.floor(frames.length/2);
const archive=frames.map(f=>({time:f.time,rows:dataset(f.rows).ais.rows}));
const snapshot=dataset(frames[initial].rows);
const preferred=archive[initial].rows.filter(r=>r.category==='客船'&&Math.abs(r.lon-plan.maps[0].center[0])<0.015&&Math.abs(r.lat-plan.maps[0].center[1])<0.008)
  .sort((a,b)=>b.sog-a.sog)[0]?.mmsi;
const adapters={openInEditor:true,externalRefresh:true,aisReplay:{source:'ais',frames:archive,preferred,initial,globe:true,
  meshes:{cargo:geometry(meshes.cargo),ferry:geometry(meshes.ferry)}}};
createApp({setup(){
  provide('choraPreviewMapStyle',markRaw(style));
  return ()=>h(Composer,{plan,snapshot,adapters});
}}).mount('#app');
