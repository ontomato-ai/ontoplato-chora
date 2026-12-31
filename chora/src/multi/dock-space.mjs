import {fitAnchors,openSlot} from './dock-anchors.mjs';
// Match the editor's existing map and sidebar minimum widths. Widths are CSS pixels.
export function dockWidths(width,mapCount,columns,gap=8,frame=0){
 const mapFloor=mapCount>1?(285+frame)*mapCount+gap*(mapCount-1):330+frame;
 const floor=150;
 const spare=Math.max(0,width-mapFloor-columns.length*(floor+10));
 const weights=columns.map(w=>Math.max(0,w-floor));
 const total=weights.reduce((a,b)=>a+b,0);
 return weights.map(w=>floor+Math.floor(w*(total?Math.min(1,spare/total):0)));
}

// Divide remaining space fairly, returning unused space from short lists.
export function tableBudgets(available,heights){
 const budgets=[];
 let left=available;
 const sorted=heights.map((h,i)=>({h,i})).sort((a,b)=>a.h-b.h);
 sorted.forEach(({h,i},index)=>{
   const share=Math.floor(left/(sorted.length-index));
   budgets[i]=Math.min(h,Math.max(0,share));
   left-=budgets[i];
 });
 return budgets;
}

function fitTables(column,view,nodes){
 const tables=[...column.querySelectorAll(':scope > .mx-stack > .mx-widget[data-widget-type="ChoraTable"],:scope > .mx-widget[data-widget-type="ChoraTable"]')];
 if(!tables.length)return;
 const limit=parseFloat(view.getComputedStyle(column).maxHeight);
 const last=column.lastElementChild;
 const used=last.getBoundingClientRect().bottom-column.getBoundingClientRect().top;
 const reserved=used-tables.reduce((sum,t)=>sum+t.getBoundingClientRect().height,0);
 const sizes=tableBudgets(Math.floor(limit-reserved),tables.map(t=>t.scrollHeight+t.offsetHeight-t.clientHeight));
 tables.forEach((t,i)=>{
   t.style.removeProperty('order');
   if(!Number.isFinite(limit)){t.style.removeProperty('--table-budget');return}
   // Keep the heading and a record accessible even when the column itself must scroll.
   const minimum=(t.querySelector('header')?.offsetHeight||0)+(t.querySelector('thead')?.offsetHeight||0)+
     (t.querySelector('tbody tr')?.offsetHeight||0)+(t.offsetHeight-t.clientHeight);
   const slot=openSlot(t,nodes,minimum,limit,view);
   if(slot)t.style.order=String(slot.order);
   t.style.setProperty('--table-budget',Math.max(minimum,Math.min(sizes[i],slot?.limit??Infinity))+'px');
 });
}

const watches=new WeakMap();
export function stopDockWatch({el}){
 watches.get(el)?.stop();
 watches.delete(el);
}
export function watchDocks(vnode,nodes){
 const {el}=vnode;
 if(typeof ResizeObserver==='undefined')return;
 const current=watches.get(el);
 if(!el.classList.contains('mx-edit')||!el.querySelector(':scope > .mc-tree')){
   if(current)stopDockWatch(vnode);
   return;
 }
 if(current){current.refresh(nodes);return}
 const view=el.ownerDocument.defaultView;
 let frame;
 function fit(){
   const stage=el.querySelector(':scope > .mx-stage');
   const maps=stage?.querySelectorAll(':scope > .mx-mapblock');
   if(!maps?.length||!el.classList.contains('mx-edit'))return;
   fitAnchors(el,nodes,view);
   const columns=[...el.querySelectorAll(':scope > .mx-region')];
   const width=stage.offsetWidth+columns.reduce((sum,c)=>sum+c.offsetWidth+10,0);
   const desired=columns.map(c=>{
     if(c.querySelector('table,canvas,section svg,[data-widget-type="ChoraTimeSeries"]'))return 300;
     return c.querySelector('input,select')?260:200;
   });
   const style=view.getComputedStyle(maps[0]);
   const frame=style.boxSizing==='border-box'?0:maps[0].offsetWidth-maps[0].clientWidth;
   const gap=parseFloat(view.getComputedStyle(stage).columnGap)||0;
   // Grid fractions may round up a column; use the lower whole-pixel budget.
   const sizes=dockWidths(width-columns.length,maps.length,desired,Math.ceil(gap),frame);
   const height=Math.floor(view.innerHeight-stage.getBoundingClientRect().top);
   columns.forEach((c,i)=>{
     c.style.setProperty('--dock-width',sizes[i]+'px');
     c.style.setProperty('--dock-height',Math.max(180,height)+'px');
   });
   for(const c of columns)fitTables(c,view,nodes);
 }
 function schedule(){
   view.cancelAnimationFrame(frame);
   frame=view.requestAnimationFrame(fit);
 }
 const observer=new ResizeObserver(schedule);
 function refresh(next=nodes){
   nodes=next;
   observer.disconnect();
   observer.observe(el);
   for(const item of el.querySelectorAll(':scope > .mx-region :is(.mx-widget,.mx-stack,table)'))observer.observe(item);
   for(const child of el.children)observer.observe(child);
   schedule();
 }
 view.addEventListener('resize',schedule);
 refresh();
 watches.set(el,{refresh,stop(){
   view.cancelAnimationFrame(frame);
   observer.disconnect();
   view.removeEventListener('resize',schedule);
 }});
}
