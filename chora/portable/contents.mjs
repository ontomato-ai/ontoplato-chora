import {h,ref,computed,onMounted,onBeforeUnmount,nextTick} from 'vue';
import {button} from '../src/multi/editor.mjs';
import {kinds,nameOf,widgetKinds} from '../src/multi/model.mjs';
import {canonical} from '../src/multi/contract.mjs';
import {itemLabel,sourceLabel} from '../src/business-labels.mjs';
import {selection} from './selected-edit.mjs';

const paths={
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
 data:'M4 6a8 3 0 1 0 16 0 8 3 0 1 0-16 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0',
 layer:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
 chart:'M4 3v17h17M9 15v-5M14 15V5M19 15v-3',
 fold:'M14 6l-6 6 6 6M20 5v14',open:'M10 6l6 6-6 6M4 5v14',
 eye:'M2 12Q12-3 22 12Q12 27 2 12ZM9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
 off:'M4 4l16 16M3 12q3-6 7-7M14 5q5 2 7 7l-2 3M5 15q6 6 11 3'
};
function icon(id){
 return h('svg',{width:16,height:16,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.7,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':true},h('path',{d:paths[id]}));
}
export function directory(s,ui,change,layerLabel){
 const root=ref(),search=ref(''),collapsed=ref(false),drawer=ref(false),compact=ref(false),small=ref(false),closed=ref(new Set());
 let resize,lastWidth;
 onMounted(()=>{
   const work=root.value.closest('.mx-work');
   if(!work)return;
   resize=new ResizeObserver(([e])=>{
     const w=e.contentRect.width;
     // Row height and sidebar changes also trigger ResizeObserver. Keep the
     // user's directory state until the available width actually changes.
     if(w===lastWidth)return;
     lastWidth=w;
     small.value=w<920;
     compact.value=w<980;
     if(!compact.value)drawer.value=false;
   });
   resize.observe(work);
 });
 onBeforeUnmount(()=>resize?.disconnect());
 const open=computed(()=>compact.value?drawer.value:!collapsed.value);
 function toggle(){
   if(compact.value)drawer.value=!drawer.value;
   else collapsed.value=!collapsed.value;
   nextTick(()=>root.value?.querySelector(open.value?'input[type=search]':'button')?.focus());
 }
 function choose(fn){fn();drawer.value=false}
 function map(id,section='常用'){
   change('地图');ui.mapId=id;ui.section=section;
 }
 function row(item,label,type,action,layer=false){
   const active=selection(s)?.id===item.id||ui.mode==='地图'&&ui.section==='数据来源'&&ui.sourceId===item.id;
   function activate(){
     choose(action);
     nextTick(()=>{
       if(s.p.freeBoard&&ui.locate&&ui.locate(item.map||item.id,!!item.map))return;
       const work=root.value?.closest('.mx-work');
       const target=item.component?'[data-widget="'+CSS.escape(item.id)+'"]':item.map?'[data-map="'+CSS.escape(item.map)+'"]':null;
       const element=target&&work?.querySelector(target);
       const overview=element?.closest('.mc-overview');
       if(overview)overview.open=true;
       element?.scrollIntoView({block:'nearest',inline:'nearest'});
     });
   }
   return h('div',{class:'mc-row',key:item.id,'data-name':label+' '+type},[
     button([h('span',label),h('small',type)],activate,{title:label,'aria-pressed':active}),
     layer?button(icon(item.visible===false?'off':'eye'),()=>{item.visible=item.visible===false},{
       disabled:ui.locked.has(item.id),'aria-label':(item.visible===false?'显示':'隐藏')+label,title:item.visible===false?'显示':'隐藏'
     }):null
   ]);
 }
 function group(key,title,items,render,add){
   const term=search.value.trim().toLowerCase();
   const entries=items.map(render).filter(entry=>!term||entry.props['data-name'].toLowerCase().includes(term));
   if(term&&!entries.length)return null;
   const show=!!term||!closed.value.has(key);
   return h('section',{key},[
     h('header',[button([icon(key),title,h('small',String(entries.length))],()=>closed.value.has(key)?closed.value.delete(key):closed.value.add(key),{'aria-expanded':show}),
       add?button('＋',()=>choose(add),{'aria-label':'添加'+title,title:'添加'+title}):null]),
     show?entries:null,
     show&&!entries.length?h('small',key==='data'?'点击 ＋ 选择数据':'尚未添加'):null
   ]);
 }
 function render(){
   const p=s.p;
   const groups=[
     group('map','地图视图',p.maps,(m,i)=>row(m,m.name||'地图 '+(i+1),'底图和视角',()=>map(m.id))),
     group('data','数据',p.sources,d=>row(d,sourceLabel(d),(s.rows[d.id]?.length??0)+' 条',()=>{
       map(p.maps.find(m=>m.source===d.id)?.id??p.maps[0].id,'数据来源');ui.sourceId=d.id;
     }),ui.make?()=>ui.making=true:null),
     group('layer','图层',[...p.layers].reverse(),l=>row(l,layerLabel(p,l),kinds[l.type],()=>ui.layer(s,l.id),true),
       ()=>{if(!p.sources.length&&ui.make){ui.making=true;return}change('图层');ui.section='管理';ui.addLayer=true}),
     group('chart','组件',p.nodes,n=>row(n,itemLabel(p.sources.find(d=>d.id===n.source),n),widgetKinds[canonical(nameOf(n.component))],()=>ui.select(n.id)),()=>change('添加'))
   ].filter(Boolean);
   return h('aside',{ref:root,'aria-label':'地图内容',class:['mc-tree',{'mc-drawer':compact.value,'mc-mini':!open.value,'mc-small':small.value}],
     onKeydown:e=>{if(e.key==='Escape'&&drawer.value)toggle()}},[
     open.value?h('header',[h('strong','画布大纲'),button(icon('fold'),toggle,{'aria-label':'收起大纲',title:'收起大纲'})]):button([icon('open'),h('span','大纲')],toggle,{class:'mc-mini-toggle','aria-label':'展开画布大纲',title:'展开画布大纲'}),
     open.value?h('input',{type:'search',placeholder:'查找图层、组件或数据','aria-label':'查找地图内容',value:search.value,onInput:e=>search.value=e.target.value}):null,
     open.value?h('div',{class:'mc-list'},groups.length?groups:h('p','没有匹配的内容')):null,
     open.value?h('footer',[button('布局',()=>choose(()=>map(ui.mapId||p.maps[0].id,'控件与布局'))),
       button('联动',()=>choose(()=>change('联动'))),button('检查',()=>choose(()=>map(ui.mapId||p.maps[0].id,'检查')))]):null
   ]);
 }
 return {render,toggle,open,small};
}
