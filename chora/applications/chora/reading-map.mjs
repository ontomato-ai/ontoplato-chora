import {reactive,h,defineComponent,ref,shallowRef,onMounted,onBeforeUnmount,watch} from 'vue';
import {VectorTile} from '@mapbox/vector-tile';
import Pbf from 'pbf';
import {overviewReader} from '../../src/base-overview.mjs';
import {shape} from '../../src/multi/model.mjs';

import {readableNodes,projected,readerControls,viewGroups,renderSymbol,colors} from './reading-widgets.mjs';
// Unsupported encodings must be rendered by the complete workspace.
export function pointScene({plan,data}){
 const map=plan.maps[0];
 if(plan.maps.length!==1||map.globe||map.provider!=='planet'||map.center||map.pitch||!readableNodes(plan)||
   plan.links.length||plan.relations.length||!plan.layers.length)return;
 return pointOverview({plan,data},true);
}

export function pointOverview({plan,data},strict=false){
 const map=plan.maps[0];
 if(plan.maps.length!==1||map.globe||map.provider!=='planet'||map.center||map.pitch||!plan.layers.length)return;
 const layers=[];
 for(const layer of plan.layers){
   if(layer.type!=='Point'||layer.map!==map.id||((layer.adaptive||layer.bearing)&&!layer.nameField)||
     strict&&Object.keys(layer).some(k=>!['id','source','map','name','color','type','live','liveNote','category','nameField','bearing','adaptive','velocity','infoFields','infoTitle'].includes(k)))return;
   const source=plan.sources.find(s=>s.id===layer.source);
   if(source?.kind!=='ontology')return;
   const points=[],color=colors(layer,data[source.id]);
   for(const row of data[source.id]){
     const g=shape(row,source);
     if(g?.type!=='Point'||row[source.key]==null)return;
     const [lng,lat]=g.coordinates;
     if(Math.abs(lat)>85.05112878)return;
     points.push({...projected([lng,lat]),row,key:row[source.key],geometry:g,value:1,color:color(row)});
   }
   if(!points.length)return;
   layers.push({layer,source,points});
 }
 return {title:plan.title,layers,nodes:plan.nodes,stamp:layers[0].points[0].row[layers[0].layer.live]};
}

export function fit(layers,w,h){
 let left=1,right=0,top=1,bottom=0;
 for(const {points} of layers)for(const {x,y} of points){
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
 }
 return {x:(left+right)/2,y:(top+bottom)/2,scale:Math.min(512*2**15,
   Math.max(1,w-88)/(right-left||Number.EPSILON),Math.max(1,h-88)/(bottom-top||Number.EPSILON))};
}

let localAtlas;
// Only immutable, built-in land/lake paths. No private tiles or scene state.
// The finite embedded atlas bounds the cache for this module instance.
const overviewPaths=new Map();
export function atlas(redraw){
 const tiles=new Map(),controller=new AbortController();
 const source=typeof CHORA_READER_ATLAS==='undefined'?null:(localAtlas??=JSON.parse(CHORA_READER_ATLAS));
 async function load(key){
   tiles.set(key,null);
   try{
     const {data}=await overviewReader(source)({url:'choraoverview://world/'+key},controller);
     const tile=new VectorTile(new Pbf(new Uint8Array(data)));
     const paths=[];
     for(const name of ['land','lakes']){
       const layer=tile.layers[name];
       if(!layer)continue;
       const path=new Path2D();
       for(let i=0;i<layer.length;i++)for(const ring of layer.feature(i).loadGeometry()){
         ring.forEach(({x,y},j)=>path[j?'lineTo':'moveTo'](x/layer.extent,y/layer.extent));
         path.closePath();
       }
       paths.push({name,path});
     }
     if(!controller.signal.aborted){overviewPaths.set(key,paths);tiles.delete(key);redraw()}
   }catch{if(!controller.signal.aborted){tiles.set(key,false);redraw()}}
 }
 function draw(ctx,view,w,h){
   if(!source)return '概览不可用';
   const z=Math.max(0,Math.min(source.maxzoom,Math.floor(Math.log2(view.scale/512))));
   const n=2**z,size=view.scale/n;
   const x0=w/2-view.x*view.scale,y0=h/2-view.y*view.scale;
   let state='自然地球概览';
   ctx.fillStyle='#d0e5ed';ctx.fillRect(0,0,w,h);
   for(let x=0;x<n;x++)for(let y=0;y<n;y++){
     const a=x0+x*size,b=y0+y*size;
     if(a>w||b>h||a+size<0||b+size<0)continue;
     const key=[z,x,y].join('/');
     if(!overviewPaths.has(key)&&!tiles.has(key))void load(key);
     const paths=overviewPaths.get(key)??tiles.get(key);
     if(!paths){state=paths===false?'概览不可用':'概览加载中';continue}
     ctx.save();ctx.translate(a,b);ctx.scale(size,size);
     ctx.beginPath();ctx.rect(0,0,1,1);ctx.clip();
     for(const {name,path} of paths){ctx.fillStyle=name==='land'?'#f1f1e9':'#d0e5ed';ctx.fill(path,'evenodd')}
     ctx.restore();
   }
   return state;
 }
 return {draw,dispose:()=>controller.abort()};
}

export const ReadingMap=defineComponent({props:['scene','close','editor','restore','mobileView','loadMobile'],setup(p,{expose}){
 const canvas=ref(),selected=shallowRef(),hidden=reactive(new Set()),base=ref(''),zoom=ref('');
 let camera,observer,drag,screen=[],frame;
 const background=atlas(schedule),grouped=viewGroups();
 const ui=readerControls(p,selected,schedule,reset);
 const three=ref(false),issue=ref('');
 let savedView=p.restore?.view,deadline;
 function fail(){three.value=false;issue.value='三维加载失败，已返回二维'}
 function change(){
   issue.value='';three.value=!three.value;
   if(three.value&&!p.mobileView){
     p.loadMobile();
     deadline=setTimeout(()=>{if(three.value&&!p.mobileView)fail()},15000);
   }else clearTimeout(deadline);
 }
 if(p.restore?.three)change();
 watch(selected,(next,old)=>{
   if(!three.value&&old&&(next?.source.id!==old.source.id||next.row[next.source.key]!==old.row[old.source.key]))savedView=undefined;
 });
 onBeforeUnmount(()=>clearTimeout(deadline));
 function layers(){
   const list=p.scene.layers;
   return p.scene.nodes.length?[{...list[0],points:ui.filtered.value}]:list;
 }
 function selectKey(sourceId,key){
   const group=layers().find(l=>l.source.id===sourceId);
   const row=group?.points.find(pt=>pt.key===key)?.row;
   selected.value=row?{source:group.source,row}:null;
 }
 expose({snapshot(){
   const point=selected.value;
   return {three:three.value,view:savedView,camera:camera&&{...camera},hidden:[...hidden],query:ui.query.value,filter:ui.filter.value,
     selection:point&&{source:point.source.id,key:point.row[point.source.key]},cursor:ui.cursor.value};
 }});
 if(p.restore){
   const saved=p.restore;
   camera=saved.camera&&{...saved.camera};
   for(const id of saved.hidden)hidden.add(id);
   ui.query.value=saved.query;
   ui.filter.value=saved.filter;
   if(saved.selection){
     selectKey(saved.selection.source,saved.selection.key);
     if(selected.value&&saved.cursor<ui.track.value.length)ui.cursor.value=saved.cursor;
   }
 }
 function trail(ctx,w,h){
   const samples=ui.track.value;
   if(!samples.length)return;
   const index=ui.cursor.value<0?samples.length-1:ui.cursor.value;
   ctx.save();ctx.beginPath();ctx.lineWidth=3;ctx.strokeStyle='#bf5135';
   let last;
   for(const [,lng,lat] of samples.slice(0,index+1)){
     last=projected([lng,lat]);
     ctx.lineTo(w/2+(last.x-camera.x)*camera.scale,h/2+(last.y-camera.y)*camera.scale);
   }
   ctx.stroke();ctx.restore();
   return {...last,bearing:samples[index][3]};
 }
 function schedule(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
 function draw(){
   const c=canvas.value;
   if(!c||!c.clientWidth||!c.clientHeight)return;
   const w=c.clientWidth,h=c.clientHeight,dpr=window.devicePixelRatio||1;
   const trace=p.scene.trace;
   trace?.mark('绘制开始');
   c.width=w*dpr;c.height=h*dpr;
   const ctx=c.getContext('2d');ctx.scale(dpr,dpr);
   camera??=fit(ui.filtered.value.length?layers():p.scene.layers,w,h);
   const {x,y,scale}=camera;
   base.value=background.draw(ctx,camera,w,h);
   trace?.mark('底图绘制');
   zoom.value=Math.log2(scale/512).toFixed(1);
   screen=[];
   const marker=trail(ctx,w,h);
   for(const {layer,source,points} of layers()){
     if(hidden.has(layer.id))continue;
     ctx.fillStyle=layer.color;ctx.strokeStyle='white';ctx.lineWidth=1;
     const visible=grouped(layer,points,Number(zoom.value),selected.value?.row);
     trace?.mark('聚合就绪');
     for(const pt of visible){
       const chosen=selected.value?.row===pt.row;
       const pos=chosen&&marker?marker:pt;
       const a=(pos.x-x)*scale+w/2,b=(pos.y-y)*scale+h/2;
       if(a<0||b<0||a>w||b>h)continue;
       screen.push({a,b,source,row:pt.row,group:pt.group,x:pt.x,y:pt.y});
       const symbol=chosen&&marker&&layer.bearing?{...pt,row:{...pt.row,[layer.bearing]:marker.bearing}}:pt;
       renderSymbol(ctx,symbol,layer,a,b,Number(zoom.value),chosen);
     }
   }
   c.dataset.points=screen.length;
   c.dataset.groups=screen.filter(pt=>pt.group).length;
   trace?.mark('要素绘制');
   if(base.value!=='概览加载中')trace?.finish(base.value==='概览不可用'?'底图降级':'轻量地图');
 }
 function resize(factor,a=canvas.value.clientWidth/2,b=canvas.value.clientHeight/2){
   const old=camera.scale;
   camera.scale=Math.min(512*2**22,Math.max(256,old*factor));
   camera.x+=(a-canvas.value.clientWidth/2)*(1/old-1/camera.scale);
   camera.y+=(b-canvas.value.clientHeight/2)*(1/old-1/camera.scale);
   draw();
 }
 function down(e){
   if(!camera)return;
   e.target.setPointerCapture(e.pointerId);
   drag={x:e.clientX,y:e.clientY,start:{...camera}};
 }
 function move(e){
   if(!drag)return;
   camera.x=drag.start.x-(e.clientX-drag.x)/camera.scale;
   camera.y=drag.start.y-(e.clientY-drag.y)/camera.scale;
   schedule();
 }
 function choose(pt){
   if(pt?.group){camera.x=pt.x;camera.y=pt.y;resize(4);return}
   selected.value=pt;draw();
 }
 function up(e){
   if(!drag)return;
   if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4){
     choose(screen.findLast(pt=>Math.hypot(pt.a-e.offsetX,pt.b-e.offsetY)<(pt.group?14:9)));
   }
   drag=null;
 }
 function keys(e){
   if(!camera)return;
   const dx={ArrowLeft:-1,ArrowRight:1}[e.key],dy={ArrowUp:-1,ArrowDown:1}[e.key];
   if(dx||dy){
     e.preventDefault();camera.x+=(dx||0)*50/camera.scale;camera.y+=(dy||0)*50/camera.scale;draw();
   }else if(e.key==='Enter'&&screen.length){
     choose(screen[(screen.findIndex(pt=>pt.row===selected.value?.row)+1)%screen.length]);
   }else if(e.key==='Escape'){selected.value=null;draw()}
 }
 function reset(){savedView=undefined;camera=null;selected.value=null;draw()}
 function toggle(id){if(!hidden.delete(id))hidden.add(id);selected.value=null;draw()}
 onMounted(()=>{p.scene.trace?.mark('地图挂载');observer=new ResizeObserver(()=>{
     const c=canvas.value,dpr=window.devicePixelRatio||1;
     if(c&&(c.width!==Math.floor(c.clientWidth*dpr)||c.height!==Math.floor(c.clientHeight*dpr)))schedule();
   });observer.observe(canvas.value);draw()});
 watch(()=>p.scene,()=>{
   const old=selected.value;
   if(old)selectKey(old.source.id,old.row[old.source.key]);
   draw();
 });
 onBeforeUnmount(()=>{observer?.disconnect();cancelAnimationFrame(frame);background.dispose()});
 const button=(text,onClick)=>h('button',{type:'button',onClick},text);
 return ()=>h('section',{class:'xp-board chora-reading chora-canvas'},[
   h('header',[h('strong',p.scene.title),p.scene.stamp&&h('span','快照 '+p.scene.stamp),issue.value&&h('span',issue.value),p.loadMobile&&button(three.value?(p.mobileView?'二维':'取消加载三维'):'三维',change),button('详细底图与编辑',p.editor),button('收起地图',p.close)]),
   ui.render('top'),
   h('div',{class:'cr-layers'},layers().map(({layer,points})=>h('label',{key:layer.id},[
     h('input',{type:'checkbox',checked:!hidden.has(layer.id),onChange:()=>toggle(layer.id)}),
     h('i',{style:{background:layer.color}}),h('span',layer.name),' · '+points.length]))),
   h('div',{class:'cr-body'},[h('div',{class:'cr-surface'},[
     h('canvas',{ref:canvas,style:{visibility:three.value&&p.mobileView?'hidden':'visible'},tabindex:0,onKeydown:keys,'aria-label':'地图，方向键平移，回车查看下一点，Esc 关闭详情',onPointerdown:down,onPointermove:move,onPointerup:up,
       onPointercancel:()=>{drag=null},onWheel:e=>{e.preventDefault();resize(e.deltaY<0?1.3:1/1.3,e.offsetX,e.offsetY)}}),
     three.value&&p.mobileView?h(p.mobileView,{all:p.scene.layers,groups:layers().filter(g=>!hidden.has(g.layer.id)),selected:selected.value,
       samples:ui.track.value,cursor:ui.cursor.value,camera,view:savedView,remember:v=>{savedView=v},fail,
       pick:(source,row)=>{selected.value=row?{source,row}:null;schedule()}}):h('nav',[button('放大',()=>resize(2)),button('缩小',()=>resize(.5)),button('全览',reset)]),
     !(three.value&&p.mobileView)&&h('small',[base.value,' · Z',zoom.value]),
     selected.value&&!ui.node('ChoraInfoCard')&&h('aside',[button('关闭详情',()=>{selected.value=null;draw()}),
       ...Object.entries(selected.value.source.display.labels).map(([k,label])=>h('div',[label+' · ',String(selected.value.row[k]??'—')]))])
   ]),ui.render('right')])
 ]);
}});
