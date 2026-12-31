import {position,reveal} from './move.mjs';
import {h,defineComponent,computed,ref} from 'vue';
import {uid} from '../../src/multi/model.mjs';
import {button} from '../../src/multi/editor.mjs';
import {gallery,objects,newWidget,insert,duplicate} from './builder.mjs';

const marks={
 ChoraFormula:'M3 5h18v14H3Z M7 10l2-2v8 M13 9h4v3h-4v3h4',
 ChoraBar:'M4 20h16 M6 16V9 M12 16V4 M18 16v-5',
 ChoraPie:'M10 4a8 8 0 1 0 10 10H10Z M14 3v7h7a8 8 0 0 0-7-7Z',
 ChoraCategory:'M4 6h16 M4 12h12 M4 18h6',
 ChoraTable:'M3 4h18v16H3Z M3 9h18 M3 14h18 M10 9v11',
 ChoraCategoryControl:'M3 4h18l-7 8v6l-4 2v-8Z',
 ChoraTextControl:'M16 16l5 5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0'
};
const icon=type=>h('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',
 'stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true},h('path',{d:marks[type]}));
function choice(s,id,title,value,list,change){
 const ui=s.adapters.studio;
 if(ui.pickFields)return h('label',{class:'ce-choice'},[title,(id?ui.pickFields:ui.pickSources)(title,value,Object.fromEntries(list),change,s,id)]);
 return h('label',{class:'ce-choice'},[title,h('select',{value,'aria-label':title,onChange:e=>change(e.target.value)},
   list.map(([key,name])=>h('option',{value:key},name)))]);
}
export function append(s,node,to,before){
 const ui=s.adapters.studio;
 try{
   if(!to&&node.component==='ChoraFormula'&&!node.panel&&node.side==='top'){
     const bars=(s.p.panels??[]).filter(p=>p.side==='top'&&p.component==='ChoraControlBar'&&
       s.p.nodes.some(n=>n.panel===p.id&&n.component==='ChoraFormula'));
     if(bars.length===1)to='panel:'+bars[0].id;
   }
   if(s.p.freeBoard)delete node.freeBox;
   s.p.nodes=insert(s.p,node,to,before);
   ui.select(node.id);
   ui.notice='已添加“'+node.name+'”，可拖动标题换位置。';
 }catch(e){ui.notice=e.message}
}

export const Gallery=defineComponent({props:['state'],setup({state:s}){
 const ui=s.adapters.studio;
 const list=computed(()=>objects(s.p,s.data.value));
 const source=ref(ui.lastObject||s.p.layers.find(l=>l.id===s.active.value)?.source);
 let touch=null,suppress=false;
 const dimension=ref(''),measure=ref('');
 function tile(item,type){
   const needsField=!['ChoraFormula','ChoraTable'].includes(type);
   const disabled=needsField&&!dimension.value;
   function create(){
     try{return newWidget(item,type,{dimension:dimension.value,measure:measure.value},uid('chart'))}
     catch(e){ui.notice=e.message;return null}
   }

   function reset(){touch=null;ui.drag='';ui.pending=null;ui.popup=null}
   return button([icon(type),gallery[type]],e=>{if(suppress&&e.detail){suppress=false;return}const node=create();if(node){append(s,node);reveal(e.currentTarget.closest('.ce-root'),node.id)}},{
     class:'ce-tile',style:s.p.freeBoard?{touchAction:'none'}:null,disabled,
     onPointerdown:e=>{
       suppress=false;
       if(!ui.receive||e.pointerType==='mouse'||!e.isPrimary)return;
       touch={id:e.pointerId,x:e.clientX,y:e.clientY};
       e.currentTarget.setPointerCapture(e.pointerId);
     },
     onPointermove:e=>{
       if(touch?.id!==e.pointerId)return;
       if(!ui.pending&&Math.hypot(e.clientX-touch.x,e.clientY-touch.y)>8)ui.pending=create();
       if(ui.pending)ui.receive?.(e,false);
     },
     onPointerup:e=>{
       if(touch?.id!==e.pointerId)return;
       if(ui.pending){suppress=true;e.preventDefault();ui.receive?.(e,true)}
       reset();
     },
     onPointercancel:e=>{if(touch?.id===e.pointerId)reset()},draggable:!disabled,title:disabled?'请先选择分类或搜索项':s.p.freeBoard?'拖到画布，或点击添加':'点击添加，也可以拖到地图周围',
     onDragstart:e=>{
       if(touch){e.preventDefault();return}
       ui.pending=create();
       if(!ui.pending){e.preventDefault();return}
       ui.drag=ui.pending.id;if(!s.p.freeBoard)position(ui,e,s,ui.drag);
       e.dataTransfer.effectAllowed='copyMove';
       e.dataTransfer.setData('text/plain',gallery[type]);
     },onDragend:()=>{ui.drag='';ui.popup=null;ui.pending=null}
   });
 }
 return ()=>{
   const item=list.value.find(v=>v.id===source.value)??list.value[0];
   if(!item)return h('p',{role:'status'},'当前地图没有可用记录，请检查权限或刷新数据。');
   const options=item.fields.map(f=>[f.key,f.label]);
   return h('div',{class:'ce-gallery'},[
     h('strong','添加组件'),h('small','选择数据后，点击组件添加。添加后可撤销。'),
     choice(s,null,'数据来源',item.id,list.value.map(v=>[v.id,v.name]),v=>{ui.lastObject=v;source.value=v;dimension.value='';measure.value=''}),
     choice(s,item.id,'分类或搜索字段',dimension.value,[['','请选择'],...options],v=>dimension.value=v),
     choice(s,item.id,'统计指标',measure.value,[['','数量'],...item.fields.filter(f=>f.numeric).map(f=>[f.key,f.label+'合计'])],v=>measure.value=v),
     h('small',dimension.value?s.p.freeBoard?'拖到画布指定位置，或点击添加。':'点击添加，或把组件拖到地图四周。':'可直接添加数字指标或明细表。选择分类后解锁其余组件。'),
     h('div',{class:'ce-tiles'},Object.keys(gallery).map(k=>tile(item,k))),
     ui.notice?h('p',{role:'alert'},ui.notice):null
   ]);
 };
}});
export function actions(s,node){
 const ui=s.adapters.studio;
 const remove=()=>{
   s.remove(node.id);
   ui.select(s.p.nodes[0]?.id||'');
   if(!s.p.nodes.length)ui.mode='添加';
   ui.notice='已从当前画面移除，可撤销。';
 };
 return h('div',{class:'ce-order'},[
   button('复制组件',()=>append(s,duplicate(node,uid('chart')))),
   button('移除组件',remove,{title:'仅移除画面中的组件，可撤销'})
 ]);
}
export function inlineTitle(ui,n,name){
 const done=e=>{
   if(ui.renaming!==n.id)return;
   const title=e.target.value.trim();
   if(title&&title!==name)n.name=title;
   ui.renaming='';
 };
 return h('input',{value:name,'aria-label':'直接修改标题',class:'ce-inline-title',maxlength:120,
   onVnodeMounted:v=>{v.el.focus();v.el.select()},onBlur:done,onKeydown:e=>{
     if(e.isComposing)return;
     if(e.key==='Enter')done(e);
     if(e.key==='Escape'){e.stopPropagation();ui.renaming=''}
   }});
}
