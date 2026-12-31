import {plain} from '../src/multi/model.mjs';
import {frames,fitContent,parts,materialize,updateFrames,minimum,collisions} from '../src/multi/free-geometry.mjs';
import {limits} from '../src/multi/card-style.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {role,chooseLayout,purpose} from './layout-candidates.mjs';

export const keepLayout='保留现有结构优化';
export const rebuildLayout='整图重新排版';
const options=mode=>mode===keepLayout?['紧凑','均衡','展开']:['左右分栏','上下分区','地图优先'];

// Only local geometry and component kinds are sent, never raw labels or data.
export function measureLayout(work,p,mode){
 if(![keepLayout,rebuildLayout].includes(mode)||!work)throw Error('请在地图编辑区选择优化方式。');
 const rect=work.getBoundingClientRect();
 const available=Math.floor(work.ownerDocument.defaultView.innerHeight-rect.top);
 if(available<=0)throw Error('请先将地图编辑区滚动到可见位置。');
 const boxes=new Map();
 const stage=work.querySelector(':scope > .mx-stage');
 const scroll=stage?.querySelector('.fb-scroll');
 const panel=work.querySelector(':scope > .ce-object-panel');
 const tree=work.querySelector(':scope > .mc-tree');
 const overview=work.querySelector('.mc-overview');
 const viewport={width:work.closest('.mx').offsetWidth,height:available,tree:tree?.className,panel:panel?.className,open:overview?.open,boardHeight:scroll?.clientHeight,zoomMode:stage.querySelector('select[aria-label="画布缩放"]')?.value};
 const area=stage.offsetWidth+[...work.querySelectorAll(':scope > .mx-region')].reduce((v,a)=>v+a.offsetWidth,0);
 const chrome=(stage.querySelector('.fb-handle')?.offsetHeight||32)+2;
 const grid=scroll?.querySelector('.fb-grid');
 const zoom=grid?.offsetWidth?grid.getBoundingClientRect().width/grid.offsetWidth:1;
 const visible=scroll?Math.min(scroll.clientHeight,available-(scroll.getBoundingClientRect().top-rect.top)):available;
 const canvasHeight=Math.floor(visible/zoom);
 const mapAreas=new Map();
 for(const el of stage.querySelectorAll('.mx-mapblock[data-map]')){
   const canvas=el.querySelector('.mx-canvas');
   if(!canvas?.clientHeight)continue;
   mapAreas.set(el.dataset.map,{width:Math.round(canvas.getBoundingClientRect().width),draw:Math.round(canvas.getBoundingClientRect().height),tools:el.offsetHeight-canvas.offsetHeight});
 }
 for(const w of work.querySelectorAll('.mx-widget[data-widget]')){
   if(w.closest('dialog')||!w.offsetWidth)continue;
   const r=w.getBoundingClientRect();
   const row=w.querySelector('tbody tr');
   const header=(w.querySelector('header')?.offsetHeight||0)+(w.querySelector('thead')?.offsetHeight||0);
   const style=getComputedStyle(w);
   const zoom=r.width/w.offsetWidth;
   const natural=Math.ceil(Math.max(0,...[...w.children].map(c=>(c.getBoundingClientRect().bottom-r.top)/zoom))+
     parseFloat(style.paddingBottom)+w.offsetHeight-w.clientHeight);
   boxes.set(w.dataset.widget,{natural:natural||w.offsetHeight,title:w.querySelector('header')?.textContent.trim().length||0,
     visible:r.bottom<=rect.top+available&&(!scroll||r.bottom<=scroll.getBoundingClientRect().bottom)&&
       !w.closest('details:not([open])'),zone:w.closest('.mx-region')?.classList[1]??'free',x:Math.round(r.left-rect.left),y:Math.round(r.top-rect.top),
     w:w.offsetWidth,h:w.offsetHeight,content:w.scrollHeight+w.offsetHeight-w.clientHeight,
     row:row?.offsetHeight||0,header});
 }
 return {mode,available,width:area,boxes,viewport,chrome,canvasHeight,mapAreas};
}

export function layoutQuestion(p,info){
 const signature=p.nodes.slice(0,24).map(n=>{
   const b=info.boxes.get(n.id);
   return [role(n),/^Chora[A-Za-z]+$/.test(n.component)?n.component:'组件',b?[b.x,b.y,b.w,b.h,b.content,b.natural,b.title,b.zone,b.row,!!n.freeBox?.locked]:null];
 });
 return '【布局优化 v1】'+info.mode+'。'+p.maps.length+' 张地图，'+p.nodes.length+' 个组件，'+
   (p.freeBoard?'自由布局':'常规分区')+'，可用宽高 '+info.width+' × '+info.available+
   '。内容摘要 v3，按数据绑定及组件推断用途为'+purpose(p)+'，地图绘图区与工具高度'+JSON.stringify([...(info.mapAreas?.values()??[])].map(({draw,tools})=>({draw,tools})))+'，画布高 '+(info.canvasHeight??info.available)+'。用途、类型、横纵坐标、宽高、滚动高、内容高、标题长度、区域、行高、锁定（尺寸为像素）'+JSON.stringify(signature)+
   '。依照实际空间，优先保留结构、减少裁切，选择'+(info.mode===keepLayout?'列表和图表的显示密度':'整张地图的新版式')+
   '。只回复一个选项：'+options(info.mode).join('、')+'。';
}

function contentHeight(n,box,info,density){
 let cap=Math.floor(info.available*({紧凑:1/3,均衡:1/2,展开:2/3}[density]));
 if(n.component==='ChoraTable'&&box.row){
   // Reserve room for following cards in the same column when they can fit.
   const below=[...info.boxes.values()].filter(b=>b.y>=box.y+box.h&&b.x<box.x+box.w&&box.x<b.x+b.w);
   // Avoid growing a list at the expense of a control further down the same column.
   if(n.freeBox&&below.length)cap=Math.min(cap,box.h);
   const room=info.available-box.y;
   const tail=Math.max(0,...below.map(b=>b.y+b.h-box.y-box.h));
   if(!n.freeBox&&room>=box.header+box.row){
     const budget=room-tail>=box.header+box.row?room-tail:room;
     cap=Math.min(cap,budget);
   }
   const rows=Math.max(1,Math.floor((cap-box.header)/box.row));
   return Math.min(box.content,box.header+rows*box.row);
 }
 if(/Formula|Control|Range/.test(n.component))return box.content>box.h?box.content:box.h;
 return Math.max(box.h,Math.min(box.content,cap));
}
function preserve(next,info,density){
 const heights=new Map();
 for(const n of next.nodes){
   const box=info.boxes.get(n.id);
   if(!box||n.freeBox?.locked||n.freeBox?.group)continue;
   const height=contentHeight(n,box,info,density);
   if(next.freeBoard){
     const frame=frames(next).get(n.id);
     const chrome=Math.max(0,frame.h-box.h);
     heights.set(n.id,Math.max(minimum(n).h,height+chrome));
   }else if(height!==box.h){
     const [min,max]=limits.height;
     n.cardStyle={...n.cardStyle,height:Math.min(max,Math.max(min,height))};
   }
 }
 if(!next.freeBoard)return;
 const original=frames(next);
 const fitted=fitContent(original,heights,true);
 for(const [id,b] of original)if((b.locked||b.group)&&!sameConfig(b,fitted.get(id)))
   throw Error('保留布局会影响已锁定或分组的对象，请先检查画布。');
 if(collisions(fitted).size)throw Error('保留布局会出现重叠，请先检查现有位置。');
 updateFrames(next,fitted);
}
export function layoutPlan(p,info,answer){
 const choice=answer?.trim().replace(/[。.]$/,'');
 if(!options(info.mode).includes(choice))throw Error('未匹配到可用的布局建议，地图未修改，请重试。');
 const next=plain(p);
 let actual=choice;
 if(info.mode===keepLayout)preserve(next,info,choice);
 else{
   materialize(next);
   const candidate=chooseLayout(next,info,choice);
   actual=candidate.name;
   updateFrames(next,candidate.boxes);
 }
 const before=parts(p);
 const count=parts(next).filter((item,i)=>!sameConfig(item,before[i])).length;
 return {mapAreas:info.mapAreas,viewport:info.viewport,base:JSON.stringify(p),next,comparison:true,layoutOnly:true,origin:'AI 布局建议',identical:sameConfig(next,p),
   lines:[info.mode,actual,...actual===choice?[]:['已按可用空间调整模型建议（'+choice+'）'], '调整 '+count+' 个对象 · 保留数据、配色和底图']};
}
