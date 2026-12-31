import {h,ref,onMounted,onUpdated,onBeforeUnmount,nextTick,computed,watch} from 'vue';
import {stack,updateFrames,gap} from './free-geometry.mjs';
const btn=(label,onClick,attrs={})=>h('button',{type:'button',onClick,...attrs},label);

export function viewport(s,items,boxes,selected,choose,label,editing,feedback){
 const ui=s.adapters.studio,host=ref(),grid=ref(),focus=ref(false),settings=ref(false);
 const room=ref(s.adapters.layoutPreview?.boardHeight);
 const mode=ref(s.adapters.layoutPreview?.zoomMode||'宽度'),width=ref(800),height=ref(600);
 const bottom=computed(()=>Math.max(...[...boxes.value.values()].map(b=>b.y+b.h))+12);
 const zoom=computed(()=>{
   if(!editing.value)return 1;
   const fit=Math.min(1,width.value/800);
   if(mode.value==='宽度')return fit;
   if(mode.value==='全图')return Math.min(fit,height.value/bottom.value);
   return Number(mode.value);
 });
 const layout=computed(()=>editing.value?{zoom:zoom.value,width:Math.max(800,width.value)+'px',margin:'0 auto'}:{});
 const available=ref();
 let observer;
 function measure(){
   const el=host.value,area=el?.closest('.chora-canvas');
   if(!area||editing.value)return;
   available.value=area.clientHeight-(el.getBoundingClientRect().top-area.getBoundingClientRect().top+area.scrollTop);
 }
 function locate(id,keep=false){
   const item=items.value.find(i=>i.id===id);
   if(!item)return false;
   selected.value=[id];if(!keep)choose(item,false);
   if(mode.value==='全图')mode.value='宽度';
   nextTick(()=>{
     const box=grid.value?.querySelector('[data-frame="'+CSS.escape(id)+'"]');
     box?.scrollIntoView({block:'nearest',inline:'nearest'});
   });
   return true;
 }
 function escape(e){
   if(e.key==='Escape'&&focus.value&&!document.querySelector('dialog[open]'))focus.value=false;
 }
 function listen(on){
   if(!ui)return;
   if(on){ui.locate=locate;document.addEventListener('keydown',escape)}
   else{
     if(ui.locate===locate)delete ui.locate;
     document.removeEventListener('keydown',escape);focus.value=false;settings.value=false;
   }
 }
 // The preview is transformed, so use the work area's unscaled dimensions.
 function sizeBoard(){
   const el=host.value,work=el?.closest('.mx-work');
   if(!work||!editing.value||!s.adapters.workspace)return;
   if(s.adapters.layoutPreview?.boardHeight)return;
   if(!work.offsetWidth)return;
   const available=s.adapters.layoutPreview?.height??Math.floor(window.innerHeight-work.getBoundingClientRect().top);
   const top=layoutTop(el)-layoutTop(work);
   room.value=Math.max(0,available-top-gap);
 }
 function layoutTop(el){
   let y=0;
   for(let item=el;item;item=item.offsetParent)y+=item.offsetTop+(item.offsetParent?.clientTop??0);
   return y;
 }
 let shell;
 onUpdated(sizeBoard);
 onMounted(()=>{
   if(s.adapters.workspace){
     shell=new ResizeObserver(sizeBoard);
     const work=host.value.closest('.mx-work');
     for(const e of [host.value,work,work?.closest('.mx')?.querySelector('.mx-head'),host.value.parentElement.querySelector('.fb-nav')])
       if(e)shell.observe(e);
     window.addEventListener('resize',sizeBoard);
     sizeBoard();
   }
   observer=new ResizeObserver(([e])=>{
     measure();
     width.value=Math.max(1,Math.floor(e.contentRect.width));
     height.value=Math.max(1,Math.floor(e.contentRect.height));
   });
   observer.observe(host.value);listen(editing.value);
 });
 let priorZoom;
 watch(()=>editing.value&&ui.mode==='联动'&&ui.rule?.scope==='targets',active=>{
   if(active){priorZoom=mode.value;mode.value='全图'}
   else if(priorZoom&&mode.value==='全图')mode.value=priorZoom;
 });
 watch(editing,listen);
 onBeforeUnmount(()=>{observer?.disconnect();shell?.disconnect();window.removeEventListener('resize',sizeBoard);listen(false)});
 function depth(front){
   updateFrames(s.p,stack(boxes.value,selected.value[0],front));
   selected.value=[];feedback.value=front?'已置顶，可撤销':'已置底，可撤销';
 }
 function toolbar(extra){
   return h('div',{class:'fb-nav'},[
     btn(focus.value?'退出专注':'专注搭建',()=>{focus.value=!focus.value;settings.value=false},{'aria-pressed':focus.value}),
     focus.value?btn(settings.value?'收起属性':'显示属性',()=>settings.value=!settings.value):null,
     h('select',{'aria-label':'定位组件',value:'',onChange:e=>{locate(e.target.value);e.target.value=''}},[
       h('option',{disabled:true,value:''},'定位组件 · '+items.value.length),
       ...items.value.map((i,n)=>h('option',{value:i.id},(n+1)+' · '+label(i,n)))
     ]),
     h('select',{'aria-label':'画布缩放',value:mode.value,onChange:e=>mode.value=e.target.value},
       ['宽度','全图','0.5','0.75','1','1.25','1.5'].map(v=>h('option',{value:v},v==='宽度'?'适应宽度':v==='全图'?'查看全图':Number(v)*100+'%'))),
     ...extra
   ]);
 }
 function zoomTo(ids){
   const group=ids.map(id=>boxes.value.get(id));
   const left=Math.min(...group.map(b=>b.x)),top=Math.min(...group.map(b=>b.y));
   const w=Math.max(...group.map(b=>b.x+b.w))-left;
   const h=Math.max(...group.map(b=>b.y+b.h))-top;
   const fit=Math.min(width.value*1000/(Math.max(800,width.value)*w),height.value/h);
   mode.value=String([1.5,1.25,1,0.75,0.5].find(v=>v<=fit)??'全图');
   nextTick(()=>{
     const el=grid.value;
     if(!el)return;
     const r=el.getBoundingClientRect();
     host.value.scrollTo({left:r.width*(left+w/2)/1000-width.value/2,top:(top+h/2)*r.height/el.offsetHeight-height.value/2});
   });
 }
 return {available,pin:ref(null),room,zoomTo,depth,host,grid,locate,mode,layout,toolbar,focus,settings};
}
