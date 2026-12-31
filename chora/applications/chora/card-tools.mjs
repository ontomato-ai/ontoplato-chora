import {h} from 'vue';
import {button} from '../../src/multi/editor.mjs';
import {limits} from '../../src/multi/card-style.mjs';
const clamp=(key,value)=>Math.max(limits[key][0],Math.min(limits[key][1],Math.round(value)));
function change(node,changes){
 const next={...node.cardStyle,...changes};
 for(const key of Object.keys(next))if(next[key]===undefined)delete next[key];
 if(Object.keys(next).length)node.cardStyle=next;
 else delete node.cardStyle;
}
export function grip(ui,node){
 const start=e=>{
   if(e.button!==0||!e.isPrimary)return;
   const handle=e.currentTarget;
   const box=handle.closest('article').getBoundingClientRect();
   handle.setPointerCapture(e.pointerId);
   ui.resize={id:node.id,x:e.clientX,y:e.clientY,w:box.width,h:box.height};
   e.preventDefault();
 };
 const move=e=>{
   const r=ui.resize;
   if(r?.id!==node.id||!e.currentTarget.hasPointerCapture(e.pointerId))return;
   r.size={width:clamp('width',r.w+e.clientX-r.x),height:clamp('height',r.h+e.clientY-r.y)};
 };
 const end=e=>{
   if(ui.resize?.id!==node.id)return;
   const size=ui.resize.size;
   ui.resize=null;
   if(size&&e.type==='pointerup')change(node,size);
 };
 return h('span',{class:'ce-grip',title:'拖动调整宽高，也可以在右侧输入尺寸',
   onPointerdown:start,onPointermove:move,onPointerup:end,onPointercancel:end,onLostpointercapture:end});
}
export function appearance(ui,node,kind,free=false){
 const style=node.cardStyle??{};
 const preview=ui.resize?.id===node.id?ui.resize.size:null;
 const input=(key,title)=>h('label',[title,h('input',{type:'number','aria-label':title,
   min:limits[key][0],max:limits[key][1],placeholder:'自动',value:preview?.[key]??style[key]??'',
   onInput:({target})=>{
     ui.resize=target.value!==''&&target.validity.valid?{id:node.id,size:{[key]:target.valueAsNumber}}:null;
   },
   onBlur:()=>{ui.resize=null},
   onChange:e=>{
     ui.resize=null;
     const el=e.target;
     const value=el.value===''?undefined:clamp(key,el.valueAsNumber);
     change(node,{[key]:value});
     el.value=value??'';
   }})]);
 return h('div',{class:'ce-dimensions'},[
   kind==='ChoraFormula'?h('div',{class:'ce-order'},[
     h('label',['数字颜色',h('input',{type:'color',value:style.color||'#105552','aria-label':'数字颜色',
       onInput:e=>{ui.resize={id:node.id,size:{color:e.target.value}}},
       onBlur:()=>{ui.resize=null},
       onChange:e=>{ui.resize=null;change(node,{color:e.target.value})}})]),input('fontSize','字号')
   ]):null,
   free?null:h('div',{class:'ce-order'},[input('width','宽度'),input('height','高度')]),
   free?null:h('small','单位为像素，宽度随所在区域收窄。'),
   button('恢复默认外观',()=>delete node.cardStyle,{disabled:!node.cardStyle})
 ]);
}
