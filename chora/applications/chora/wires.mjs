import {route} from './wire-route.mjs';
import {defineComponent,h,ref,onMounted,onBeforeUnmount,watch} from 'vue';

export const Wires=defineComponent({
 props:['ui','toggle'],
 setup({ui,toggle}){
   const svg=ref(),edges=ref([]),drag=ref(null);
   let grid,observer,source,pointer,changes;
   function point(x,y){
     const r=grid.getBoundingClientRect();
     return [(x-r.left)*grid.offsetWidth/r.width,(y-r.top)*grid.offsetHeight/r.height];
   }
   function anchor(el){
     const r=el.getBoundingClientRect();
     return point(r.left+r.width/2,r.top+3);
   }
   function gutter(el){
     const r=el.getBoundingClientRect();
     const [left,top]=point(r.left,r.top),[right,bottom]=point(r.right,r.bottom);
     return {left:left-4,right:right+4,top:top-4,bottom:bottom+4};
   }
   function refresh(){
     source=grid.querySelector('[data-wire-source]');
     if(!source){edges.value=[];return}
     const start=anchor(source);
     const cards=[...grid.querySelectorAll('[data-frame]')];
     const blocks=cards.map(gutter);
     const from=[start[0],gutter(source.closest('[data-frame]')).top];
     edges.value=[...grid.querySelectorAll('[data-rule-target]')].filter(el=>ui.rule?.targets?.includes(el.dataset.ruleTarget))
       .map(el=>{
         const end=anchor(el),to=[end[0],gutter(el.closest('[data-frame]')).top];
         const {points,hits}=route(from,to,blocks);
         return {id:el.dataset.ruleTarget,start,end,label:el.textContent,hits,
           d:'M'+[start,...points,end].map(p=>p.join(' ')).join(' L')};
       });
   }
   function down(e){
     if(!source||!source.contains(e.target)||!e.isPrimary||e.button!==0)return;
     pointer=e.pointerId;source.setPointerCapture(pointer);
     drag.value={start:anchor(source),end:point(e.clientX,e.clientY)};
   }
   function move(e){
     if(pointer===e.pointerId&&drag.value)drag.value.end=point(e.clientX,e.clientY);
   }
   function cancel(){pointer=null;drag.value=null}
   function up(e){
     if(pointer!==e.pointerId)return;
     cancel();
     const hit=grid.ownerDocument.elementFromPoint(e.clientX,e.clientY);
     if(!grid.contains(hit))return;
     const targets=hit.closest('[data-frame]')?.querySelectorAll('[data-rule-target]');
     const el=hit.closest('[data-rule-target]')??(targets?.length===1?targets[0]:null);
     if(el)toggle(ui,el.dataset.ruleTarget);
     else ui.notice='请拖到目标组件或指定的图层按钮。';
   }
   const events={pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,lostpointercapture:cancel,scroll:refresh};
   onMounted(()=>{
     grid=svg.value.parentElement;
     observer=new ResizeObserver(refresh);observer.observe(grid);
     for(const el of grid.querySelectorAll('[data-frame]'))observer.observe(el);
     changes=new MutationObserver(refresh);
     for(const el of grid.querySelectorAll('[data-frame]'))changes.observe(el,{attributes:true,attributeFilter:['style']});
     for(const [key,fn] of Object.entries(events))grid.addEventListener(key,fn,true);
     refresh();
   });
   watch(()=>JSON.stringify(ui.rule),()=>{if(grid)refresh()},{flush:'post'});
   onBeforeUnmount(()=>{
     observer?.disconnect();changes?.disconnect();
     for(const [key,fn] of Object.entries(events))grid?.removeEventListener(key,fn,true);
   });
   function line({start:[x,y],end:[a,b],id,label,d:path,hits}){
     const mid=(y+b)/2;
     const d=path||'M'+x+' '+y+' C'+x+' '+mid+' '+a+' '+mid+' '+a+' '+b;
     return h('g',{key:id,'data-crossings':hits},[
       h('path',{d,stroke:'var(--paper)','stroke-width':5}),
       h('path',{d,stroke:'currentColor','stroke-width':2,'stroke-dasharray':id?null:'5 4'}),
       h('circle',{cx:a,cy:b,r:4,fill:'currentColor'}),
       id?h('path',{d,stroke:'transparent','stroke-width':12,class:'te-unlink',onClick:()=>toggle(ui,id)},[h('title','断开 '+label)]):null
     ]);
   }
   return ()=>h('svg',{class:'te-wires',ref:svg,fill:'none','aria-hidden':true},[...edges.value.map(line),drag.value?line(drag.value):null]);
 }
});
