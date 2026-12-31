import {linkedField} from './drag-links.mjs';
import {uid} from '../../src/multi/model.mjs';
import {fieldPlan,distribution} from './field-binding.mjs';

export const styles={Column:'三维柱',Bubble:'气泡',Color:'分级色',Heatmap:'热力'};
export function recommend(stats){
 if(!stats.bins)return [];
 if(stats.min<0||stats.max===0)return ['Color'];
 return ['Column','Bubble','Color','Heatmap'];
}
function build(s,field,target){
 const ui=s.adapters.studio;
 if(!s.edit.value||s.adapters.readOnly||ui.batchPreview||ui.whole)throw Error('请先返回可编辑画布。');
 field=linkedField(s.p,field,target,s.active.value);
 const rows=s.data.value[field.source];
 if(s.errors[field.source]||s.loading[field.source])throw Error('数据未就绪，请刷新后再试。');
 if(!rows?.length||!rows.some(r=>r[field.key]!=null))throw Error('暂无可用数据。');
 const chart=s.p.nodes.find(n=>n.id===target);
 if(field.numeric){
   if(rows.some(r=>!Number.isFinite(r[field.key])))throw Error('存在空值或非数值，请先核对指标。');
   if(!chart){
     const stats=distribution(rows,field.key),options=recommend(stats);
     if(field.style&&!options.includes(field.style))throw Error('请使用分级色保留负值或零值。');
     field={...field,style:field.style||options[0],max:stats.max};
   }
 }
 if(field.extra?.numeric&&rows.some(r=>!Number.isFinite(r[field.extra.key])))throw Error('组合指标有缺失值，请重新选择。');
 const result=fieldPlan(s.p,field,target,s.active.value,ui.locked,uid('visual'));
 const node=result.next.nodes.find(n=>n.id===target);
 if(chart&&s.filters.has(chart.id)&&(chart.config.dimension!==node.config.dimension||chart.component!==node.component||chart.component.endsWith('Histogram')))
   throw Error('请先清除此图表的筛选。');
 return {result,node,field};
}
export function bind(s,input,target,preview=false){
 const ui=s.adapters.studio;
 const {result,node,field}=build(s,input,target);
 const column=!node&&field.style==='Column';
 if(preview){
   ui.trial=node?{node}:{layers:result.next.layers};
   if(column)ui.restoreFrame=s.runtime.get(target)?.previewColumns?.();
   ui.dockNote='预览 · '+(node?node.name:(styles[field.style]||'地图标签')+(field.linked?' · '+field.label:''))+'，松开应用，移开取消';
   return;
 }
 if(node){
   s.p.nodes.splice(s.p.nodes.findIndex(n=>n.id===node.id),1,node);ui.select(node.id);
 }else{
   const map=s.p.maps.find(m=>m.id===target);
   const next=result.next.maps.find(m=>m.id===target);
   s.p.layers=result.next.layers;
   if(map.pitch!==next.pitch)map.pitch=next.pitch;
   ui.layer(s,result.layer);
   if(column)s.runtime.get(target)?.showColumns?.();
 }
 ui.dockNote='已应用“'+field.label+'”，可撤销。';
}
function leave(ui){
 ui.trial=null;ui.restoreFrame?.();ui.restoreFrame=null;
 ui.dropId='';ui.dropError=false;
}
export function clear(ui){
 leave(ui);ui.dragField=null;
}
function accept(s,e,finish){
 const ui=s.adapters.studio,field=ui.dragField;
 if(!field)return;
 const el=e.target.closest('[data-widget],[data-map]');
 e.preventDefault();e.stopPropagation();
 if(!el||!e.currentTarget.contains(el)){leave(ui);return}
 const id=el.dataset.widget||el.dataset.map;
 const style=e.target.closest('[data-drop-style]')?.dataset.dropStyle;
 if(style&&field.style!==style&&ui.dragOptions.some(v=>v.id===style)){field.style=style;ui.dropId=''}
 if(!finish&&ui.dropId===id){e.dataTransfer.dropEffect=ui.dropError?'none':'copy';return}
 leave(ui);ui.dropId=id;
 try{
   e.dataTransfer.dropEffect='copy';
   bind(s,field,id,!finish);
 }catch(err){ui.dockNote=err.message;ui.dropError=true;e.dataTransfer.dropEffect='none'}
 finally{if(finish)clear(ui)}
}
export const dockEvents=s=>({
 onDragenterCapture:e=>{if(e.target.closest('[data-drop-style]'))accept(s,e,false)},
 onDragoverCapture:e=>accept(s,e,false),onDropCapture:e=>accept(s,e,true),
 onDragleaveCapture:e=>{
   const ui=s.adapters.studio;
   const el=e.target.closest('[data-widget],[data-map]');
   if(!ui.dragField||!ui.dropId||!el||el.contains(e.relatedTarget))return;
   const r=el.getBoundingClientRect();
   if(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom){
     leave(ui);ui.dockNote='拖至地图或图表预览';
   }
 }
});
