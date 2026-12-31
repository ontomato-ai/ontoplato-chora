import {h} from 'vue';
import {button} from '../src/multi/editor.mjs';
import {moveWithin,columnPair} from '../src/multi/layer-order.mjs';
import {tiles} from '../src/multi/model.mjs';

export function issues(s){
 const visible=s.p.layers.filter(l=>l.visible!==false);
 const results=[];
 const seen=new Set();
 for(const [i,l] of visible.entries()){
   const note=(text,under)=>results.push({layer:l,text,under});
   const view=s.rendered.value[l.id];
   const key=JSON.stringify([l.map,l.source,l.type,l.measure,l.category,l.aggregate,l.label,l.summary]);
   if(view?.error||view?.warning)note(view.error||view.warning);
   else if(!tiles(l.type)&&!s.loading[l.source]&&!s.loading[l.aggregate]&&view?.data?.length===0)note('暂无可见数据，请检查筛选和位置');
   if(seen.has(key))note('和另一层使用相同数据和图形，请核对是否重复');
   seen.add(key);
   const column=visible.slice(0,i).find(c=>columnPair(c,l));
   if(column)note('点位可能挡住三维柱',column);
   if(l.label&&visible.slice(0,i).some(v=>v.map===l.map&&v.label))note('多层同时标注，文字可能重叠');
 }
 return results;
}
export function move(s,from,to){
 const ui=s.adapters.studio;
 const next=moveWithin(s.p.layers,from,to,ui.locked);
 if(next===s.p.layers){ui.notice='请在同一地图内调整，不能跨过锁定的图层。';return}
 s.p.layers=next;
 ui.notice='顺序已更新，可撤销';
}
export function checks(s){
 const list=issues(s),ui=s.adapters.studio;
 return h('div',{class:'ce-checks'},[
   h('small','只检查当前可见图层，不修改数据。'),
   ...list.map(({layer:l,text,under})=>h('section',[
     button(l.name||l.id,()=>ui.layer(s,l.id)),h('p',text),
     under?button('把点位放到柱子下方',()=>move(s,l.id,under.id)):null
   ])),
   !list.length?h('p','暂未发现遮挡、重复或空图层提示。'):null
 ]);
}
export function batchTools(s,item){
 const ui=s.adapters.studio;
 const selected=s.p.layers.filter(l=>l.map===item.map&&ui.batch.has(l.id)&&!ui.locked.has(l.id));
 const update=fn=>{selected.forEach(fn);ui.notice='已更新 '+selected.length+' 层，可撤销'};
 const group=ui.groupName.trim();
 return h('div',{class:'ce-batch'},[
   h('small','拖动图层排序，越靠上越靠前。锁定仅在本次编辑有效。'),
   h('div',[button('显示所选',()=>update(l=>l.visible=true),{disabled:!selected.length}),
    button('隐藏所选',()=>update(l=>l.visible=false),{disabled:!selected.length}),
    button('清空选择',()=>ui.batch.clear(),{disabled:!ui.batch.size})]),
   h('div',[h('input',{placeholder:'分组名称','aria-label':'分组名称',value:ui.groupName,onInput:e=>ui.groupName=e.target.value}),
     button('分组 ('+selected.length+')',()=>update(l=>l.group=group),{disabled:!selected.length||!group})])
 ]);
}
