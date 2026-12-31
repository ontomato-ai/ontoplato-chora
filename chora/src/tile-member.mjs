import {baseStyle} from './base.mjs';
import {createMap} from './basemap.mjs';
import {defineComponent,h,inject,onBeforeUnmount,onMounted,ref,watch} from 'vue';
import {useMember} from '@ontomato/sdk/panel';
import {VectorTileLayer} from '@deck.gl/carto';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {MVTLoader} from '@loaders.gl/mvt';
import * as maplibregl from 'maplibre-gl';
import {styleColors} from './style-values.mjs';

export function tileMap(container,source,update){
  if(typeof source!=='string'||!/^[a-z][a-z0-9-]{0,63}$/.test(source))throw Error('请绑定已授权的瓦片源名称');
  // Only the explicitly synthetic source can use the local demo service.
  const local=source==='sample'&&location.origin==='http://127.0.0.1:3000';
  const root=(local?'http://127.0.0.1:4878':location.origin)+'/chora-tiles/'+source;
  const transport={redirect:'error',credentials:local?'omit':'same-origin',referrerPolicy:'no-referrer'};
  const camera=source==='sample'?{center:[116.32,39.98],zoom:11.7}:{center:[0,0],zoom:0};
  const style=baseStyle(true);
  const map=createMap(maplibregl,{container,style,...camera},()=>map.jumpTo(camera));
  const overlay=new MapLibreOverlay({interleaved:false,getTooltip:({object})=>object?'对象 '+object.properties.count+' · 合计 '+object.properties.total:null});
  map.addControl(overlay);map.addControl(new maplibregl.NavigationControl());
  let current;
  async function summary(){
    current?.abort();const controller=current=new AbortController();
    const bounds=map.getBounds(),bbox=[Math.max(-180,bounds.getWest()),Math.max(-85.05112878,bounds.getSouth()),Math.min(180,bounds.getEast()),Math.min(85.05112878,bounds.getNorth())];
    update('正在查询当前视野');
    try{
      const res=await fetch(root+'/summary?bbox='+bbox.join(','),{...transport,signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
      if(!res.ok)throw Error('summary');
      const {count,total}=await res.json();
      if(!Number.isSafeInteger(count)||!Number.isFinite(total))throw Error('invalid summary');
      if(!controller.signal.aborted)update('视野内 '+count+' 个对象 · 指标合计 '+total);
    }catch{if(!controller.signal.aborted)update('空间查询失败，请核对同源服务与访问权限')}
  }
  function paint(palette){
    const colors=styleColors(palette??'Sunset',5).map(c=>c.slice(1).match(/../g).map(v=>parseInt(v,16)));
    overlay.setProps({layers:[new VectorTileLayer({id:'spatial-objects',pickable:true,
      data:{tiles:[root+'/{z}/{x}/{y}.mvt?formatTiles=mvt'],minzoom:0,maxzoom:18},
      fetch:async(url,{signal})=>{
        const response=await fetch(url,{...transport,signal:AbortSignal.any([signal??new AbortController().signal,AbortSignal.timeout(10000)])});
        if(!response.ok)throw Error('tile');
        return MVTLoader.parse(await response.arrayBuffer(),{mvt:{coordinates:'local',shape:'binary'}});
      },
      onTileError:()=>update('动态瓦片读取失败，请检查数据源'),
      pointRadiusUnits:'pixels',getPointRadius:f=>Math.min(14,3+Math.log2(f.properties.count)),
      getFillColor:f=>colors[Math.min(4,Math.floor(Math.log10(f.properties.count)*1.5))],
      updateTriggers:{getFillColor:palette}})]});
  }
  map.on('moveend',summary);map.once('load',summary);
  const resize=new ResizeObserver(()=>map.resize());resize.observe(container);
  return {paint,remove(){resize.disconnect();current?.abort();map.remove()}};
}
export const ChoraTileMap=defineComponent({name:'ChoraTileMap',setup(){
  const member=useMember(),host=ref(null),status=ref('正在读取瓦片');
  const stylesheet=inject('choraTileStylesheet',null);
  let view;
  function draw(){
    try{view?.paint(member.inputs.value.palette)}catch{status.value='瓦片色板无效'}
  }
  onMounted(()=>{
    try{view=tileMap(host.value,member.projection.config.source,v=>status.value=v);draw()}
    catch{status.value='无法打开瓦片地图，请检查数据源名称和 WebGL'}
  });
  watch(()=>member.inputs.value.palette,draw);onBeforeUnmount(()=>view?.remove());
  return ()=>h('section',[h('link',{rel:'stylesheet',href:stylesheet??new URL('./site/libre.css',import.meta.url).href}),
    h('div',{ref:host,style:{height:'440px'}}),h('output',{role:'status'},status.value)]);
}});
