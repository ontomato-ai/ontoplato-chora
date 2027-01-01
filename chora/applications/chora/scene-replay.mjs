import {measured,utc,tourView} from '../../src/multi/scene-data.mjs';
import {h,ref,onMounted,onBeforeUnmount} from 'vue';
import {Map} from 'maplibre-gl';
import {MapLibreOverlay} from '@deck.gl/maplibre';
import {frameAt} from '../../src/multi/replay.mjs';
import {replayLayers} from './replay-layers.mjs';
import {style} from './replay-style.mjs';

const eventLabels={air:'空中编队',sea:'海上编队',zones:'区域标绘',trails:'动态航迹',grid:'经纬网'};
function base(){
  const imagery={type:'raster',tiles:['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],tileSize:256};
  const paint={'raster-saturation':-.64,'raster-brightness-max':.81,'raster-contrast':.12};
  return {version:8,sources:{sat:{...imagery,maxzoom:15},overview:{...imagery,maxzoom:6}},
    layers:[{id:'water',type:'background',paint:{'background-color':'#081729'}},
      {id:'overview',type:'raster',source:'overview',paint:{...paint}},
      {id:'earth',type:'raster',source:'sat',paint},
      {id:'tint',type:'background',paint:{'background-color':'#092442','background-opacity':.27}}]};

}
const button=(title,fn,active)=>h('button',{type:'button',onClick:fn,'aria-pressed':active},title);
export const Replay={
 props:['close','scene'],
 setup({close,scene}){
   const clock=ref(''),focus=ref(0),sync=ref(scene.historical?'历史快照':scene.refresh?'实时本体':'本体回放');
   const selected=()=>[scene,...scene.extra??[]][focus.value];
   const refresh=scene.refresh,guarded=scene.guarded;
   let running=false,interval,disposed=false;
   async function reload(){
     if(disposed||running||!refresh||document.hidden)return;
     running=true;
     try{
       const fresh=await refresh();
       if(disposed)return;
       scene=fresh;
       sync.value='已同步 '+new Date().toLocaleTimeString();
       draw();
     }catch{
       playing.value=false;
       sync.value='同步失败，播放已暂停';
       if(guarded){overlay?.setProps({layers:[]});dialog.value.close()}
       else status.value='本体刷新失败，请返回编辑核验权限和字段。';
     }finally{running=false}
   }
   const labels=scene.kind==='samples'&&!scene.extra?.length?{sea:'对象',trails:'动态航迹',grid:'经纬网'}:eventLabels;
   const dialog=ref(),host=ref(),time=ref(0),auto=ref(true),speed=ref(1),sat=ref(false);
   const flags=ref({...scene.flags});
   const status=ref('载入三维地球…'),fatal=ref(false),ready=ref(false);
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   const playing=ref(!reduced);
   auto.value=!reduced&&scene.auto;
   let map,overlay,observer,raf,last,timeout;
   function fail(){
     fatal.value=true;
     playing.value=false;
     status.value='三维场景加载失败，请检查网络和 WebGL。';
   }
   function draw(){
     if(!ready.value||fatal.value)return;
     const main=selected(),layers=[];
     let {camera}=frameAt(main,time.value);
     const current=main.kind==='samples'?measured(main,time.value):null;
     if(current&&main.tour)camera=tourView(main,time.value,current,camera);
     if(auto.value){
       camera.zoom+=Math.log2(Math.min(host.value.clientWidth/1320,host.value.clientHeight/840));
       map.jumpTo(camera);
     }
     if(current)clock.value=utc(current.time)+' · '+current.items.length+' 个对象';
     for(const [i,part] of [scene,...scene.extra??[]].entries()){

       const batch=part===main?current:part.kind==='samples'?measured(part,time.value):null;
       const list=replayLayers(part,time.value,{...flags.value,grid:flags.value.grid&&part===main},map.getZoom(),batch);
       layers.push(...(i?list.map(layer=>layer.clone({id:'source-'+i+'-'+layer.id})):list));
     }
     overlay.setProps({layers});
   }
   function tick(now){
     if(playing.value&&ready.value&&!document.hidden&&!fatal.value){
       time.value=Math.min(scene.duration,time.value+Math.max(0,Math.min(250,now-last))*speed.value/1000);
       if(time.value===scene.duration)playing.value=false;
       draw();
     }
     last=now;
     raf=requestAnimationFrame(tick);
   }
   function manual(e){if(e.originalEvent)auto.value=false}
   function initialize(){
     map=new Map({container:host.value,style:base(),...frameAt(scene,0).camera,minZoom:2,maxZoom:16,attributionControl:false});
     map.on('error',()=>{status.value='部分影像未加载，请检查网络。'});
     map.on('movestart',manual);
     map.on('zoomend',()=>{if(!auto.value)draw()});
     map.once('load',()=>{
       if(fatal.value||!map)return;
       clearTimeout(timeout);
       map.setProjection({type:'globe'});
       overlay=new MapLibreOverlay({interleaved:false,layers:[],onError:fail});
       map.addControl(overlay);
       if(status.value.startsWith('载入'))status.value='';
       ready.value=true;
       draw();
       last=performance.now();
       raf=requestAnimationFrame(tick);
     });
     observer=new ResizeObserver(()=>{map.resize();draw()});
     observer.observe(host.value);
     timeout=setTimeout(fail,22000);
   }
   function dispose(){
     clearTimeout(timeout);
     cancelAnimationFrame(raf);
     observer?.disconnect();
     ready.value=false;
     if(overlay)map.removeControl(overlay);
     overlay?.finalize();
     overlay=null;
     map?.remove();
     map=null;
   }
   function start(){
     try{initialize()}catch{fail()}
   }
   onMounted(()=>{dialog.value.showModal();start();if(refresh)interval=setInterval(reload,30000)});
   onBeforeUnmount(()=>{disposed=true;clearInterval(interval);dispose()});
   function switchBase(){
     if(!ready.value)return;
     sat.value=!sat.value;
     for(const [k,v] of Object.entries(base().layers[1].paint))
       for(const id of ['earth','overview'])map.setPaintProperty(id,k,sat.value?(k==='raster-brightness-max'?1:0):v);
     map.setPaintProperty('tint','background-opacity',sat.value?0:.27);
   }
   function seek(t){time.value=t;draw()}
   function play(){
     if(time.value===scene.duration)seek(0);
     playing.value=!playing.value;
   }
   function controls(index){
     return h('div',{class:'rp-bottom'},[
       h('div',{class:'rp-row'},[
         button(playing.value?'Ⅱ 暂停':time.value===scene.duration?'↻ 重播':'▶ 播放',play),
         h('b',time.value.toFixed(1)+' / '+scene.duration+' s'),
         button(speed.value+'×',()=>speed.value=speed.value===2?.5:speed.value*2),
         button(auto.value?'自动运镜':'自由视角',()=>{auto.value=!auto.value;draw()},auto.value),
         button(sat.value?'切换暗色':'卫星原色',switchBase),
         h('small','Esri World Imagery · 压缩时间回放')]),
       h('input',{type:'range',min:0,max:scene.duration,step:.05,value:time.value,'aria-label':'回放进度',
         onInput:e=>{playing.value=false;seek(e.target.valueAsNumber)}}),
       h('div',{class:'rp-cues'},selected().cues.map((c,i)=>button(c.time+'  '+c.title,()=>seek(c.at),index===i)))
     ]);
   }
   return ()=>{
     const main=selected(),sample=main.kind==='samples';
     const {index,cue}=frameAt(main,time.value);
     return h('dialog',{ref:dialog,class:'chora-rp','aria-label':scene.title,onClose:close},[
       h('style',style),h('div',{class:'rp-map',ref:host}),h('div',{class:'rp-shade'}),
       h('div',{class:'rp-title'},[h('b','CHORA  /  场景推演'),h('strong',scene.title),
         h('span',main.note+' · '+sync.value),scene.extra?.length?h('div',{class:'rp-row'},[scene,...scene.extra].map((part,i)=>button('来源 '+(i+1)+' · '+(part.series?'轨迹':'事件'),()=>{focus.value=i;auto.value=true;draw()},focus.value===i))):null]),
       h('div',{class:'rp-tools'},[button('×  返回编辑',()=>dialog.value.close()),
         refresh?button('立即同步',reload):null,
         ...Object.entries(labels).map(([key,name])=>button((flags.value[key]?'●  ':'○  ')+name,()=>{
           flags.value[key]=!flags.value[key];draw()
         },flags.value[key]))]),
       h('div',{class:'rp-card',key:index},[
         h('b',sample?clock.value:String(index+1).padStart(2,'0')+'   /   '+cue.time),
         h('strong',cue.title),h('p',cue.detail),cue.note?h('p','编辑备注 · '+cue.note):null,cue.stats?.map(s=>h('b',s)),
         cue.url?h('a',{href:cue.url,target:'_blank',rel:'noopener noreferrer'},cue.source+'  ↗'):h('small',cue.source)]),
       status.value?h('div',{class:'rp-status',role:'status'},[status.value,!status.value.startsWith('载入')&&button('重试',()=>{
         dispose();fatal.value=false;status.value='载入三维地球…';sat.value=false;start()
       })]):null,controls(index)
     ]);
   };
 }
};
