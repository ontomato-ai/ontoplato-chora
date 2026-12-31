import {gap,minimum,span,parts,maxFrameHeight,collisions} from '../src/multi/free-geometry.mjs';
import {placement} from './optimize.mjs';

export function role(n){
 if(!n.component)return '地图';
 if(/Table$/.test(n.component))return '明细';
 if(/Control$/.test(n.component))return '筛选';
 if(/Comparative/.test(n.component))return '对比';
 if(/Formula$/.test(n.component))return '指标';
 return '图表';
}

// Infer purpose from bound operations; never rely on titles or object IDs.
export function purpose(p){
 const bound=new Set((p.layers??[]).map(l=>l.source).filter(Boolean));
 const linked=p.nodes.filter(n=>!bound.size||bound.has(n.source));
 if(linked.some(n=>role(n)==='对比')||p.maps.length>1)return '空间对比';
 if(linked.some(n=>role(n)==='筛选')&&linked.some(n=>role(n)==='明细'))return '筛选定位与明细';
 if(linked.some(n=>role(n)==='图表'))return '空间分布与统计';
 if(linked.some(n=>role(n)==='指标'))return '指标概览';
 return '地图浏览';
}

// Rows in different columns can use the same vertical space. Resolve the
// actual content heights before ranking, preserving the original row order.
export function pack(p,base,heights){
 const result=new Map([...base].filter(([,b])=>b.locked));
 const items=parts(p).sort((a,b)=>base.get(a.id).y-base.get(b.id).y);
 for(const n of items){
   const b=base.get(n.id);
   if(b.locked)continue;
   const h=Math.max(minimum(n).h,Math.min(maxFrameHeight,Math.ceil(heights.get(n.id)??b.h)));
   let y=0;
   for(const f of [...result.values()].sort((a,b)=>a.y-b.y)){
     if(f.x>=b.x+b.w||b.x>=f.x+f.w||y+h+gap<=f.y)continue;
     y=Math.max(y,f.y+f.h+gap);
   }
   result.set(n.id,{...b,y,h});
 }
 return result;
}

function splitPossible(p,boxes){
 return p.maps.some(m=>{
   const a=boxes.get(m.id);
   return p.nodes.some(n=>{
     const b=boxes.get(n.id);
     return (b.x>=a.x+a.w||a.x>=b.x+b.w)&&b.y<a.y+a.h&&a.y<b.y+b.h;
   });
 });
}
function template(p,info,name){
 const split=name==='左右分栏';
 // Rich comparisons need the space of a chart, not a single-number tile.
 const base=placement(p,name,split);
 // Keep a measured side card wide enough to avoid rewrapping its heading.
 if(split&&p.maps.length===1&&![...base.values()].some(b=>b.locked)){
   const side=p.nodes.filter(n=>['筛选','对比','图表'].includes(role(n)));
   const map=base.get(p.maps[0].id);
   const minMap=minimum(p.maps[0]).w;
   const target=Math.max(...side.map(n=>(info.boxes.get(n.id)?.w??0)<info.width/2?info.boxes.get(n.id)?.w||0:0));
   const width=Math.min(span-minMap-gap,Math.max(span-map.w-gap,Math.ceil(span*target/info.width)));
   if(side.length&&Number.isFinite(width)){
     map.w=span-width-gap;
     for(const n of side)Object.assign(base.get(n.id),{x:span-width,w:width});
   }
 }
 // A collapsed summary should not push visible geography and rankings
 // below the fold when switching from docked to free layout.
 if(split&&info.viewport?.open===false){
   const rest=p.nodes.filter(n=>role(n)==='明细');
   const summary=p.nodes.filter(n=>role(n)==='指标');
   const last=Math.max(...[...base.values()].map(b=>b.y+b.h));
   for(const n of summary)base.get(n.id).y+=last;
   for(const n of rest)base.get(n.id).y+=last;
 }
 return base;
}

// Direct links, explicit filter targets and common sources identify results
// that should be readable while the user is working with a map.
function related(p,n){
 const inputs=[...p.maps,...(p.layers??[]),...p.nodes.filter(v=>role(v)==='筛选')];
 const ids=new Set(inputs.map(v=>v.id));
 if(p.links?.some(l=>[l.from,l.to].some(port=>port.split('.')[0]===n.id)&&
    [l.from,l.to].some(port=>ids.has(port.split('.')[0]))))return true;
 if(p.filterBindings?.some(b=>ids.has(b.from)&&b.scope==='targets'&&b.targets.includes(n.id)))return true;
 return !!n.source&&inputs.some(v=>v.source===n.source);
}

// Try a second split with a continuous side column. Pack only measured
// cards, keeping a header and at least one real result row in the free space.
function useSideSpace(p,base,info,heights,room){
 if(p.maps.length!==1||[...base.values()].some(b=>b.locked||b.group))return;
 const map=base.get(p.maps[0].id);
 const side=p.nodes.filter(n=>base.get(n.id).x>=map.x+map.w);
 if(!side.length)return;
 const column=base.get(side[0].id);
 side.forEach((n,i)=>{base.get(n.id).y=i});
 const used=()=>side.reduce((h,n)=>h+Math.max(minimum(n).h,heights.get(n.id)??base.get(n.id).h)+gap,0);
 const move=(n,h)=>{
   Object.assign(base.get(n.id),{x:column.x,w:column.w,y:used()});
   heights.set(n.id,h);
   side.push(n);
 };
 const details=p.nodes.filter(n=>role(n)==='明细'&&info.boxes.get(n.id)?.row)
   .sort((a,b)=>Number(related(p,b))-Number(related(p,a)));
 for(const n of details){
   const b=info.boxes.get(n.id),head=b.header+(info.chrome??0);
   const rows=Math.floor((room-used()-head)/b.row);
   if(rows>0&&room-used()>=minimum(n).h)move(n,Math.min(head+rows*b.row,heights.get(n.id)));
 }
 if(info.viewport?.open===false)return;
 for(const n of p.nodes.filter(v=>role(v)==='指标')){
   const h=heights.get(n.id);
   if(h&&used()+h<=room)move(n,h);
 }
}

function preferredSizes(p,base,info,room){
 const heights=new Map();
 for(const n of p.nodes){
   const box=info.boxes.get(n.id);
   if(!box)continue;
   if(role(n)!=='明细'){
     heights.set(n.id,(box.natural??box.content)+(info.chrome??0));
   }else if(box.row){
     const rows=Math.max(1,Math.floor((room/2-box.header)/box.row));
     heights.set(n.id,Math.min(box.content,box.header+rows*box.row)+(info.chrome??0));
   }
 }
 const start=pack(p,base,heights);
 for(const m of p.maps){
   const prior=info.mapAreas?.get(m.id);
   const reserve=(info.chrome??0)+(prior?.tools??0);
   const desired=prior?prior.draw+reserve:base.get(m.id).h;
   const available=room-start.get(m.id).y-gap;
   const target=Math.max(base.get(m.id).h,desired);
   heights.set(m.id,Math.max(minimum(m).h,Math.min(target,available)));
 }
 return heights;
}

function candidate(p,info,name,fill=false){
 const base=template(p,info,name);
 const room=info.canvasHeight??info.available;
 const heights=preferredSizes(p,base,info,room);
 if(fill)useSideSpace(p,base,info,heights,room);
 const boxes=pack(p,base,heights);
 if(collisions(boxes).size||name==='左右分栏'&&!splitPossible(p,boxes))return null;
 let lost=0,visible=0,depth=0,overflow=0,mapLoss=0,priorityLoss=0;
 const use=purpose(p);
 let detailLoss=0;
 const comparison=p.maps.length>1||p.maps.some(m=>m.syncGroup);
 for(const n of parts(p)){
   const f=boxes.get(n.id),b=info.boxes.get(n.id);
   const shown=Math.min(f.h,Math.max(0,room-f.y));
   const fraction=shown/f.h;
   if(b&&(b.visible??(b.y+b.h<=info.available))&&fraction<1)lost++;
   visible+=fraction;
   depth=Math.max(depth,f.y+f.h);
   if(b&&role(n)!=='明细')overflow+=Math.max(0,(b.natural??b.content)+(info.chrome??0)-f.h);
   if(!n.component){
     const area=info.mapAreas?.get(n.id);
     const draw=Math.max(0,shown-(info.chrome??0)-(area?.tools??0));
     const width=info.width*f.w/span;
     const priorHeight=Math.min(area?.draw??minimum(n).h,room);
     const priorWidth=area?.width||width;
     // Compare retained drawing area, excluding tools. Side columns can
     // force additional tool rows in synchronized map comparisons.
     mapLoss+=Math.max(0,priorHeight-draw*Math.min(1,width/priorWidth));
     if(comparison)mapLoss+=Math.max(0,priorWidth-width);
   }else if(role(n)==='明细'&&b?.row&&related(p,n)){
     const firstRow=b.header+b.row+(info.chrome??0);
     detailLoss+=Math.max(0,firstRow-shown)/firstRow;
   }else if(role(n)==='筛选'||role(n)==='对比'||(use==='空间分布与统计'&&role(n)==='图表')){
     priorityLoss+=1-fraction;
   }
 }
 return {boxes,name,overflow,lost,visible,depth,mapLoss,priorityLoss,detailLoss};
}
export function chooseLayout(p,info,choice){
 const options=[candidate(p,info,'左右分栏',true),...['左右分栏','上下分区','地图优先'].map(name=>candidate(p,info,name))].filter(Boolean);
 options.sort((a,b)=>a.overflow-b.overflow||
   (p.maps.length>1?a.mapLoss-b.mapLoss:0)||a.priorityLoss-b.priorityLoss||a.mapLoss-b.mapLoss||a.detailLoss-b.detailLoss||a.lost-b.lost||b.visible-a.visible||
   Number(b.name===choice)-Number(a.name===choice)||a.depth-b.depth);
 if(!options.length)throw Error('当前可用空间不足，请调整锁定位置后重试。');
 return options[0];
}
