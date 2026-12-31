import {h,nextTick} from 'vue';
import {button} from '../../src/multi/editor.mjs';
import {regions,group,neighbours,exchange} from './placement.mjs';

export function position(ui,e,s,id){
 const root=e.currentTarget.closest('.ce-root');
 const area=root.getBoundingClientRect();
 const r=e.currentTarget.getBoundingClientRect();
 const x=e.clientX||r.left,y=e.clientY||r.bottom;
 const left=x+348<Math.min(innerWidth,area.right)?x+18:x-346;
 ui.popup={id,left:Math.max(6,Math.min(innerWidth-330,left)),top:Math.max(6,Math.min(innerHeight-354,y-108))};
 const node=s.p.nodes.find(v=>v.id===id);
 const cards=[];
 for(const el of root.querySelectorAll('article[data-widget]')){
   const n=s.p.nodes.find(v=>v.id===el.dataset.widget);
   if(!node||!n||group(n)!==group(node)||!el.offsetWidth)continue;
   const box=el.getBoundingClientRect();
   cards.push({id:n.id,x:box.left+box.width/2,y:box.top+box.height/2});
 }
 ui.popup.near=neighbours(cards,id);
}
export function reveal(root,id){
 nextTick(()=>{
   const card=[...root.querySelectorAll('article[data-widget]')].find(el=>el.dataset.widget===id);
   card?.scrollIntoView({block:'nearest',inline:'nearest'});
   card?.querySelector('.ce-handle')?.focus({preventScroll:true});
 });
}
export function picker(s,drop,update){
 const ui=s.adapters.studio;
 const {id,left,top,near}=ui.popup;
 const current=s.p.nodes.find(n=>n.id===id);
 const close=()=>{ui.popup=null;ui.drag='';ui.pending=null};
 function move(e,to){
   const root=e.currentTarget.closest('.ce-root');
   close();update(s,id,to);reveal(root,id);
 }
 function swap(e,target){
   const root=e.currentTarget.closest('.ce-root');
   try{
     s.p.nodes=exchange(s.p,id,target);
     ui.select(id);ui.notice='已交换位置，可撤销。';
   }catch(error){ui.notice=error.message}
   close();reveal(root,id);
 }
 const target=(to,title)=>button(title,e=>move(e,to),{...drop(s,to),key:to,'aria-pressed':!!current&&group(current)===to});
 return h('div',{class:'ce-targets',role:'dialog','aria-label':'调整布局',style:{left:left+'px',top:top+'px'},
   onVnodeMounted:v=>{if(!ui.drag)v.el.querySelector('button').focus({preventScroll:true})},
   onKeydown:e=>{if(e.key==='Escape'){e.stopPropagation();close()}},
   onFocusout:e=>{if(!ui.drag&&!e.currentTarget.contains(e.relatedTarget))close()}},[
   h('header',[h('strong',ui.drag?'拖到目标区域后松开':'调整布局'),button('×',close,{'aria-label':'关闭布局'})]),
   h('div',{class:'ce-compass'},[...Object.entries(regions).map(([key,title])=>target('side:'+key,title)),h('span','地图')]),
   ...(s.p.panels?.length?[h('small','已有分组'),h('div',{class:'ce-groups'},s.p.panels.map((a,i)=>target('panel:'+a.id,(a.name||'组 '+(i+1))+' · '+(regions[a.side]||'图内'))))]:[]),
   current&&Object.keys(near).length?[h('small','同组换位'),h('div',{class:'ce-swap'},['左','右','上','下'].map(dir=>{
     const other=s.p.nodes.find(n=>n.id===near[dir]?.id);
     return button('向'+dir,e=>swap(e,other.id),{disabled:!other,title:other?'与'+other.name+'换位':'此方向没有组件',
       onDragover:e=>{if(other&&ui.drag)e.preventDefault()},onDrop:e=>{if(other&&ui.drag){e.preventDefault();swap(e,other.id)}}});
   }))]:null
 ]);
}

// Native drag events are mouse-oriented. Touch and pen use the same destination
// buttons as keyboard users, with pointer capture confined to the handle.
export function touchMove(ui,s,id){
 function start(e){
   if(e.pointerType==='mouse'||!e.isPrimary||e.button!==0||ui.drag||ui.resize)return;
   const handle=e.currentTarget,root=handle.closest('.ce-root');
   const pointer=e.pointerId;
   let dragging=false,over=null;
   function hit(event){
     const target=document.elementFromPoint(event.clientX,event.clientY)?.closest('.ce-targets :is(.ce-compass,.ce-groups,.ce-swap) button:enabled');
     return target&&root.contains(target)?target:null;
   }
   function move(event){
     if(event.pointerId!==pointer)return;
     if(!dragging){
       if(Math.hypot(event.clientX-e.clientX,event.clientY-e.clientY)<8)return;
       dragging=true;
       ui.drag=id;
       position(ui,{currentTarget:handle,clientX:e.clientX,clientY:e.clientY},s,id);
     }
     over?.classList.remove('ce-over');
     over=hit(event);
     over?.classList.add('ce-over');
   }
   function finish(event){
     if(event.pointerId!==pointer)return;
     handle.removeEventListener('pointermove',move);
     for(const type of ends)handle.removeEventListener(type,finish);
     over?.classList.remove('ce-over');
     if(!dragging)return;
     const target=event.type==='pointerup'?hit(event):null;
     ui.drag='';
     if(target)target.click();
     else ui.popup=null;
   }
   const ends=['pointerup','pointercancel','lostpointercapture'];
   handle.setPointerCapture(pointer);
   handle.addEventListener('pointermove',move);
   for(const type of ends)handle.addEventListener(type,finish);
 }
 return {onPointerdown:start};
}
