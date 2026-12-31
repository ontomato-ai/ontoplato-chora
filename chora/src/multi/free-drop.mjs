import {ref,onBeforeUnmount,nextTick,watch,h} from 'vue';
import {span,frames,avoidOverlap} from './free-geometry.mjs';

export function dropBox(type,point){
 const [w,h]=type==='ChoraTable'?[600,320]:type==='ChoraFormula'||type.endsWith('Control')?[300,160]:[400,300];
 return {x:Math.round(Math.max(0,Math.min(span-w,point.x-w/2))),y:Math.round(Math.max(0,point.y-25)),w,h};
}
export function receiver(s,view,editing,feedback,preview){
 const ui=s.adapters.studio,ghost=ref(null);
 function clear(){if(ghost.value)preview.value=null;ghost.value=null}
 function place(x,y){
   if(!editing.value||!ui.pending||!view.grid.value)return false;
   const rect=view.grid.value.getBoundingClientRect(),area=view.host.value.getBoundingClientRect();
   if(x<Math.max(rect.left,area.left)||x>Math.min(rect.right,area.right)||y<area.top||y>area.bottom){
     clear();return false;
   }
   const scale=rect.width/view.grid.value.offsetWidth;
   ghost.value=dropBox(ui.pending.component,{x:(x-rect.left)*span/rect.width,y:(y-rect.top)/scale});
   const edits=new Map([[ui.pending.id,ghost.value]]);
   preview.value=ui.avoid===false?null:avoidOverlap(frames(s.p),edits);
   return true;
 }
 function accept(e,finish){
   if(!place(e.clientX,e.clientY))return;
   e.preventDefault();e.stopPropagation();
   if(e.dataTransfer)e.dataTransfer.dropEffect='copy';
   if(!finish)return;
   const node=ui.pending;
   try{
     ui.place(s,node,ghost.value);
     feedback.value='已添加，可撤销';
     nextTick(()=>ui.locate?.(node.id));
   }catch(error){feedback.value=error.message;ui.notice=error.message}
   finally{clear();ui.pending=null;ui.drag=''}
 }
 function detach(){if(ui?.receive===accept)delete ui.receive;clear()}
 watch(editing,enabled=>{if(enabled)ui.receive=accept;else detach()},{immediate:true});
 watch(()=>ui?.pending,node=>{if(!node)clear()});
 onBeforeUnmount(detach);
 return {
   events:{onDragoverCapture:e=>accept(e,false),onDropCapture:e=>accept(e,true),
     onDragleave:e=>{if(!e.currentTarget.contains(e.relatedTarget))clear()}},
   marker:()=>ghost.value?h('div',{class:'dt-ghost',style:{left:ghost.value.x/10+'%',top:ghost.value.y+'px',width:ghost.value.w/10+'%',height:ghost.value.h+'px'}},'松开放在这里'):null
 };
}
