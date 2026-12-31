import {openMap} from './basemap.mjs';
import {types,speedText} from './ais.mjs';
const DEG=Math.PI/180;
const ship=new Path2D('M0 -10 L5 -2 L5 7 L0 5 L-5 7 L-5 -2 Z');
const diamond=new Path2D('M0 -6 L5 0 L0 6 L-5 0 Z');
const berth=new Path2D();
berth.arc(0,0,4.3,0,Math.PI*2);
export const regions={
  '芬兰湾':[[23.34,59.31],[26.53,60.38]],
  '赫尔辛基':[[24.72,60.07],[25.26,60.24]],
  '塔林':[[24.52,59.39],[25.15,59.6]],
  '全部船位':[[17,58.7],[30.6,66]]
};
function geometry(row){
  const angle=row.cog??row.heading;
  return {shape:[1,5].includes(row.navStat)?berth:angle===null?diamond:ship,radians:(angle??0)*DEG};
}
function symbol(ctx,{x,y,row},selected,scale){
  const {shape,radians}=geometry(row);
  ctx.save();
  ctx.translate(x,y);
  if(selected){
    ctx.beginPath();ctx.arc(0,0,19,0,Math.PI*2);
    ctx.fillStyle='#ffffffa8';ctx.fill();
    ctx.strokeStyle='#152f56';ctx.lineWidth=1.8;ctx.stroke();
  }
  ctx.rotate(radians);
  ctx.scale(scale,scale);
  ctx.fillStyle=types[row.category];
  ctx.lineJoin='round';
  ctx.lineWidth=2.6;ctx.strokeStyle='#ffffffeb';ctx.stroke(shape);
  ctx.fill(shape);
  ctx.lineWidth=0.8;ctx.strokeStyle='rgba(8,38,67,.51)';ctx.stroke(shape);
  ctx.restore();
}
function drawPath(ctx,map,route){
  for(const path of route.paths){
    const points=path.map(c=>map.project(c));
    ctx.beginPath();
    for(const p of points)ctx.lineTo(p.x,p.y);
    ctx.lineJoin='round';ctx.lineCap='round';
    ctx.strokeStyle='#ffffff';ctx.lineWidth=5;ctx.stroke();
    ctx.strokeStyle='#1254bb';ctx.lineWidth=2.4;ctx.stroke();
    for(const p of points){
      ctx.beginPath();ctx.arc(p.x,p.y,2.9,0,Math.PI*2);
      ctx.fillStyle='#fff';ctx.fill();
      ctx.strokeStyle='#1254bb';ctx.lineWidth=1.4;ctx.stroke();
    }
  }
}
function tag(ctx,point,width,height){
  const {row,x,y}=point;
  ctx.font='600 12px system-ui,sans-serif';
  const title=(row.name??row.mmsi)+(row.sog===null?'':'   '+speedText(row.sog)+' kn');
  const w=Math.ceil(ctx.measureText(title).width)+18;
  const left=Math.max(4,Math.min(width-w-4,x-w/2)),top=y>116?y-55:y+25;
  if(top+27>height)return;
  ctx.fillStyle='#122e47';ctx.beginPath();ctx.roundRect(left,top,w,26,5);ctx.fill();
  ctx.fillStyle='white';ctx.fillText(title,left+9,top+17);
}
function graticule(ctx,map,w,h){
  const {lng:a,lat:b}=map.unproject([0,0]),{lng:c,lat:d}=map.unproject([w,h]);
  const step=[.01,.025,.05,.1,.25,.5,1,2,5,10].find(s=>s*w/(c-a)>100)??10;
  ctx.strokeStyle='rgba(39,97,130,.10)';ctx.lineWidth=1;
  ctx.beginPath();
  for(let x=Math.ceil(a/step)*step;x<c;x+=step){
    const u=Math.round(map.project([x,0]).x)+.5;ctx.moveTo(u,0);ctx.lineTo(u,h);
  }
  for(let y=Math.ceil(d/step)*step;y<b;y+=step){
    const v=Math.round(map.project([0,y]).y)+.5;ctx.moveTo(0,v);ctx.lineTo(w,v);
  }
  ctx.stroke();
}
function painter(map,canvas,scene){
  const ctx=canvas.getContext('2d');
  return ()=>{
    const w=canvas.clientWidth,h=canvas.clientHeight,ratio=window.devicePixelRatio||1;
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,w,h);
    graticule(ctx,map,w,h);
    const {features,selected,route,hover}=scene;
    const visible=[];
    for(const f of features){
      const {x,y}=map.project(f.position);
      if(x>=0&&y>=0&&x<=w&&y<=h)visible.push({x,y,row:f.row});
    }
    const current=visible.find(p=>p.row.mmsi===selected);
    if(route?.paths.length)drawPath(ctx,map,route);
    const scale=map.getZoom()>=9?1:map.getZoom()>=7?.82:.58;
    for(const p of visible)if(p!==current)symbol(ctx,p,false,scale);
    if(current)symbol(ctx,current,true,1.35);
    const focused=visible.find(p=>p.row.mmsi===hover)??current;
    if(focused)tag(ctx,focused,w,h);
    scene.visible=visible;scene.scale=scale;
  };
}
function extent(path){
  const xs=path.map(p=>p[0]),ys=path.map(p=>p[1]);
  return [[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]];
}
export function mountChart(host,style,events){
  const map=openMap(host,style,()=>fit(regions['芬兰湾'])),canvas=document.createElement('canvas');
  canvas.className='vessel-symbols';
  canvas.setAttribute('aria-hidden','true');
  map.getCanvasContainer().append(canvas);
  const scene={features:[],visible:[]},draw=painter(map,canvas,scene);
  function fit(bounds,maxZoom=12,forTrack=false){
    if(!bounds)return;
    const small=host.clientWidth<740;
    const narrow=host.clientWidth<=640;
    const bottom=forTrack&&narrow?Math.min(274,host.clientHeight*.42):78;
    const pad={left:small?23:50,right:forTrack&&!narrow?Math.min(330,host.clientWidth*.34):small?23:62,
      top:Math.min(forTrack?122:90,host.clientHeight*.24),bottom:Math.min(bottom,host.clientHeight*.45)};
    map.fitBounds(bounds,{padding:pad,maxZoom,duration:0});
  }
  function hits(point){
    // Prefer the painted shape to the nearest centre, especially in a crowded port.
    const ctx=canvas.getContext('2d'),options=[];
    ctx.save();ctx.resetTransform();
    for(const [order,p] of scene.visible.entries()){
      const dx=point.x-p.x,dy=point.y-p.y,d=Math.hypot(dx,dy);
      if(d>14)continue;
      const id=p.row.mmsi,selected=id===scene.selected;
      const {shape,radians}=geometry(p.row);
      const scale=selected?1.35:scene.scale,a=Math.cos(radians)/scale,b=Math.sin(radians)/scale;
      const inside=ctx.isPointInPath(shape,dx*a+dy*b,dy*a-dx*b);
      options.push({id,d,rank:inside?(selected?Infinity:order+1):0});
    }
    ctx.restore();
    return options.sort((a,b)=>b.rank-a.rank||a.d-b.d);
  }
  function report(){
    draw();
    events.bounds(scene.visible.map(p=>p.row.mmsi));
  }
  map.on('mousemove',e=>{
    const id=hits(e.point)[0]?.id;
    if(id===scene.hover)return;
    scene.hover=id;map.getCanvas().style.cursor=id?'pointer':'';draw();
  });
  map.on('mouseout',()=>{scene.hover=null;draw()});
  map.on('click',e=>{
    const options=hits(e.point);
    events.select(options[0]?.id??null);
  });
  map.on('movestart',e=>{if(e.originalEvent)events.moved()});
  map.on('move',draw);map.on('moveend',report);
  map.on('error',()=>events.error('部分底图暂不可用，船位数据已保留。'));
  map.on('webglcontextlost',()=>events.error('图形渲染已中断，请重新打开地图。'));
  map.on('webglcontextrestored',()=>{events.error('');report()});
  const observer=new ResizeObserver(()=>{map.resize();report()});
  observer.observe(host);
  return {
    fit,
    around(row){map.jumpTo({center:[row.lon,row.lat],zoom:Math.max(10,map.getZoom())})},
    focus(points,forTrack=false){fit(extent(points),12.5,forTrack)},
    zoom(by){map.zoomTo(map.getZoom()+by,{duration:0})},
    update(features,selected,route){Object.assign(scene,{features,selected,route,hover:null});report()},
    camera(){return {center:map.getCenter().toArray(),zoom:map.getZoom()}},
    restore(camera){map.jumpTo(camera)},
    dispose(){observer.disconnect();map.remove()}
  };
}
