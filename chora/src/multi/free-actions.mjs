import {defineComponent,h,onMounted,onBeforeUnmount,ref} from 'vue';
import {frames,updateFrames,intersects,span} from './free-geometry.mjs';

const btn=(text,onClick,attrs={})=>h('button',{type:'button',onClick,...attrs},text);
export function expandGroups(boxes,ids){
 const groups=new Set(ids.map(id=>boxes.get(id)?.group).filter(Boolean));
 return [...new Set([...ids,...[...boxes].filter(([,f])=>groups.has(f.group)).map(([id])=>id)])];
}
export function setFlags(p,ids,key,value){
 const boxes=frames(p);
 const edits=new Map();
 for(const id of expandGroups(boxes,ids)){
   const f={...boxes.get(id)};
   if(value)f[key]=value;else delete f[key];
   edits.set(id,f);
 }
 updateFrames(p,edits);
}
export function selectionActions(p,view,selected,boxes,feedback){
 const enabled=ref(false),rect=ref(null);
 let start=null;
 function cancel(){start=null;rect.value=null;enabled.value=false}
 function point(e){
   const r=view.grid.value.getBoundingClientRect();
   return {x:Math.max(0,Math.min(span,(e.clientX-r.left)*span/r.width)),y:Math.max(0,(e.clientY-r.top)*view.grid.value.offsetHeight/r.height)};
 }
 function move(e){
   if(!start||start.id!==e.pointerId)return;
   const b=point(e);
   rect.value={x:Math.min(start.x,b.x),y:Math.min(start.y,b.y),w:Math.abs(start.x-b.x),h:Math.abs(start.y-b.y)};
 }
 function finish(e){
   if(start?.id!==e.pointerId)return;
   move(e);
   const ids=[...boxes.value].filter(([,b])=>intersects(b,rect.value)).map(([id])=>id);
   selected.value=expandGroups(boxes.value,ids);
   feedback.value='已框选 '+selected.value.length+' 个对象';
   cancel();
 }
 function mask(){
   if(!enabled.value)return null;
   const f=rect.value;
   return h('div',{class:'te-mask',onPointerdown:e=>{
     if(!e.isPrimary||e.button!==0)return;
     e.currentTarget.setPointerCapture(e.pointerId);start={...point(e),id:e.pointerId};
   },onPointermove:move,onPointerup:finish,onPointercancel:cancel,onLostpointercapture:cancel},
    f?h('i',{style:{left:f.x/10+'%',top:f.y+'px',width:f.w/10+'%',height:f.h+'px'}}):null);
 }
 function tools(){
   const ids=selected.value,grouped=ids.some(id=>boxes.value.get(id)?.group);
   const locked=ids.some(id=>boxes.value.get(id)?.locked);
   const set=(key,val)=>{setFlags(p,ids,key,val);feedback.value='已更新，可撤销'};
   return [
     btn(enabled.value?'取消框选':'框选组件',()=>enabled.value?cancel():enabled.value=true,{'aria-pressed':enabled.value}),
     grouped?btn('取消组合',()=>set('group',null),{disabled:locked}):ids.length>1?btn('组合',()=>set('group',crypto.randomUUID()),{disabled:locked}):null,
     ids.length?btn(locked?'解锁位置':'锁定位置',()=>set('locked',!locked)):null
   ];
 }
 return {mask,tools,cancel};
}

const devices={'平板':820,'笔记本':1366,'桌面':1600,'大屏':1920};
export const CanvasDialog=defineComponent({
 props:['state','kind','close'],
 setup({state:s,kind,close}){
   const ui=s.adapters.studio,dialog=ref(),viewport=ref(),device=ref('笔记本'),available=ref(960);
   const name=ref(s.p.title+' · 布局模板'),status=ref(''),busy=ref(false),done=ref(false);
   const template=kind==='另存为模板';
   let observer;
   onMounted(()=>{
     dialog.value.showModal();
     if(viewport.value){
       observer=new ResizeObserver(([e])=>available.value=e.contentRect.width);
       observer.observe(viewport.value);
     }
   });
   onBeforeUnmount(()=>{observer?.disconnect();dialog.value?.close()});
   async function save(){
     if(!name.value.trim()||busy.value||done.value)return;
     busy.value=true;status.value='';
     try{await ui.saveTemplate(s.p,name.value.trim());done.value=true;status.value='私有模板已保存，可在新建地图时从模板创建。'}
     catch(error){status.value=error.message}
     finally{busy.value=false}
   }
   return ()=>h('dialog',{ref:dialog,class:template?'te-template':'fb-review te-screen','aria-label':kind,onCancel:e=>{e.preventDefault();if(!busy.value)close()}},[
     h('header',[h('strong',kind),btn('关闭',close,{disabled:busy.value})]),
     template?[
       h('p','仅自己可见。保留当前布局、样式、数据绑定和联动规则，使用时按权限重新读取数据。'),
       h('input',{'aria-label':'模板名称',value:name.value,maxlength:100,disabled:busy.value||done.value,onInput:e=>name.value=e.target.value}),
       h('p',{role:'status'},status.value),
       btn(busy.value?'正在保存':'确认保存模板',save,{disabled:busy.value||done.value||!name.value.trim(),class:'mx-primary'})
     ]:[
       h('div',{class:'te-devices'},Object.entries(devices).map(([d,w])=>btn(d+' '+w,()=>device.value=d,{'aria-pressed':device.value===d}))),
       h('div',{ref:viewport,class:'fb-sample'},h('div',{class:'te-size',style:{width:devices[device.value]+'px',zoom:Math.min(1,available.value/devices[device.value])}},
         ui.previewPlan(s.p,s.rows)))
     ]
   ]);
 }
});
