import {installSatellite} from './globe/satellite.mjs';
import {editorGlobe} from './globe/editor.mjs';
import {directoryMap,overlayContext} from './map-surface.mjs';
import {previewFrame} from './preview-frame.mjs';
import {quickMap} from '../analysis/quick-map.mjs';
import {noteField,notePoints,renderNotes} from './value-notes.mjs';
import {popupPosition} from './popup-position.mjs';
import {displayConditions} from './condition-groups.mjs';
import {symbols} from './criteria.mjs';
import {compareRows,numberText} from './attention.mjs';
import {computed,h,inject,onBeforeUnmount,onMounted,ref,shallowRef,watch} from 'vue';
import {arcClock,arcFrames} from './arc-clock.mjs';
import {metricRange,gradients} from './metric-focus.mjs';
import * as maplibregl from 'maplibre-gl';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {createMap} from '../basemap.mjs';
import {baseStyle,basePainter,worldView} from '../base.mjs';
import {selectionDrawing} from '../selection-drawing.mjs';
import {InfoView,infoPreferences} from '../info-card.mjs';
import {featureCards} from '../info-card-data.mjs';
import {beijingTime} from '../beijing-time.mjs';
import {metricTitle} from '../metric-title.mjs';
import {columnFor,itemLabel} from '../business-labels.mjs';
import {paints} from '../map-display.mjs';
import {insideBand} from './distance-band.mjs';
import {layerSource} from './features.mjs';
import {byId,plain,sourceOf,tiles,shape} from './model.mjs';
import {contextKey} from './state.mjs';
import {cluster} from './features.mjs';
import {detailZoom,overviewZoom} from './motion.mjs';
import {drawLayer,maskLayer} from './render.mjs';
import {frameColumns,envelope} from './column-frame.mjs';
import {columnDimensions} from '../style-values.mjs';

function cardFor(layer,item,source,unavailable,caption={}){
  const row=item.row,entries=Object.keys(row).filter(k=>typeof row[k]!=='object'||row[k]===null);
  const labels={name:'名称',count:'对象数量',group:'聚合单元',value:'统计值',
    ...(!item.group&&source.display?.labels)};
  const metric={rows:[row],columns:entries.map(key=>columnFor(item.group?null:source,{key,label:labels[key]??key}))};
  const device=item.group?'group':source.key;
  const config=item.group?{device}:{...layer,device};
  const card=featureCards(metric,config).get(String(row[device]));
  if(!card)throw Error('信息卡缺少对象标识');
  const add=(key,category,value)=>card.items.push({key,category,value});
  if(unavailable)add('reports','关联统计','不可用');
  else if(layer.summary){
    const s=item.stats,fields=layer.summary;
    add('reports',caption.count??'关联记录',(s?.count??0)+' 条');
    if(fields.unique)add('orders',caption.unique??'去重数量',(s?.orders.size??0)+(caption.unit??' 项'));
    if(fields.time)add('time',caption.time??'最近时间',beijingTime(s?.latest?.[fields.time])?.slice(0,16)??caption.empty??'暂无记录');
    if(fields.note)add('note',caption.note??'说明',s?.latest?.[fields.note]??'—');
  }
  if(layer.type==='Choropleth'&&layer.infoFields&&!card.items.some(i=>i.key==='value'||i.key==='count'&&row.count===item.value&&!layer.measure))add('total','统计值',String(item.value));
  if(item.group&&item.ids.length)add('ids','关联对象',item.ids.slice(0,8).join('、')+(item.ids.length>8?' …':''));
  return card;
}
// Measure the visible column silhouettes in CSS pixels before taking the screenshot.
const captureTopMargin=14;
const captureZoomStep=0.3;
const captureZoomRetries=5;

function walk(c,add){if(Array.isArray(c[0]))c.forEach(p=>walk(p,add));else add(c)}
function initializationError(error){
  return /webgl|context loss/i.test(error.message)
    ?'浏览器无法启动地图图形渲染（WebGL）。请关闭并重新打开浏览器后重试。'
    :'地图初始化失败 · '+error.message;
}

export const MapCanvas=directoryMap({props:['spec','overlay','toolbar'],setup(props){
  const state=inject(contextKey),{p,rendered,warnings}=state,spec=props.spec;
  const navigate=inject('analysisOpenObject',null);
  function objectAction({layer,item}){
    if(!navigate||item.group||tiles(layer.type))return;
    const source=byId(p.sources,layer.source);
    const key=source?.key;
    if(!key||!Object.hasOwn(item.row,key))return;
    const type=source.kind==='ontology'?source.type:state.snapshot?.[source.id]?.columns.find(c=>c.key===key)?.objectType;
    const id=item.row[key];
    if(typeof type!=='string'||!/^[A-Za-z_][\w.:-]{0,127}$/.test(type)||
       !(typeof id==='string'||Number.isSafeInteger(id))||!String(id).trim()||
       String(id).length>256||/[~\u0000-\u001f]/.test(String(id)))return;
    return ()=>navigate(type,String(id));
  }
  const preview=inject('choraPreviewMapStyle',null),host=ref(null),controls={},viewport=ref(false);
  const captureMap=state.adapters.captureMap===true;
  const pending=ref((!!state.adapters.readOnly||!!props.resumeView)&&!captureMap&&!state.adapters.layoutPreview&&!state.adapters.previewFrames);
  const graphics=overlayContext();
  let stopPreview;
  const drawingState=shallowRef({mode:null,count:0});
  const card=shallowRef(null),repaint=ref(0),error=ref('');
  const stack=computed(()=>(state.layers?.value??p.layers).filter(l=>l.map===spec.id&&l.visible!==false));
  let captureColumnZoom,captureZoomAttempts=0;
  const active=computed(()=>stack.value.filter(l=>{
    const zoom=(l.type==='Column'?captureColumnZoom:undefined)??state.zoom[spec.id]??spec.zoom??10;
    return zoom>=(l.minZoom??0)&&zoom<=(l.maxZoom??24);
  }));
  const cameras=state.adapters.openingCameras;
  const locating=ref(false);
  let autoFit=true,baseTileReady=false,deckPainted=false;
  let map,overlay,observer,drawing,stop,hoverFrame,overlayStart,baseLayers=[],live=false;
  const quick=quickMap(state,active,drawingState,hit=>{
    const pick=state.pickFor(spec.id);
    if(hit&&pick?.owner===hit.layer.id&&pick.values?.length===1&&pick.values[0]===hit.item.key)dismiss();
    else close();
  },()=>map);
  watch(quick.layers,()=>{if(live)animate()});
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  const earth=editorGlobe(state,spec,active,()=>map,()=>{autoFit=false},()=>{if(live)update()},motion);
  const scope=()=>byId(p.sources,spec.source)??p.sources.find(s=>s.x&&s.y)??p.sources.find(s=>s.geometry);
  function spatial(kind,ring){
    const s=scope(),id=spec.id+':'+kind;
    if(!s&&ring){error.value='请先绑定空间字段';return}
    state.set(id,ring?{owner:spec.id,source:s.id,kind,geometry:{type:'Polygon',coordinates:[ring]},label:kind==='view'?'当前视野':'地图圈选'}:null);
    card.value=null;
  }
  function updateView(){
    if(!viewport.value){spatial('view',null);return}
    const {clientWidth:w,clientHeight:h}=host.value;
    spatial('view',[[0,0],[w,0],[w,h],[0,h],[0,0]].map(c=>map.unproject(c).toArray()));
  }
  function recordZoom(){
    const zoom=map.getZoom();
    state.zoom[spec.id]=zoom;
    host.value.dataset.zoom=String(zoom);
  }
  function captureBounds(){
    if(p.nodes.some(n=>n.config?.viewport||n.config?.history))state.bounds.set(spec.id,map.getBounds().toArray().flat());
  }
  function finishMove(){
    captureBounds();
    if(noteLayers.value.length)repaint.value++;
    if(viewport.value)updateView();
    if(live&&active.value.some(l=>l.label||l.voyage||l.type==='Cluster'))update();
  }
  function fit(manual=false){
    const bounds=new maplibregl.LngLatBounds();
    // Automatic fitting must not depend on which synchronized canvas loads last.
    const group=!manual&&spec.syncGroup?p.maps.filter(m=>m.syncGroup===spec.syncGroup):null;
    const layers=group?p.layers.filter(l=>l.visible!==false&&group.some(m=>m.id===l.map)):stack.value;
    for(const l of layers)for(const d of rendered.value[l.id]?.fitPoints??rendered.value[l.id]?.data??[]){
      walk(d.geometry.coordinates,c=>bounds.extend(c));if(d.target)bounds.extend(d.target);
    }
    if(manual&&bounds.isEmpty()){
      for(const l of stack.value){
        if(tiles(l.type)||rendered.value[l.id]?.error)continue;
        const source=layerSource(p,l);
        for(const row of state.data.value[l.source]??[]){
          if(l.distanceBand&&!insideBand(l.distanceBand,row))continue;
          if(l.where&&String(row[l.where])!==l.equals)continue;
          const geom=shape(row,source);
          if(geom)walk(geom.coordinates,c=>bounds.extend(c));
        }
      }
      state.message.value=bounds.isEmpty()?'当前没有可定位的可见图层':'当前筛选无可定位结果，已返回可见图层的数据范围';
    }
    if(bounds.isEmpty())return false;
    const {clientWidth:w,clientHeight:h}=host.value;
    const padding=Math.min(44,Math.floor(Math.min(w,h)/8));
    const options={padding,maxZoom:16,duration:0};
    // At the antimeridian a single-world camera pushes the data to one side.
    // Only extend the basemap for a sub-world automatic view near that edge.
    if(!manual&&autoFit&&!spec.syncGroup&&!spec.keepCamera&&!map.getPitch()&&!map.getBearing()){
      const camera=map.cameraForBounds(bounds,options);
      if(camera&&Number.isFinite(camera.zoom)){
        const worldPixels=512*2**camera.zoom; // MapLibre Mercator tile convention
        const crosses=Math.abs(bounds.getCenter().lng)+180*w/worldPixels>180;
        const wrap=w<worldPixels&&crosses;
        if(map.getRenderWorldCopies()!==wrap)map.setRenderWorldCopies(wrap);
      }
    }
    map.fitBounds(bounds,options);
    scheduleFrame(manual===true);
    return true;
  }
  function fitTrack(samples){
    const bounds=new maplibregl.LngLatBounds();
    for(const [,x,y] of samples)bounds.extend([x,y]);
    close();
    map.fitBounds(bounds,{padding:58,maxZoom:15,duration:0});
  }
  function locate(layer,rows){
    const view=rendered.value[layer.id],keys=new Set(rows.map(row=>row[view?.source?.key]));
    const items=view?.data?.filter(d=>keys.has(d.key))??[];
    if(!active.value.includes(layer)||!items.length){state.message.value='当前范围无可定位对象';return}
    const bounds=new maplibregl.LngLatBounds();
    for(const d of items)walk(d.geometry.coordinates,c=>bounds.extend(c));
    map.fitBounds(bounds,{padding:48,maxZoom:16,duration:0});
    if(items.length===1)show([{layer,item:items[0]}],0,false,bounds.getCenter().toArray(),false,true);
    else close();
  }
  function run(key){
    if(controls[key]&&!controls[key].hidden)controls[key].click();
    if(key==='view'){viewport.value=!viewport.value;updateView()}
    if(spec.syncGroup&&['in','out','pitch','world','fit'].includes(key))autoFit=false;
    if(key==='fit')fit(true);
    if(key==='world')map.fitBounds(worldView,{padding:10,duration:0,pitch:0,bearing:0});
    if(key==='pitch')earth.toggle();
    if(key==='in')map.zoomIn();
    if(key==='out')map.zoomOut();
  }
  function close(){card.value=null}
  function dismiss(){
    const pick=state.pickFor(spec.id);
    if(!card.value||pick?.owner===card.value.layer.id)state.set(state.pickSlot(spec.id),null);
    close();
  }
  function refreshCard(){
    const current=card.value;
    if(!current)return;
    const hits=[];
    for(const {layer,item} of current.hits){
      if(!active.value.includes(layer))continue;
      const fresh=tiles(layer.type)?item:rendered.value[layer.id]?.data?.find(d=>d.key===item.key);
      if(fresh)hits.push({layer,item:fresh});
    }
    const index=hits.findIndex(h=>h.layer===current.layer&&h.item.key===current.hits[current.index].item.key);
    if(index<0){close();return}
    show(hits,index,current.hover,current.layer.observed?hits[index].item.position:current.xy,false,true);
  }
  function show(hits,index,hover,xy,shift=false,refresh=false){
    const {layer,item}=hits[index];
    if(!hover){
      if(!refresh)state.select(layer,item,shift);
      if(layer.popup===false){close();return}
    }
    try{
      const content=cardFor(layer,item,tiles(layer.type)?{key:'group'}:rendered.value[layer.id].source,state.errors[layer.summary?.source],byId(p.sources,layer.summary?.source)?.display?.summary);
      card.value={hits,index,hover,xy,layer,content,prefs:infoPreferences(layer)};
    }catch(e){warnings[layer.id]=e.message;close()}
  }
  function pick(e,hover){
    if(!live||hover&&(quick.mode.value||card.value&&!card.value.hover))return;
    const xy=e.lngLat.toArray(),{x,y}=e.point;
    const picks=overlay.pickMultipleObjects({x,y,radius:3,depth:hover?1:Math.max(1,active.value.reduce((n,l)=>n+(rendered.value[l.id]?.data?.length||1),0))});
    const hits=[];
    for(const hit of picks){
      const layer=active.value.find(l=>hit.layer?.id?.split(':')[0]===l.id);
      if(!layer||(hover?layer.infoHover==='off':layer.click===false))continue;
      let item=hit.object;
      if(layer.type==='VectorTile')item={group:true,ids:[],row:{...item.properties,group:layer.name}};
      if(item?.row&&!hits.some(h=>h.layer===layer&&h.item===item))hits.push({layer,item});
    }
    hits.sort((a,b)=>stack.value.indexOf(b.layer)-stack.value.indexOf(a.layer));
    if(quick.mode.value){quick.pick(e.lngLat.wrap().toArray(),hits);return}
    if(!hover&&state.edit.value&&state.adapters.studio&&hits.length){
      close();
      const {layer,item}=hits[0];
      const field=sourceOf(p,layer)?.key;
      state.adapters.studio.pointChoice=field&&item.row?{id:layer.id,key:item.row[field]}:null;
      state.adapters.studio.layer(state,layer.id);
      return;
    }
    if(!hover&&!state.edit.value&&!e.originalEvent.shiftKey&&hits.length&&earth.board(hits[0].layer,hits[0].item)){
      close();return;
    }
    if(!hover&&hits[0]?.item.group&&hits[0].layer.adaptive){
      close();autoFit=false;
      map.easeTo({center:hits[0].item.position,zoom:Math.min(overviewZoom,map.getZoom()+2),duration:motion.matches?0:280});
      return;
    }
    if(hits.length)show(hits,0,hover,xy,e.originalEvent.shiftKey);
    else if(!hover){
      const raster=active.value.findLast(l=>l.type==='RasterTile'&&l.click!==false);
      if(raster)show([{layer:raster,item:{group:true,ids:[],row:{group:raster.name,longitude:xy[0],latitude:xy[1]}}}],0,false,xy);
      else dismiss();
    }else close();
  }
  // The workbench keeps the working map mounted for chat and selection state.
  let obscured=false,inViewport=true,scrolling=false,visibilityObserver,viewportObserver,scrollHost,scrollTimer;
  function observeVisibility(){
    const section=host.value.closest('.chora-content > .chora-canvas');
    if(!section||captureMap||host.value.closest('dialog'))return;
    const home=section.closest('.chora-home')??section;
    function sync(){
      const hidden=section.classList.contains('map-stashed')||
        !!home.querySelector('dialog.chora-map-dialog[open],dialog.chora-round-dialog[open]');
      if(hidden===obscured)return;
      obscured=hidden;
      animate();
    }
    visibilityObserver=new MutationObserver(sync);
    visibilityObserver.observe(section,{attributeFilter:['class']});
    if(home!==section)visibilityObserver.observe(home,{subtree:true,attributeFilter:['open']});
    if(typeof IntersectionObserver!=='undefined'&&host.value){
      viewportObserver=new IntersectionObserver(entries=>{
        const seen=entries.some(e=>e.isIntersecting);
        if(seen===inViewport)return;
        inViewport=seen;
        animate();
      },{root:section,threshold:0.01});
      viewportObserver.observe(host.value);
    }
    scrollHost=section;
    scrollHost.addEventListener('scroll',onScroll,{passive:true});
    sync();
  }
  function onScroll(){
    if(!scrolling){
      scrolling=true;
      pulses.play(false);
    }
    clearTimeout(scrollTimer);
    scrollTimer=setTimeout(()=>{
      scrolling=false;
      animate();
    },180);
  }
  const phasesAt=arcClock();
  const pulses=arcFrames(animate,()=>{error.value='飞线动画已暂停，请重新打开地图。'});
  function animate(time=performance.now()){
    if(!live)return;
    const moving=!captureMap&&!obscured&&inViewport&&!scrolling&&!motion.matches&&!document.hidden;
    const preview=state.adapters.studio?.preview;
    const speeds=new Map(active.value.filter(l=>l.type==='Arc').map(l=>
      [l.id,preview?.id===l.id&&preview.key==='speed'?preview.value:l.speed??1]));
    const phases=phasesAt(speeds,time,moving);
    pulses.play(moving&&[...speeds.values()].some(speed=>speed>0));
    overlay.setProps({views:earth.view(),layers:[...baseLayers.map(l=>phases.has(l.id)?l.clone({phase:phases.get(l.id)}):l),...quick.layers.value]});
  }
  const resume=()=>animate();
  const layerRevision=new Map();
  let columnScale=1,fitTask,priorFrame='',forceFrame=false;
  function resetColumnFrame(){
    priorFrame='';columnScale=1;forceFrame=false;
    delete host.value.dataset.columnEdge;
    delete host.value.dataset.columnScale;
  }
  function scheduleFrame(force=false){
    forceFrame ||= force;
    if(fitTask!=null)return;
    fitTask=requestAnimationFrame(()=>{
      fitTask=null;
      if(!live||viewport.value||(!autoFit&&!forceFrame))return;
      const boxes=[];
      for(const layer of active.value){
        if(layer.type!=='Column'||layer.opacity===0)continue;
        const box=envelope(rendered.value[layer.id]?.data??[]);
        if(box)boxes.push({...box,height:layer.height,radius:layer.radius,autoScale:layer.autoScale});
      }
      if(!boxes.length){resetColumnFrame();return}
      const {lng:longitude,lat:latitude}=map.getCenter();
      const {clientWidth:width,clientHeight:height}=map.getCanvas();
      const view={width,height,longitude,latitude,bearing:map.getBearing(),pitch:map.getPitch(),zoom:map.getZoom(),padding:map.getPadding()};
      const signature=JSON.stringify([view,boxes]);
      if(!forceFrame&&signature===priorFrame)return;
      forceFrame=false;priorFrame=signature;
      const fit=frameColumns(view,boxes,Math.max(map.getMinZoom(),...active.value.map(l=>l.minZoom??0)));
      if(!fit){const changed=columnScale!==1;resetColumnFrame();if(changed)update();return}
      host.value.dataset.columnEdge=String(fit.edge);
      host.value.dataset.columnScale=String(fit.scale);
      const changed=columnScale!==fit.scale;
      columnScale=fit.scale;
      if(fit.zoom<view.zoom-1e-6)map.jumpTo({zoom:fit.zoom});
      if(changed||fit.zoom<view.zoom-1e-6)update();
    });
  }
  function update(){
    const list=[],geometry=state.filters.get(spec.id+':draw')?.geometry;
    const mask=geometry&&active.value.some(l=>l.type==='RasterTile')?spec.id+':mask':null;
    if(mask)list.push(maskLayer(mask,geometry));
    for(const layer of active.value){
      const item=rendered.value[layer.id];
      if(!item||item.error)continue;
      try{
        const config=plain(layer);
        const preview=state.adapters.studio?.preview;
        const transient=state.adapters.studio?.geometryPreview;
        if(transient?.id===config.id)config[transient.key]=transient.value;
        if(preview?.id===config.id)config[preview.key]=preview.value;
        if(config.type==='Column'&&config.autoScale){
          const max=item.data.reduce((m,d)=>Math.max(m,d.value),0);
          const size=columnDimensions(map.getCenter().lat,captureColumnZoom??map.getZoom(),max);
          config.radius??=size.radius;
          config.height??=size.height;
        }
        if(config.type==='Column')config.height=(config.height??12)*columnScale;
        if(layerRevision.has(layer.id))config.id=layer.id+':retry'+layerRevision.get(layer.id);
        const hideLabels=config.labelZoom>map.getZoom();
        const business=state.businessTiles?.get(layer);
        if(business){
          const view={...config,stroke:layer.type==='Line'?config.stroke??config.color:config.stroke,type:business.mode,id:config.id+':'+business.mode+':'+business.reader.revision,click:false};
          const layers=drawLayer(view,{data:[],source:{type:'private'}},(_,msg)=>warnings[layer.id]=msg,null,business.reader);
          list.push(...layers.map(x=>x.clone({pickable:false})));
          continue;
        }
        const local=tiles(layer.type)?state.adapters.tileReader?.(item.source,state):null;
        if(local)config.id+=':data'+local.revision;
        const z=map.getZoom(),adaptive=config.adaptive;
        const grouping=adaptive&&!config.voyage?.timeline&&z<overviewZoom&&!state.sessions.has(layer.source);
        if(adaptive&&config.nameField&&(z>=detailZoom||state.sessions.has(layer.source)))config.label=config.nameField;
        const visible=grouping?cluster({...config,radius:34},item.data.filter(d=>!d.active),z):item.data;
        const display=grouping?[...visible,...item.data.filter(d=>d.active)]:visible;
        const built=drawLayer(config,{...item,data:earth.decorate(config,display,list),hideLabels,synchronized:!!spec.syncGroup&&!captureMap,
          project:point=>map.project(point)},(_,msg)=>warnings[layer.id]=msg,mask,local);
        if(captureMap&&config.type==='Column'&&!built[0].props.pickable)built[0]=built[0].clone({pickable:true});
        list.push(...built);
      }catch(e){warnings[layer.id]=e.message}
    }
    baseLayers=list;
    deckPainted=false;
    refreshCard();
    animate();
  }
  function captureFrame(){
    const canvas=overlay.getCanvas();
    if(!baseTileReady||!map.loaded()||!map.areTilesLoaded()||!deckPainted||!canvas?.clientWidth)return null;
    const columns=active.value.filter(layer=>layer.type==='Column'&&layer.opacity!==0).map(layer=>layer.id);
    if(columns.length&&overlay.pickObjects({x:0,y:0,width:canvas.clientWidth,height:captureTopMargin,
      layerIds:columns,maxObjects:1}).length){
      const zoom=map.getZoom();
      if(captureZoomAttempts>=captureZoomRetries||zoom<=map.getMinZoom())throw Error('三维柱形超出截图范围。');
      captureColumnZoom??=zoom;
      captureZoomAttempts++;
      autoFit=false;
      deckPainted=false;
      map.jumpTo({zoom:Math.max(map.getMinZoom(),zoom-captureZoomStep)});
      return null;
    }
    const root=host.value.parentElement;
    const notes=[...root.querySelectorAll('.bf-note')].map(node=>({
      bounds:node.getBoundingClientRect(),lines:[...node.children].map(n=>n.title||n.textContent),
      color:node.style.borderLeftColor,x:Number(node.dataset.x),y:Number(node.dataset.y)
    }));
    const summary=root.parentElement.querySelector('.bf-key [data-comparison]')?.textContent;
    return {base:map.getCanvas(),overlay:canvas,notes,summary,
      attribution:map.getContainer().querySelector('.maplibregl-ctrl-attrib-inner')?.textContent??''};
  }
  function graphicsLost(){
    pulses.play(false);
    stopPreview?.();
    error.value='地图图形渲染已中断，请重新打开地图。如果仍然失败，请重启浏览器。';
  }
  onMounted(()=>{
    observeVisibility();
    host.value.addEventListener('webglcontextlost',graphicsLost,true);
    try{
      const style=preview??baseStyle(true);
      const saved=spec.syncGroup?p.maps.find(m=>m.syncGroup===spec.syncGroup&&m.center)??spec:spec;
      const initial=saved.center?saved:cameras?.get(spec.id)??saved;
      autoFit=!initial.center;
      locating.value=!!cameras&&autoFit&&!props.resumeView;
      const view=props.resumeView?.camera??(initial.center?{center:initial.center,zoom:initial.zoom??12,pitch:initial.pitch??0,bearing:initial.bearing??0}:
        Number.isFinite(spec.pitch)?{pitch:spec.pitch}:{});
      if(props.resumeView)autoFit=props.resumeView.autoFit;
      // MapLibre's Shift-drag box zoom suppresses even a stationary Shift click.
      // Selection uses the explicit box and polygon tools instead.
      installSatellite(maplibregl);
      map=createMap(maplibregl,{manageRegions:!state.adapters.readOnly&&!state.adapters.regionViewer,container:host.value,style,regions:captureMap?undefined:state.adapters.regions,boxZoom:false,attributionControl:{compact:true},...view,
        ...(state.adapters.boardPreview?{canvasContextAttributes:{preserveDrawingBuffer:true}}:{}),
        ...(captureMap?{interactive:false,fadeDuration:0,canvasContextAttributes:{preserveDrawingBuffer:true}}:{})},fit,state.adapters.baseRegistry?{
          items:state.adapters.baseRegistry.items.filter(i=>spec.provider===i.id||!state.adapters.baseRegistry.paused?.includes(i.id)),id:spec.provider,edit:()=>state.edit.value,select:id=>spec.provider=id
        }:undefined);
      if(pending.value){
        const hasBase=spec.provider!=='none'&&Object.keys(style.sources).length>0;
        stopPreview=previewFrame(map,hasBase,
          ()=>live&&deckPainted&&fitTask==null?overlay.getCanvas():null,
          message=>{
            if(message){error.value||=message;return}
            pending.value=false;
          },
          // HeatmapLayer recomputes its weight texture after zoom stops.
          ()=>baseLayers.find(layer=>layer.constructor.layerName==='HeatmapLayer')?.props.debounceTimeout??0);
      }
      // MapLibre initially expands compact attribution. Collapse once, then respect the user.
      const attribution=host.value.querySelector('details.maplibregl-ctrl-attrib');
      if(attribution){
        const initialFold=()=>{
          if(!attribution.classList.contains('maplibregl-compact'))return;
          attribution.classList.remove('maplibregl-compact-show');
          attribution.open=false;
          map.off('styledata',initialFold);map.off('sourcedata',initialFold);
        };
        map.on('styledata',initialFold);map.on('sourcedata',initialFold);
        initialFold();
      }
      if(captureMap||state.adapters.boardPreview){
        const provider=state.adapters.baseRegistry&&spec.provider;
        baseTileReady=provider==='none'||!Object.keys(style.sources).length;
        map.on('sourcedata',event=>{
          const base=provider&&provider!=='planet'?event.sourceId==='custom':Object.hasOwn(style.sources,event.sourceId);
          if(base&&event.tile?.state==='loaded')baseTileReady=true;
        });
      }
      function addOverlay(){
        overlay=new MapLibreOverlay({interleaved:false,onDeviceInitialized:graphics.device,onWebGLInitialized:graphics.initialized,
          onAfterRender:({gl})=>{
            if(!live)return;
            deckPainted=true;
            pulses.painted(gl);
          },onError:(err,layer)=>{
          const id=layer?.id?.split(':')[0];if(id)warnings[id]='图层渲染失败，检查 WebGL 和数据';else error.value=err.message;
        }});
        map.addControl(overlay);
      }
      const stageOverlay=state.adapters.readOnly&&!!spec.syncGroup&&!captureMap;
      if(!stageOverlay)addOverlay();
      const navigation=new maplibregl.NavigationControl();
      const toggleNavigation=()=>{
        if(!p.controls&&!map.hasControl(navigation))map.addControl(navigation,'top-right');
        if(p.controls&&map.hasControl(navigation))map.removeControl(navigation);
      };
      toggleNavigation();
      const paintBase=basePainter(map,spec,paints);
      map.on('basemapchange',()=>paintBase(true));
      function startView(){
        if(stageOverlay)addOverlay();
        host.value.dataset.ready='true';
        live=true;repaint.value++;
        recordZoom();
        drawing=selectionDrawing(map,controls,ring=>spatial('draw',ring),{showLegend:false,onDrawing:value=>{drawingState.value=value}});
        captureBounds();
        state.runtime.set(spec.id,{captureGlobe:earth.capture,centerOn:(xy,zoom)=>{autoFit=false;map.jumpTo({center:xy,...zoom?{zoom:Math.max(detailZoom,map.getZoom())}:{}})},analysisTools:quick.toolbar,selection:()=>drawing.current(),restoreSelection:value=>drawing.restore(value),attachOverlay:mount=>mount(map),fit,run,locate,fitTrack,viewport,drawingState,clear:()=>drawing.restore(null),close,stopView:()=>viewport.value=false,
          sync:(view,manual)=>{
            if(manual)autoFit=false;
            map.jumpTo(view,{synchronized:true});
          },
          settleSync:()=>{
            recordZoom();
            finishMove();
            if(autoFit&&active.value.some(l=>l.type==='Column'))scheduleFrame();
          },
          previewColumns:()=>{
            if(spec.keepCamera||spec.syncGroup||viewport.value)return;
            const previous=state.runtime.get(spec.id).camera();
            const scale=columnScale;
            map.jumpTo({pitch:spec.pitch||45});fit(true);
            return ()=>{
              cancelAnimationFrame(fitTask);fitTask=null;
              if(!live)return;
              resetColumnFrame();columnScale=scale;map.jumpTo(previous);
            };
          },
          showColumns:()=>{if(!spec.keepCamera){map.jumpTo({pitch:spec.pitch||45});fit(true)}},
          autoFit:()=>autoFit,
          ...(state.adapters.boardPreview?{previewFrame:(allowPartial=false)=>{
            const complete=baseTileReady&&map.areTilesLoaded();
            return (complete||allowPartial)&&deckPainted&&fitTask==null&&(!map.isMoving()||state.adapters.interactiveGlobe&&allowPartial)?
            {partial:!complete,base:map.getCanvas(),attribution:map.getContainer().querySelector('.maplibregl-ctrl-attrib-inner')?.textContent??''}:null}}:{}),
          ...(captureMap?{capture:captureFrame}:{}),
          screenPoint:xy=>live?map.project(xy):null,
          camera:()=>({center:map.getCenter().toArray(),zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing()})});
        if(props.resumeView){
          viewport.value=props.resumeView.viewport;
          if(props.resumeView.selection)drawing.restore(props.resumeView.selection);
        }
        const activePeer=spec.syncGroup&&p.maps.filter(m=>m.id!==spec.id&&m.syncGroup===spec.syncGroup)
          .map(m=>state.runtime.get(m.id)).find(peer=>peer&&!peer.autoFit());
        if(activePeer){
          const current=state.runtime.get(spec.id);
          current.sync(activePeer.camera(),true);
          current.settleSync();
        }
        if(!captureMap&&(!state.adapters.boardPreview||state.adapters.interactiveGlobe)&&!state.adapters.previewFrames)earth.attach();
        let fitted=!autoFit;
        let provider=spec.provider,plannedPitch=spec.pitch;

        stop=watch(()=>[state.businessTiles&&active.value.map(l=>state.businessTiles.get(l)),spec.pitch,state.adapters.studio?.preview,active.value.map(plain),rendered.value,state.filters.get(spec.id+':draw'),spec.background,spec.provider,spec.places,spec.buildings,spec.roadNames,!!p.controls],()=>{
          if(provider!==spec.provider){provider=spec.provider;map.fire('chora-provider',{id:provider??'planet'})}
          if(plannedPitch!==spec.pitch){
            plannedPitch=spec.pitch;
            if(autoFit&&!spec.keepCamera)map.jumpTo({pitch:plannedPitch??0});
          }
          if(!active.value.some(l=>l.type==='Column'))resetColumnFrame();
          toggleNavigation();
          if(!fitted){
            fitted=fit();
            if(locating.value&&fitted){
              cameras.fitted(spec.id,state.runtime.get(spec.id).camera());
              map.once('render',()=>{locating.value=false});
            }else if(locating.value&&p.sources.every(s=>state.rows[s.id]||state.errors[s.id])){
              locating.value=false;
            }
          }
          update();paintBase();
          if(autoFit&&active.value.some(l=>l.type==='Column'))scheduleFrame();
        },{immediate:true});
      }
      map.once('load',()=>{
        if(!stageOverlay){startView();return}
        // Let the synchronized basemaps paint before starting the business layers.
        overlayStart=requestAnimationFrame(()=>{
          try{startView()}catch(e){error.value=initializationError(e)}
        });
      });
      map.on('pitchend',e=>{if(!e.synchronized&&autoFit)scheduleFrame()});
      map.on('zoomend',e=>{if(!e.synchronized)recordZoom();if(live)animate()});
      map.on('moveend',e=>{
        // A peer's jumpTo emits end events on every synchronized animation frame.
        if(e.synchronized)return;
        finishMove();
        if(live&&spec.syncGroup)for(const peer of p.maps)if(peer.id!==spec.id&&peer.syncGroup===spec.syncGroup)
          state.runtime.get(peer.id)?.settleSync();
      });
      map.on('move',e=>{
        if(card.value||noteLayers.value.length)repaint.value++;
        if(!live||!spec.syncGroup||e.synchronized)return;
        const view=state.runtime.get(spec.id)?.camera();
        if(view)for(const peer of p.maps)if(peer.id!==spec.id&&peer.syncGroup===spec.syncGroup)
          state.runtime.get(peer.id)?.sync(view,!autoFit);
      });
      map.on('click',e=>pick(e,false));
      map.on('mousemove',e=>{cancelAnimationFrame(hoverFrame);hoverFrame=requestAnimationFrame(()=>pick(e,true))});
      map.on('mouseout',()=>{cancelAnimationFrame(hoverFrame);if(card.value?.hover)close()});
      // Refit automatic cameras on panel resize until the user navigates.

      map.on('movestart',e=>{if(e.originalEvent){earth.interrupt();autoFit=false;if(state.follow.value?.map===spec.id)state.follow.value=null}});
      observer=new ResizeObserver(()=>{
        map.resize();
        if(autoFit&&live&&!state.filters.has('pick')&&!viewport.value)fit();
      });
      observer.observe(host.value);
      motion.addEventListener('change',resume);document.addEventListener('visibilitychange',resume);
    }catch(e){error.value=initializationError(e)}
  });
  onBeforeUnmount(()=>{
    visibilityObserver?.disconnect();
    viewportObserver?.disconnect();
    scrollHost?.removeEventListener('scroll',onScroll);
    clearTimeout(scrollTimer);
    host.value?.removeEventListener('webglcontextlost',graphicsLost,true);
    stopPreview?.();
    live=false;cancelAnimationFrame(overlayStart);cancelAnimationFrame(fitTask);stop?.();observer?.disconnect();pulses.play(false);cancelAnimationFrame(hoverFrame);
    document.removeEventListener('visibilitychange',resume);motion.removeEventListener('change',resume);
    state.bounds.delete(spec.id);state.runtime.delete(spec.id);graphics.dispose(map,overlay);overlay=null;map=null;drawing=null;baseLayers=[];
  });
  function popup(){
    void repaint.value;
    const c=card.value;
    if(!c)return null;
    const {hits,index,xy,prefs,hover,content}=c,mode=hover?'hover':prefs.mode;
    const {x,y}=map.project(xy),w=host.value.clientWidth,hgt=host.value.clientHeight;
    const position=popupPosition(w,hgt,x,y,hover);
    return [h(InfoView,{key:c.layer.id+index+mode,mode,card:content,prefs,close:dismiss,
      quickActions:hover?null:quick.actions(hits[index]),openObject:hover?undefined:objectAction(hits[index]),openLabel:state.adapters.objectLabel?.(sourceOf(p,c.layer)?.type),
      position:mode==='panel'?{}:position}),
      !hover&&hits.length>1?h('div',{class:'mx-pager'},[
        h('button',{onClick:()=>show(hits,(index+hits.length-1)%hits.length,false,xy)},'上一项'),
        itemLabel(sourceOf(p,c.layer),c.layer)+' '+(index+1)+' / '+hits.length,
        h('button',{onClick:()=>show(hits,(index+1)%hits.length,false,xy)},'下一项')]):null];
  }
  const control=(key,text)=>h('button',{ref:e=>controls[key]=e,type:'button',hidden:['undo','finish'].includes(key)},text);
  const noteLayers=computed(()=>active.value.flatMap(layer=>{
    if(!['Point','Column'].includes(layer.type))return [];
    const source=sourceOf(p,layer);
    if(layer.voyage&&!layer.measure&&!layer.metricFocus)return [];
    const field=source&&noteField(layer,source,p.nodes);
    return field?[{layer,source,field}]:[];
  }).sort((a,b)=>Number(!!b.layer.metricFocus?.criteria)-Number(!!a.layer.metricFocus?.criteria)));
  function callouts(){
    void repaint.value;
    if(!live||!host.value||card.value||map.isMoving())return null;
    const {clientWidth:w,clientHeight:h}=host.value;
    const points=noteLayers.value.flatMap(({layer,source,field})=>{
      const data=rendered.value[layer.id]?.data??[];
      return notePoints(layer,source,data,field,pos=>map.project(pos),w,h);
    });
    return renderNotes(points,w,h);
  }
  function focusLegend(layer){
    const f=layer.metricFocus,source=sourceOf(p,layer);
    const rows=(rendered.value[layer.id]?.data??[]).map(d=>d.row);
    if(f.criteria){
      const {hits,valid,limits}=compareRows(rows,f.criteria,f.logic);
      const labels=source.display.labels;
      const description=f.criteria.map(({field,order,op,baseline},i)=>metricTitle(labels[field])+(op?symbols[op]:order==='high'?' ＞ ':' ＜ ')+(op?'':baseline?'均值 ':'中位数 ')+numberText(limits[i]??0));
      return h('div',{class:'bf-key'},[
        h('strong',{'data-comparison':''},valid.length?(typeof f.logic==='object'?'分组符合 ':f.logic==='any'?'任一符合 ':'同时符合 ')+hits.length+' / '+valid.length+' 个'+(!hits.length?' · 仅标单项极值作对照':''):'暂无完整记录'),
        valid.length?h('span','判断标准 · '+displayConditions(description,f.logic)):null,
        rows.length>valid.length?h('span','缺失 '+(rows.length-valid.length)+' 个，未参与比较'):null
      ]);
    }
    const range=metricRange(rows,f);
    if(!range)return null;
    const {min,max,winners,extreme,count}=range;
    const label=metricTitle(source.display.labels[f.field]);
    const names=winners.slice(0,2).map(r=>r[layer.infoTitle]??r.name??r[source.key]).join('、');
    const colors=gradients[f.theme];
    const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:12});
    return h('div',{class:'bf-key','data-metric':f.field},[
      h('span',label),
      h('strong',[(min===max?'同值':f.order==='high'?'最高':'最低')+' · '+names+(winners.length>2?'等 '+winners.length+' 个':'')+'  ',h('b',{style:{color:f.theme==='ember'?'#ad4710':colors[2]}},fmt(extreme))]),
      h('span',{class:'bf-ramp'},[fmt(min),h('i',{style:{background:'linear-gradient(to right,'+(f.order==='high'?colors:[...colors].reverse()).join(',')+')'}}),fmt(max)]),
      h('span','当前 '+count+' 个有效点'+(rows.length>count?' · 灰色为缺失值':''))
    ]);
  }
  return ()=>h('div',{class:['mx-mapblock',{'mx-custom':!!p.controls}],'data-map':spec.id,'data-field-drop':state.adapters.studio?.dropId===spec.id?(state.adapters.studio.dropError?'invalid':'ready'):null,onKeydown:e=>{if(e.key==='Escape'){if(quick.mode.value){e.stopPropagation();quick.stop()}else dismiss()}}},[
    state.adapters.studio?.dragField&&state.adapters.studio.dropId===spec.id&&!state.adapters.studio.dropError&&state.adapters.studio.dragOptions?.length?
      h('div',{class:'df-drop-options'},state.adapters.studio.dragOptions.map((v,i)=>h('span',{'data-drop-style':v.id,
       class:{current:(state.adapters.studio.dragField.style||state.adapters.studio.dragOptions[0].id)===v.id}},(i?'':'推荐 · ')+v.label))):null,
    spec.syncGroup?h('strong',{class:'mx-map-title'},spec.name??spec.id):null,
    props.toolbar?.(),
    h('div',{class:'mx-tools',hidden:!!p.controls},[control('box','矩形圈选'),control('polygon','多边形'),control('undo','撤销顶点'),control('finish','完成'),control('clear','清除选区'),
      !p.controls?quick.toolbar():null,
      !p.controls?state.adapters.quickLink?.(state,spec.id):null,
      h('span',{ref:e=>controls.status=e,hidden:true}),h('button',{'aria-pressed':viewport.value,onClick:()=>{viewport.value=!viewport.value;updateView()}},'按视野筛选'),
      h('button',{onClick:()=>fit(true)},'定位数据'),
      h('select',{'aria-label':'底图',value:spec.background??'positron',onChange:e=>spec.background=e.target.value},['positron','dark','voyager'].map(k=>h('option',{value:k},({positron:'浅色',dark:'深色',voyager:'街道'})[k]))) ]),
    ...active.value.filter(l=>l.metricFocus).map(focusLegend),
    error.value?h('p',{role:'alert'},error.value):null,
    ...active.value.filter(l=>tiles(l.type)&&warnings[l.id]).map(l=>h('p',{role:'alert'},[
      l.name+' · '+warnings[l.id],h('button',{onClick:()=>{
        delete warnings[l.id];layerRevision.set(l.id,(layerRevision.get(l.id)??0)+1);update();
      }},'重试')])),
    h('div',{class:'ci-map mx-canvas'},[
      h('div',{ref:host,style:pending.value||locating.value?{visibility:'hidden',opacity:0}:null}),
      (pending.value||locating.value)&&!error.value?h('div',{role:'status',style:'position:absolute;inset:0;display:grid;place-items:center;background:#edf3f6'},locating.value?'正在定位数据范围…':'正在绘制地图…'):null,
      pending.value||locating.value?null:earth.panel(),pending.value?null:callouts(),popup(),props.overlay?.(),quick.panel()
    ])
  ]);
}});
