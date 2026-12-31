import {h,ref,defineComponent,onMounted,onBeforeUnmount} from 'vue';
import {span} from './free-geometry.mjs';

const percent=(v,max)=>100*v/max+'%';
export const Navigator=defineComponent({
 props:['view','entries','current','close'],
 setup(props){
   const viewport=ref({}),track=ref(),view=props.view;
   let resize,drag=null;
   function measure(){
     const el=view.host.value;
     const w=el.scrollWidth,h=el.scrollHeight;
     viewport.value={left:percent(el.scrollLeft,w),top:percent(el.scrollTop,h),width:percent(el.clientWidth,w),height:percent(el.clientHeight,h)};
   }
   onMounted(()=>{
     resize=new ResizeObserver(measure);
     resize.observe(view.host.value);resize.observe(view.grid.value);
     view.host.value.addEventListener('scroll',measure,{passive:true});measure();
   });
   onBeforeUnmount(()=>{resize?.disconnect();view.host.value?.removeEventListener('scroll',measure)});
   function pan(e){
     const r=track.value.getBoundingClientRect(),host=view.host.value;
     host.scrollTo((e.clientX-r.left)*host.scrollWidth/r.width-host.clientWidth/2,
       (e.clientY-r.top)*host.scrollHeight/r.height-host.clientHeight/2);
   }
   function move(e){
     if(drag?.id!==e.pointerId)return;
     if(Math.hypot(drag.x-e.clientX,drag.y-e.clientY)>4)drag.moving=true;
     if(drag.moving)pan(e);
   }
   function end(e){
     if(drag?.id!==e.pointerId)return;
     if(!drag.moving){
       if(drag.target)view.locate(drag.target);
       else pan(e);
     }
     drag=null;
   }
   return ()=>{
     const bottom=Math.max(...props.entries.map(i=>i.box.y+i.box.h))+12;
     return h('aside',{class:'dt-mini','aria-label':'画布缩略导航'},[
       h('header',[h('strong','缩略导航'),h('button',{type:'button','aria-label':'关闭缩略导航',onClick:props.close},'×')]),
       h('div',{class:'dt-track',ref:track,
         onPointerdown:e=>{
           if(!e.isPrimary||e.button!==0)return;
           drag={id:e.pointerId,x:e.clientX,y:e.clientY,target:e.target.closest('[data-jump]')?.dataset.jump};
           track.value.setPointerCapture(e.pointerId);
         },onPointermove:move,onPointerup:end,onPointercancel:()=>drag=null,onLostpointercapture:()=>drag=null
       },[...props.entries.map(({id,box:b,label,map})=>h('button',{
         key:id,'data-jump':id,'data-map-mini':map,title:label,'aria-label':'跳到'+label,'aria-pressed':props.current.includes(id),
         type:'button',onClick:e=>{if(e.detail===0)view.locate(id)},
         style:{left:percent(b.x,span),top:percent(b.y,bottom),width:percent(b.w,span),height:percent(b.h,bottom)}
       })),h('i',{class:'dt-window',style:viewport.value})]),
       h('small','点选组件 · 拖动查看')
     ]);
   };
 }
});
