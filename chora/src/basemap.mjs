import {atlasControl} from './atlas-control.mjs';
import {regionButtons} from './detail-cache.mjs';
import {registerOverview,mountOverview} from './base-overview.mjs';
import {registerArchives} from './tile-endpoint.mjs';
import {registerAmap} from './amap.mjs';
import {providers,customStyle} from './basemap-provider.mjs';
import {globalStyle,worldView} from './base.mjs';
import {t} from './locale.mjs';

const timeoutMs=15000;
const choices=providers();
const onlineId='planet';
export function recolor(map,light){
  for(const layer of globalStyle(light).layers){
    if(!map.getLayer(layer.id))continue;
    for(const [name,value] of Object.entries(layer.paint))map.setPaintProperty(layer.id,name,value);
  }
}
function control(map,restore,change,choices,setup){
  const root=document.createElement('div'),bar=document.createElement('div');
  root.className='maplibregl-ctrl map-scope';
  root.style.cssText='font:12px/1.5 system-ui;color:#163641;max-width:calc(100vw - 24px)';
  bar.style.cssText='display:flex;background:white;box-shadow:0 1px 5px #0003;border-radius:6px;overflow:hidden';
  const status=document.createElement('div');
  status.setAttribute('role','status');
  status.style.cssText='background:#fff8e2;border-radius:4px;padding:3px 6px;max-width:218px;margin-bottom:4px';
  const select=document.createElement('select');
  select.setAttribute('aria-label',t('瓦片供应商','Tile provider'));
  for(const [id,provider] of choices)select.add(new Option(provider.name,id));
  const css='font:inherit;background:white;color:inherit;min-height:30px;width:auto;margin:0;padding:0 6px;border:0;border-radius:0;cursor:pointer';
  select.style.cssText=css;
  select.disabled=true;
  select.onchange=()=>change(select.value);
  if(choices.size>1)bar.append(select);
  function button(label,action){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.style.cssText=css+';border-left:1px solid #e3e9ed';
    b.onclick=action;bar.append(b);return b;
  }
  const fit=bounds=>map.fitBounds(bounds,{padding:10,duration:0,pitch:0,bearing:0});
  const retry=button(t('重试','Retry'),()=>change(select.value));
  retry.hidden=true;
  setup(root,button);
  button(t('全球','World'),()=>fit(worldView));
  button(t('数据','Data'),restore);
  root.append(status,bar);
  for(const event of ['click','dblclick','mousedown','touchstart','wheel'])root.addEventListener(event,e=>e.stopPropagation());
  // Narrow maps show expanded attribution until the user pans. Keep both controls reachable.
  const attribution=map.getContainer().querySelector('.maplibregl-ctrl-bottom-right');
  const avoidOverlap=new ResizeObserver(()=>{
    const covers=attribution.offsetWidth+root.offsetWidth+24>map.getContainer().clientWidth;
    root.style.marginBottom=(10+(covers?attribution.offsetHeight:0))+'px';
  });
  if(attribution){avoidOverlap.observe(attribution);avoidOverlap.observe(root);avoidOverlap.observe(map.getContainer())}
  map.addControl({onAdd:()=>root,onRemove:()=>{avoidOverlap.disconnect();root.remove()}},'bottom-left');
  return (id,message='',error=false)=>{
    retry.hidden=!error;
    select.disabled=false;select.value=id;status.textContent=message;status.hidden=!message;
  };
}

// Only replace basemap layers. Data sources, drawing state, camera and filters survive a switch.
function replaceBase(map,previous,style){
  map.fire('beforebasemapchange');
  const ids=new Set(previous.layers.map(layer=>layer.id));
  const before=map.getStyle().layers.find(layer=>!ids.has(layer.id))?.id;
  for(const id of [...ids].reverse())if(map.getLayer(id))map.removeLayer(id);
  for(const id of Object.keys(previous.sources))if(map.getSource(id))map.removeSource(id);
  for(const [id,source] of Object.entries(style.sources))map.addSource(id,source);
  for(const layer of style.layers)map.addLayer(layer,before);
  map.fire('basemapchange');
}

function bindSources(map,initial,base,restore,settings,zoom,lib,store,manage){
  const choices=providers();
  if(settings){
    choices.set('none',{name:'无底图'});
    for(const item of settings.items??[])choices.set(item.id,item);
  }
  let overview,localReady=false,remoteReady=false,complete=false;
  let current=initial,active,timer,request,failed=false;
  let resetRegion,offline,atlas,coarse=false;
  const belowRange=()=>active===onlineId&&!!atlas?.()&&map.getZoom()<atlas().minzoom;
  map.on('zoomend',()=>{if(loaded&&coarse!==belowRange())change(desired)});
  const setup=(root,button)=>{
    if(zoom==null||!lib)return;
    let local;
    const advanced=store?.scope&&atlasControl(map,lib,root,button,store,source=>{
      local=source;
      if(loaded)change(desired);
    },manage);
    const controls=manage?advanced||button:()=>document.createElement('button');
    resetRegion=regionButtons(map,lib,root,controls,source=>{
      offline=source;
      if(loaded)change(desired);
    },store,()=>!local&&active===onlineId);
    atlas=()=>local;
  };
  function select(id){
    resetRegion?.();offline=null;
    if(settings?.edit?.())settings.select(id);
    desired=id;change(id);
  }
  const update=control(map,restore,select,choices,setup);
  let loaded=false,desired=settings?.id??onlineId;
  map.on('chora-provider',e=>{if(e.id!==desired){resetRegion?.();offline=null;desired=e.id;if(loaded)change(desired)}});
  function failure(){
    clearTimeout(timer);
    request?.abort();
    if(!failed&&!offline&&active===onlineId){
      failed=true;resetRegion?.network?.(false);
    }
    failed=true;
    overview?.show(false);
    if(overview&&localReady){
      update(active,t('离线概览 · 详细底图暂不可用','Overview only · Detail unavailable'),true);
      return;
    }
    update(active,t('底图加载失败，业务数据已保留。','Basemap unavailable. Data retained.'),true);
  }
  async function change(id){
    if(!offline)resetRegion?.network?.(true);
    clearTimeout(timer);
    request?.abort();
    request=new AbortController();
    const {signal}=request;
    active=id;failed=false;
    update(id,t('正在加载底图…','Loading basemap…'));
    timer=setTimeout(failure,timeoutMs);
    try{
      if(!choices.has(id))throw Error('底图未登记');
      const selected=id===onlineId?atlas?.()??offline:null;
      const next=selected?{...base,sources:{planet:selected}}:id==='none'?initial:id===onlineId?base:await customStyle(choices.get(id),base,signal);
      if(signal.aborted)return;
      const previous=current;
      current=next;
      overview?.remove();overview=null;localReady=false;remoteReady=false;complete=false;
      replaceBase(map,previous,next);
      coarse=belowRange();
      if((!selected||coarse)&&id===onlineId&&zoom!=null&&next.sources.planet&&map.getLayer('park')){
        try{
          overview=mountOverview(map,zoom);
          if(coarse){clearTimeout(timer);update(id,t('概览 · 放大查看区域细节','Zoom in for local detail'))}
        }
        catch{update(id,t('概览不可用，正在加载详细底图…','Loading detailed map without overview…'))}
      }
      if(!Object.keys(next.sources).length){clearTimeout(timer);update(id)}
    }catch{if(!signal.aborted)failure()}
  }
  map.on('error',event=>{
    if(overview&&event.sourceId===overview.source){
      overview.remove();overview=null;
      if(failed)failure();
      return;
    }
    if(Object.hasOwn(current.sources,event.sourceId))failure();
  });
  map.on('sourcedata',event=>{
    if(overview&&event.sourceId===overview.source&&event.tile?.state==='loaded'&&!localReady){
      localReady=true;
      const layer=overview;
      map.once('render',()=>{
        if(layer!==overview||coarse||complete&&!failed)return;
        layer.painted();
        if(failed)failure();
        else update(active,t('概览 · 正在加载详细底图…','Overview · Loading detail…'));
      });
    }
    if(coarse||failed||!Object.hasOwn(current.sources,event.sourceId))return;
    if(event.tile?.state==='loaded')remoteReady=true;
    if(!remoteReady||overview&&!map.isSourceLoaded(event.sourceId))return;
    complete=true;clearTimeout(timer);overview?.show(true);update(active);
  });
  map.on('remove',()=>{clearTimeout(timer);request?.abort()});
  map.once('load',()=>{loaded=true;change(desired)});
}

export function createMap(lib,{style,regions,manageRegions=true,...options},restore,settings){
  // The first frame and business layers must never wait for a network service.
  registerAmap(lib);
  if(settings?.items?.some(i=>i.kind==='pmtiles'))registerArchives(lib);
  const initial={version:8,sources:{},layers:[style.layers[0]]};
  const map=new lib.Map({center:[0,0],zoom:0,minZoom:0,maxZoom:18,renderWorldCopies:false,...options,
    style:initial,transformRequest:url=>({url,referrerPolicy:'no-referrer'})});
  if(!options.center)map.fitBounds(worldView,{duration:0,padding:10});
  if(Object.keys(style.sources).length)bindSources(map,initial,style,restore,settings,registerOverview(lib),options.interactive===false?null:lib,regions?.(),manageRegions);
  return map;
}
