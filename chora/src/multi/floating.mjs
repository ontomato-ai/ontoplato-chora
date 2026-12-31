import {defineComponent,h,onBeforeUnmount,onMounted,onUpdated,ref} from 'vue';

// Position in the unscaled host. The board uses CSS zoom.
export function placement(area,target,width,height){
 const gap=8;
 const above=target.top-area.top-height-gap;
 const below=target.bottom-area.top+gap;
 const limit=Math.max(0,area.height-height);
 const y=above>=0?above:below<=limit?below:target.top-area.top>area.height/2?0:limit;
 const x=Math.max(0,Math.min(area.width-width,target.left-area.left+(target.width-width)/2));
 return {x,y};
}
export function fitPin(area,w,h,point){
 return {x:Math.max(0,Math.min(area.width-w,point.x)),y:Math.max(0,Math.min(area.height-h,point.y))};
}
export function avoidCards(area,target,w,h,cards){
 const preferred=placement(area,target,w,h);
 const points=[preferred];
 for(const box of [target,...cards]){
   const left=box.left-area.left,top=box.top-area.top;
   for(const x of [left,left+box.width-w,left-w-8,left+box.width+8]){
     for(const y of [top-h-8,top+box.height+8,top])points.push(fitPin(area,w,h,{x,y}));
   }
 }
 const overlap=(p,b)=>Math.max(0,Math.min(p.x+w,b.right-area.left)-Math.max(p.x,b.left-area.left))*
   Math.max(0,Math.min(p.y+h,b.bottom-area.top)-Math.max(p.y,b.top-area.top));
 let best,score;
 for(const point of points){
   const hit=overlap(point,target);
   const other=cards.reduce((a,b)=>a+overlap(point,b),0);
   const distance=Math.hypot(point.x-preferred.x,point.y-preferred.y);
   if(!score||hit<score.hit||hit===score.hit&&(other<score.other||other===score.other&&distance<score.distance)){
     best=point;score={hit,other,distance};
   }
 }
 return best;
}
export const Floating=defineComponent({
 props:['view','ids','dismiss'],
 setup(props,{slots}){
   const root=ref();
   let observer,host,frame,grid,drag,current;
   const pin=props.view.pin;
   function start(e){
     if(!e.isPrimary||e.button!==0||!current)return;
     drag={id:e.pointerId,x:e.clientX,y:e.clientY,base:current,old:pin.value};
     e.currentTarget.setPointerCapture(e.pointerId);
   }
   function move(e){
     if(drag?.id!==e.pointerId)return;
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
     pin.value={x:drag.base.x+dx,y:drag.base.y+dy};schedule();
   }
   function end(e){
     if(drag?.id!==e.pointerId)return;
     if(e.type==='pointercancel')pin.value=drag.old;
     drag=null;schedule();
   }
   function toggle(){pin.value=pin.value?null:current;schedule()}
   function position(){
     frame=0;
     const el=root.value;
     if(!el||!host)return;
     const area=host.getBoundingClientRect(),base=el.offsetParent?.getBoundingClientRect();
     if(!base)return;
     const boxes=[...grid.querySelectorAll('[data-picked=true]')].map(n=>n.getBoundingClientRect());
     const target=boxes.find(b=>b.top<area.bottom&&b.bottom>area.top&&b.left<area.right&&b.right>area.left);
     el.style.visibility=target?'visible':'hidden';
     if(!target)return;
     const cards=[...grid.querySelectorAll('[data-frame]')].map(n=>n.getBoundingClientRect())
       .filter(b=>b.top<area.bottom&&b.bottom>area.top&&b.left<area.right&&b.right>area.left);
     current=pin.value?fitPin(area,el.offsetWidth,el.offsetHeight,pin.value):avoidCards(area,target,el.offsetWidth,el.offsetHeight,cards);
     const {x,y}=current;
     el.style.left=Math.round(area.left-base.left+x)+'px';
     el.style.top=Math.round(area.top-base.top+y)+'px';
   }
   function schedule(){if(!frame)frame=requestAnimationFrame(position)}
   onMounted(()=>{
     host=props.view.host.value;grid=props.view.grid.value;
     observer=new ResizeObserver(schedule);
     for(const el of [host,grid,root.value])observer.observe(el);
     host.addEventListener('scroll',schedule,{passive:true});
     position();
   });
   onUpdated(schedule);
   onBeforeUnmount(()=>{observer?.disconnect();host?.removeEventListener('scroll',schedule);cancelAnimationFrame(frame)});
   return ()=>h('div',{ref:root,class:'fb-floating',role:'group','aria-label':'选区快捷操作',
     onKeydown:e=>{if(e.key==='Escape'){e.stopPropagation();props.dismiss()}}},[
       h('button',{type:'button',class:'ft-grab',title:'拖动后固定，方向键微调','aria-label':'移动快捷栏',
         onPointerdown:start,onPointermove:move,onPointerup:end,onLostpointercapture:end,onPointercancel:end,
         onKeydown:e=>{
           const d={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]}[e.key];
           if(!d||!current)return;
           e.preventDefault();pin.value={x:current.x+d[0],y:current.y+d[1]};schedule()
         }},'⠿'),
       h('button',{type:'button',class:'ft-pin','aria-pressed':!!pin.value,onClick:toggle,
         title:pin.value?'解除固定并自动避让':'固定在当前画布位置'},pin.value?'解除固定':'固定'),
       ...slots.default()
     ]);
 }
});
