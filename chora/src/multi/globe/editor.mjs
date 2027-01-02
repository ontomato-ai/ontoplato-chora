import {warmWorld} from './satellite.mjs';
import {renderProfile,modelKind} from './mobile-profile.mjs';
import {fleet as loadFleet} from './fleet.mjs';
import {rates} from './voyage.mjs';
import {h,ref,computed,watch,onBeforeUnmount} from 'vue';
import {MapView,_GlobeView as GlobeView} from '@deck.gl/core';
import {surface} from './surface.mjs';
import {PathLayer,ScatterplotLayer} from '@deck.gl/layers';
import {WaterlineLayer,ReflectionLayer} from './optics.mjs';
import {mobileModels} from './mobility.mjs';
import {transportMesh} from './transport-mesh.mjs';
import {SimpleMeshLayer} from '@deck.gl/mesh-layers';
import {director} from './director.mjs';
import {foamOf,berthScale} from './wakes.mjs';
import {routes,track} from './ais-clock.mjs';

const css=`
.mx:not(.ce-root *) .mx-mapblock .mx-canvas:has(.ge-clock){height:max(490px,calc(100dvh - 142px))}
.mx .mx-canvas:has(.ge-mode button:nth-child(2)[aria-pressed=true]) .maplibregl-map{background:radial-gradient(ellipse at center,#1c455b,#051322 70%)}

.mx .ge-mode,.mx .ge-clock{position:absolute;z-index:3;display:flex;align-items:center;gap:5px;box-sizing:border-box;padding:5px;border:1px solid #ffffff36;border-radius:10px;background:linear-gradient(115deg,#071827f7,#0b2637ed);backdrop-filter:blur(12px);color:#fff;box-shadow:0 4px 16px #08263d33;font:12px/1.5 system-ui;font-variant-numeric:tabular-nums}
.mx .ge-mode{top:12px;left:50%;transform:translateX(-50%);white-space:nowrap}
.mx .ge-loading{position:absolute;top:64px;left:50%;transform:translateX(-50%);padding:5px 10px;border-radius:6px;background:#06111ecc;color:#97f3ea;z-index:2;font:13px system-ui;pointer-events:none}
.mx .ge-notice{position:absolute;top:58px;left:50%;transform:translateX(-50%);padding:4px 10px;background:#061526dc;color:white;border-radius:6px;font:12px system-ui;pointer-events:none}
.mx .ge-mode{max-width:98%;overflow:auto}
.mx .ge-clock{bottom:29px;left:50%;transform:translateX(-50%);width:min(700px,96%);padding:10px 14px;flex-wrap:wrap;gap:7px 10px}
.mx .mx-work .mx-stage .mx-mapblock .mx-canvas :is(.ge-mode,.ge-clock) :is(button,select){font:inherit;color:white;background:#1b394b;padding:5px 10px;border:0;border-radius:6px;cursor:pointer}
.mx .mx-work .mx-stage .mx-mapblock .mx-canvas :is(.ge-mode,.ge-clock) button:is(:hover,[aria-pressed=true]){background:#61e4d2;color:#103149}
.mx .ge-clock input{min-width:90px;flex:1;accent-color:#52ddcc;margin:0;cursor:pointer}
.mx .ge-clock select{max-width:36%}
.mx .ge-clock{container-type:inline-size}
@container(max-width:510px){.mx .ge-clock :is(.ge-start,.ge-end){display:none}.mx .ge-clock div{gap:5px}.mx .ge-clock select{max-width:42%}}
.mx .ge-clock small{color:#c5d8e6;font-size:11px}
.mx .ge-clock b{color:#6ce4d3}
.mx .ge-clock div{display:flex;align-items:center;gap:8px;width:100%;flex-wrap:wrap}
`;
const button=(label,onClick,pressed,disabled=false)=>h('button',{type:'button',onClick,'aria-pressed':pressed,disabled},label);
const clockText=t=>new Date(t).toISOString().slice(11,19);
const position=d=>d.position;
export function editorGlobe(state,spec,active,getMap,manual,refresh,motion){
  const globe=ref(false),follow=ref(false),selected=ref(''),ready=ref(false);
  const ships=computed(()=>active.value.find(l=>l.type==='Point'&&l.opacity!==0&&
    (l.voyage?.timeline||state.ais&&l.source===state.ais.source.id)));
  const clock=computed(()=>state.ais??state.voyages.clocks.get(ships.value?.id)?.clock);
  const settings=computed(()=>ships.value?.voyage);
  const profile=computed(()=>mobileModels[settings.value?.model]);
  const camera=d=>pathFor(d).at(-1)?.slice(0,2)??d.position.slice(0,2);
  const closeZoom=()=>profile.value?.zoom??15.45;
  const closePitch=()=>settings.value?.model==='aircraft'?30:57;
  let imagery,spinFrame,previous;
  const orbit=ref(false),distant=ref(false);
  function stopOrbit(){
    orbit.value=false;
    cancelAnimationFrame(spinFrame);
  }
  function spin(now){
    if(!ready.value||!follow.value||!current.value||motion.matches||!globe.value){stopOrbit();return}
    if(now-previous>=40){
      const map=getMap(),delta=Math.min(150,now-previous);
      previous=now;
      map.jumpTo({center:camera(current.value),bearing:map.getBearing()+delta*(phase.value?0.016:0.008)});
    }
    spinFrame=requestAnimationFrame(spin);
  }
  function toggleOrbit(){
    if(orbit.value){stopOrbit();return}
    if(!current.value||motion.matches)return;
    follow.value=true;
    if(getMap().getZoom()<(profile.value?.zoom??13)-0.1)focus();
    previous=performance.now();
    orbit.value=true;
    spinFrame=requestAnimationFrame(spin);
  }
  const satellite=ref(!!settings.value&&!state.ais&&spec.provider!=='none'),notice=ref('');
  function toggleImage(){
    satellite.value=!satellite.value;
    imagery.set(satellite.value);
  }
  function overview(){
    if(!fleet.value.length)return;
    follow.value=false;
    manual();
    const points=fleet.value.map(d=>pathFor(d).at(-1)??d.position);
    let west=180,east=-180,south=90,north=-90;
    function include([x,y]){
      west=Math.min(x,west);east=Math.max(x,east);
      south=Math.min(y,south);north=Math.max(y,north);
    }
    points.forEach(include);
    if(settings.value?.trail&&clock.value){
      const keys=state.filters.size?new Set(fleet.value.map(d=>d.key)):null;
      for(const segment of routes(clock.value.frames))if(!keys||keys.has(segment.key))segment.path.forEach(include);
    }
    const map=getMap(),bottom=Math.min(150,map.getContainer().clientHeight/3);
    map.fitBounds([[west,south],[east,north]],
      {padding:{top:64,left:30,right:30,bottom},maxZoom:11,bearing:0,pitch:0,linear:true,duration:motion.matches?0:700});
  }
  function board(layer,item){
    if(!globe.value||layer.id!==ships.value?.id||!clock.value||item.group||!fleet.value.some(d=>d.key===item.key))return false;
    auto.stop();
    selected.value=item.key;
    follow.value=true;
    const map=getMap(),player=clock.value;
    player.pause();
    manual();
    map.stop();
    const start=()=>{
      if(ready.value&&follow.value&&clock.value===player&&current.value?.key===item.key)player.play();
    };
    if(motion.matches||map.getZoom()>14){focus();start()}
    else{
      map.once('moveend',start);
      map.flyTo({center:item.position.slice(0,2),zoom:profile.value?.zoom??14.6,bearing:32,pitch:closePitch(),duration:1250});
    }
    return true;
  }
  function remember(values){
    if(state.edit.value&&settings.value)Object.assign(settings.value,values);
  }
  function capture(){
    auto.stop();
    if(globe.value||spec.globe!==undefined)spec.globe=globe.value;
    const player=clock.value;
    if(!player||!settings.value)return;
    player.pause();
    Object.assign(settings.value,{cursor:Math.round(player.time.value),rate:player.rate.value,follow:follow.value});
    if(current.value)settings.value.selected=current.value.key;
  }
  const problem=computed(()=>active.value.map(l=>state.voyages.clocks.get(l.id)?.error).find(Boolean));
  const fleet=computed(()=>ships.value&&state.rendered.value[ships.value.id]?.data||[]);
  const choices=computed(()=>[...fleet.value].sort((a,b)=>(b.row.sog??0)-(a.row.sog??0)));
  const current=computed(()=>fleet.value.find(d=>String(d.key)===String(selected.value)));
  if(spec.globe&&satellite.value&&settings.value?.director&&!state.edit.value&&!motion.matches&&
     !globalThis.document?.hidden&&!globalThis.navigator?.connection?.saveData){
    const initial=new AbortController();
    warmWorld(initial.signal);
    onBeforeUnmount(()=>initial.abort());
  }
  const phase=ref('');
  const auto=director({getMap,aim:position=>{getMap()?.fire('chora-target',{point:position});imagery?.aim(position)},loaded:()=>imagery.loaded(),player:clock,selected,current,fleet,settings,phase,follow,
    center:camera,orbit:toggleOrbit,stopOrbit,motion});
  watch([clock,globe],()=>auto.stop());
  const mapView=new MapView({id:'maplibre'}),sphere=new GlobeView({id:'maplibre'});
  // MapLibre flattens its globe at regional zooms, earlier than deck.gl's default.
  const view=()=>globe.value&&getMap().getZoom()<6?sphere:mapView;
  let previousView=mapView;
  let closeUp=false;
  function moving(){
    if(!globe.value)return;
    const next=view();
    distant.value=getMap().getZoom()<10;
    const near=getMap().getZoom()>=9;
    // Mesh sizeScale is in metres. During a flight the camera crosses many
    // zooms before moveend, so refresh the scale while the mesh is visible.
    if(next!==previousView||near!==closeUp||near&&active.value.some(l=>mobileModels[l.voyage?.model])){
      previousView=next;closeUp=near;refresh();
    }
  }
  function move(options){
    manual();
    getMap().easeTo({...options,duration:motion.matches?0:540});
  }
  function switchMode(enabled,restore=false){
    const map=getMap();
    map.setProjection({type:enabled?'globe':'mercator'});
    globe.value=enabled;
    map.fire('chora-projection');
    imagery?.set(enabled&&satellite.value);
    if(!restore&&state.edit.value)spec.globe=enabled;
    if(!restore)move({pitch:enabled&&map.getZoom()>=6?52:0,bearing:enabled?map.getBearing():0});
    refresh();
  }
  function home(){
    follow.value=false;
    const center=current.value?camera(current.value):spec.center;
    move({center:center??getMap().getCenter(),zoom:Math.min(spec.zoom??8,12),bearing:0,pitch:globe.value?48:0});
  }
  function world(){
    follow.value=false;
    move({center:[getMap().getCenter().lng,40],zoom:1.08,pitch:0,bearing:0});
  }
  function pathFor(d,player=clock.value,limit=1){
    if(!player)return [d.position];
    return track(player.frames,player.index.value,d.key,motion.matches?0:player.fraction.value,limit);
  }
  function focus(){
    if(!current.value)return;
    const center=camera(current.value);
    manual();
    getMap().jumpTo({center,zoom:closeZoom(),bearing:globe.value?32:0,pitch:globe.value?closePitch():0});
  }
  function attach(){
    imagery=surface(getMap(),message=>notice.value=message,motion);
    distant.value=getMap().getZoom()<10;
    ready.value=true;
    getMap().on('zoom',moving);
    getMap().on('chora-pause-tour',interrupt);
    if(spec.globe)switchMode(true,true);
    if(!ships.value)return;
    selected.value=settings.value?.selected??state.adapters.aisReplay?.preferred??choices.value[0]?.key??'';
    if(!current.value)selected.value=choices.value[0]?.key??'';
    if(state.adapters.aisReplay?.globe)switchMode(true);
  }
  function interrupt(){auto.stop();follow.value=false}
  watch(()=>spec.globe,value=>{
    if(ready.value&&!!value!==globe.value)switchMode(!!value,true);
  });
  let started=false;
  watch([clock,ready],([player,loaded])=>{
    if(!loaded||!player||!settings.value)return;
    selected.value=settings.value.selected??choices.value[0]?.key??'';
    follow.value=!!settings.value.follow&&!!current.value;
    if(follow.value&&!spec.keepCamera)getMap().jumpTo({center:camera(current.value)});
    refresh();
    if(!started&&settings.value.director&&globe.value&&current.value&&!state.edit.value&&!motion.matches&&!document.hidden){
      started=true;
      manual();
      auto.toggle();
    }
  },{flush:'post'});
  watch(()=>settings.value?.rate,rate=>{if(clock.value)clock.value.rate.value=rate??20});
  watch([current,choices],([d])=>{
    if(!d){
      interrupt();
      selected.value=choices.value[0]?.key??'';
      if(ready.value&&choices.value.length===1&&!motion.matches)focus();
    }
  });
  watch(()=>state.pickFor(spec.id)?.values?.[0],key=>{
    if(fleet.value.some(d=>d.key===key)){selected.value=key;if(follow.value)focus()}
  });
  watch(()=>clock.value?.time.value,()=>{
    if(!ready.value||!ships.value)return;
    auto.skipGap();
    if(follow.value&&current.value){
      if(orbit.value)return;
      getMap().jumpTo({center:camera(current.value)});
      if(!profile.value&&ships.value.label)return; // moveend already rebuilt the labelled layer
    }
    refresh();
  });
  onBeforeUnmount(()=>{auto.stop();stopOrbit();imagery?.dispose();getMap()?.off('zoom',moving);getMap()?.off('chora-pause-tour',interrupt);ready.value=false});
  function decorate(config,data,list){
    const infer=!config.voyage&&config.id!==ships.value?.id;
    if(infer&&(!globe.value||config.type!=='Point'))return data;
    const v=infer?renderProfile(state.p.sources.find(s=>s.id===config.source),state.data.value[config.source]):config.voyage;
    if(infer&&!v)return data;
    const player=infer?undefined:state.ais??state.voyages.clocks.get(config.id)?.clock;
    if(!config.labelColor&&spec.background==='dark')config.labelColor='#e2f7ff';
    const nearby=globe.value&&getMap().getZoom()>=10?getMap().getBounds():null;
    const moved=data.map(d=>{
      if(d.group)return d;
      if(infer)return {...d};
      const fix=pathFor(d,player).at(-1)??d.position;
      const point=fix.slice(0,2);
      const path=!globe.value||nearby?.contains(point)?pathFor(d,player,Infinity):[point];
      return {...d,path:globe.value?path:path.map(p=>p.slice(0,2)),position:globe.value?fix:point,geometry:{...d.geometry,coordinates:point}};
    });
    const id=config.id,opacity=config.opacity??0.85;
    const zoom=getMap().getZoom();
    const overview=!infer&&globe.value&&zoom<10&&player&&v?.trail;
    let tracks=overview?routes(player.frames):moved.filter(d=>d.path?.length>1);
    if(overview&&state.filters.size){
      const keys=new Set(moved.map(d=>d.key));
      tracks=tracks.filter(d=>keys.has(d.key));
    }
    if(tracks.length&&(!v||v.trail)){
      const width=(v?.width??3)*(overview?0.31:1);
      const stroke=(suffix,multiplier,color,alpha)=>new PathLayer({id:id+suffix,data:tracks,getPath:d=>d.path,
        jointRounded:true,capRounded:true,getColor:color,widthUnits:'pixels',getWidth:width*multiplier,opacity:opacity*alpha});
      if(globe.value)list.push(stroke(':aura',4,[0,155,255],0.08),stroke(':bloom',2,[0,240,255],0.22));
      list.push(stroke(':wake',1,[31,245,224],overview?0.64:1));
      if(globe.value)list.push(stroke(':core',0.35,[214,255,255],overview?0.45:1));
    }
    if(!globe.value)return moved;
    if(config.id===ships.value?.id&&selected.value&&zoom<13){
      list.push(new ScatterplotLayer({id:id+':target',data:moved.filter(d=>d.key===selected.value),
        getPosition:position,radiusUnits:'pixels',getRadius:13,filled:false,stroked:true,
        getLineWidth:1.6,lineWidthUnits:'pixels',getLineColor:[255,199,72],opacity}));
    }
    if(zoom<10){
      config.size=zoom<5?1.6:zoom<7?2.4:3.5;
      config.width=0.65;
      list.push(new ScatterplotLayer({id:id+':beacons',data:moved,getPosition:position,radiusUnits:'pixels',
        getRadius:config.size*2.5,getFillColor:[44,227,255,42],opacity}));
    }
    if(zoom<9||v?.model==='off')return moved;
    const mobile=mobileModels[v?.model];
    if(mobile){
      const frame=player?.frames[player.index.value];
      const visible=moved.filter(d=>!d.group&&getMap().getBounds().contains(d.position.slice(0,2)));
      for(const d of visible)d.modelOffset=46;
      const scale=(v.scale??1)*Math.max(1,mobile.scale*2**Math.min(1,mobile.zoom-zoom));
      if(visible.length)list.push(new SimpleMeshLayer({
        id:id+':'+v.model,mesh:transportMesh(v.model),data:visible,getPosition:position,
        getOrientation:d=>[0,90-(d.observedBearing??d.row[config.bearing]??frame?.bearings?.get(d.key)??0),0],sizeScale:scale,
        getColor:[255,255,255],pickable:config.click!==false,opacity:1,
        material:{ambient:.76,diffuse:.62,shininess:22}
      }));
      return moved;
    }
    const bounds=getMap().getBounds(),models=state.adapters.aisReplay?.meshes??loadFleet();
    if(!models)return moved;
    const near=moved.filter(d=>!d.group&&bounds.contains(d.position));
    const scale=(v?.scale??1)*Math.max(1,2**(12-zoom));
    const offset=Math.min(85,Math.max(28,12*2**(getMap().getZoom()-12)));
    for(const d of near)d.hull=modelKind(d,v);
    for(const d of near)d.factor=zoom>=12?berthScale(d,near,scale):1;
    const orientation=d=>[0,-90-(d.observedBearing??d.row[config.bearing]??d.row.heading??d.row.cog??0),0];
    const timer=motion.matches?0:(player?.time.value??0);
    if(zoom>=12&&satellite.value){
      for(const [kind,mesh] of Object.entries(models)){
        const visible=near.filter(d=>d.hull===kind);
        if(visible.length)list.push(new ReflectionLayer({id:id+':mirror:'+kind,mesh,data:visible,getPosition:position,
          getOrientation:orientation,getScale:d=>[d.factor,d.factor,-0.86*d.factor],getColor:[255,255,255,Math.floor((timer%18000)/18000*255)],
          sizeScale:scale,pickable:false,opacity:opacity*0.57,parameters:{depthWriteEnabled:false},
          material:{ambient:0.86,diffuse:0.3,shininess:1}}));
      }
    }
    if(zoom>=12&&player){
      const {lines,spray}=foamOf(near,scale,motion.matches?0:player.time.value);
      if(lines.length)list.push(
        new PathLayer({id:id+':foam',data:lines,getPath:d=>d.path,getColor:d=>[203,246,255,d.alpha],
          widthUnits:'pixels',getWidth:d=>d.width,capRounded:true,opacity}),
        new ScatterplotLayer({id:id+':spray',data:spray,getPosition:d=>d.point,getFillColor:d=>[221,250,255,d.alpha],
          radiusUnits:'meters',getRadius:d=>d.radius*scale,radiusMaxPixels:4,opacity}));
    }
    for(const [kind,mesh] of Object.entries(models)){
      const visible=near.filter(d=>d.hull===kind);
      for(const d of visible)d.modelOffset=Math.max(20,offset*d.factor);
      if(visible.length)list.push(new WaterlineLayer({id:id+':'+kind,mesh,data:visible,getPosition:position,
        getOrientation:orientation,getScale:d=>[d.factor,d.factor,d.factor],getColor:[255,255,255],sizeScale:scale,
        pickable:config.click!==false,opacity,material:{ambient:0.54,diffuse:0.72,shininess:28}}));
    }
    return moved;
  }
  const shipOptions=computed(()=>choices.value.map(d=>h('option',{value:d.key},d.row[ships.value?.label]??d.row.title??d.key)));
  function timeline(){
    const {time,playing,rate,start,end,index,frames,play,pause,seek}=clock.value;
    function toggle(){
      if(playing.value){pause();remember({cursor:Math.round(time.value)})}
      else play();
    }
    const options=shipOptions.value;
    const multiDay=Math.floor(start/86400000)!==Math.floor(end/86400000);
    const stamp=t=>(multiDay?new Date(t).toISOString().slice(5,10)+' ':'')+clockText(t);
    const summary=frames[index.value+1]?.jumps?.has(current.value?.key)?'船位跳变 · 暂停插值':frames[index.value+1]?.split?'采样间隔过长 · 暂停插值':globe.value&&distant.value&&settings.value?.trail?'全时段航迹':settings.value?.trail===false?'轨迹已关闭':'游标前航迹';
    return h('section',{class:'ge-clock',onPointerdown:()=>auto.stop(),onKeydown:()=>auto.stop(),'aria-label':profile.value?'移动对象回放':'AIS 历史回放'},[
      h('div',[button(playing.value?'暂停':'播放',toggle,true),
        h('b',stamp(time.value)+' UTC'),profile.value&&current.value&&pathFor(current.value).at(-1)?.length===3?h('b','高度 '+Math.round(pathFor(current.value).at(-1)[2])+' m'):null,h('span',{class:'ge-start'},stamp(start)),
        h('input',{type:'range','aria-label':'快照时间',min:start,max:end,step:1000,value:time.value,
          onChange:()=>remember({cursor:Math.round(time.value)}),onInput:e=>{pause();seek(Number(e.target.value))}}),
        h('span',{class:'ge-end'},stamp(end)),h('select',{'aria-label':'回放速度',value:rate.value,onChange:e=>{rate.value=Number(e.target.value);remember({rate:rate.value})}},
          rates.map(n=>h('option',{value:n},n+'×')))]),
      h('div',[h('select',{'aria-label':profile.value?'跟随目标':'跟随船舶',value:selected.value,onChange:e=>{
        selected.value=e.target.value;remember({selected:selected.value});focus();
      }},[h('option',{value:''},profile.value?'选择目标':'选择船舶'),...options]),
        button(follow.value?'停止跟随':'镜头跟随',()=>{follow.value=!follow.value;remember({selected:selected.value,follow:follow.value});if(follow.value)focus()},follow.value,!current.value),
        globe.value?button(orbit.value?'停止环绕':'环绕',toggleOrbit,orbit.value,!current.value||motion.matches):null,
        button(profile.value?'区域':'船区',home),h('span',current.value?.row.sog!=null?current.value.row.sog+' 节':''),h('span',fleet.value.length+(profile.value?' 个目标 · ':' 艘 · ')+(index.value+1)+' / '+frames.length+' 帧')]),
      h('small',[phase.value?h('b','自动运镜 · '+phase.value+'　'):null,summary,profile.value?' · 采样间插值 · '+profile.value.label+'模型示意':' · 采样间插值 · 船模与浪花示意',state.ais?' · Fintraffic / digitraffic.fi · CC BY 4.0':'']),
      multiDay?h('small',clock.value.source.name):null
    ]);
  }
  function panel(){
    if(!ready.value)return null;
    return [h('style',css),h('nav',{class:'ge-mode','data-globe':String(globe.value),onClick:e=>{
      if(!e.target.closest('[data-director]'))auto.stop();
    },'aria-label':'地图视图'},[
      button('二维',()=>switchMode(false),!globe.value),button('三维地球',()=>switchMode(true),globe.value),
      globe.value?button('卫星',toggleImage,satellite.value):null,
      globe.value&&ships.value?button(profile.value?'全览':'全船',overview,false,!fleet.value.length):null,
      globe.value?button('全球',world):null,
      globe.value&&ships.value&&clock.value?h('button',{type:'button','data-director':'','aria-pressed':!!phase.value,
        disabled:!current.value||motion.matches,title:motion.matches?'已启用减少动态效果':undefined,
        onClick:()=>{manual();auto.toggle()}},phase.value?'停止运镜':'自动运镜'):null ]),phase.value==='加载地球'?h('div',{class:'ge-loading',role:'status'},'正在加载全球影像…'):null,notice.value?h('span',{class:'ge-notice',role:'status'},notice.value):null,problem.value?h('div',{class:'ge-clock',role:'alert'},problem.value):
        ships.value&&clock.value?timeline():null];
  }
  return {board,attach,capture,interrupt,panel,decorate,view,toggle:()=>switchMode(!globe.value)};
}
