import {defineComponent,ref,computed,h,nextTick,onBeforeUnmount,watch} from 'vue';
import {suggestion,formatSample,fieldRows,sourceRows,filterRows} from './choice-data.mjs';

const pageSize=30;
const button=(text,click,attrs={})=>h('button',{type:'button',onClick:click,...attrs},text);
const Choice=defineComponent({
 props:['config'],
 setup(props){
   const c=()=>props.config;
   const anchor=ref(),box=ref(),input=ref(),open=ref(false),query=ref(''),sort=ref(-1),asc=ref(true),index=ref(0);
   const batch=ref([]);
   const favorites=ref([]),recent=ref([]),filter=ref('全部'),pinned=ref(false);
   const listed=computed(()=>open.value?c().list():[]);
   const rows=computed(()=>{
     const subset=listed.value.filter(row=>filter.value==='全部'||filter.value==='推荐'&&row.reason||
       (filter.value==='常用'?favorites.value:filter.value==='最近'?recent.value:[]).includes(row.id));
     const result=filterRows(subset,query.value,sort.value,asc.value);
     if(filter.value==='最近'&&sort.value<0)result.sort((a,b)=>recent.value.indexOf(a.id)-recent.value.indexOf(b.id));
     return result;
   });
   const start=computed(()=>Math.floor(index.value/pageSize)*pageSize);
   const active=computed(()=>rows.value[index.value]);
   let clear,hold;
   function position(){
     if(!open.value)return;
     const r=anchor.value.getBoundingClientRect(),el=box.value,w=el.offsetWidth,h=el.offsetHeight;
     if(!r.width||r.bottom<0||r.top>innerHeight){close();return}
     if(pinned.value)return;
     const x=r.left>w+16?r.left-w-8:r.right+w+16<innerWidth?r.right+8:(innerWidth-w)/2;
     el.style.left=Math.round(Math.max(8,x))+'px';
     el.style.top=Math.round(Math.max(8,Math.min(innerHeight-h-8,r.top-40)))+'px';
   }
   function drag(e){
     if(e.target.closest('button')||e.button!==0)return;
     const el=box.value,handle=e.currentTarget,r=el.getBoundingClientRect();
     handle.setPointerCapture(e.pointerId);
     handle.onpointermove=event=>{
       pinned.value=true;
       el.style.left=Math.max(8,Math.min(innerWidth-r.width-8,r.left+event.clientX-e.clientX))+'px';
       el.style.top=Math.max(8,Math.min(innerHeight-el.offsetHeight-8,r.top+event.clientY-e.clientY))+'px';
     };
     handle.onlostpointercapture=()=>{handle.onpointermove=null;handle.onlostpointercapture=null};
   }
   function move(i,scroll=true){
     index.value=Math.max(0,Math.min(i,rows.value.length-1));
     if(scroll)nextTick(()=>box.value?.querySelector('[data-current=true]')?.scrollIntoView({block:'nearest'}));
   }
   function reset(){
     clearTimeout(hold);clear?.();clear=null;
   }
   function hover(i){
     move(i,false);reset();
     const item=active.value;
     if(item&&!item.disabled)hold=setTimeout(()=>{clear=c().preview?.(item.id)},100);
   }
   function cleanup(){
     reset();open.value=false;batch.value=[];
     window.removeEventListener('resize',position);
     window.removeEventListener('scroll',reposition,true);
   }
   function reposition(e){if(!box.value?.contains(e.target))position()}
   function close(){
     if(box.value?.matches(':popover-open'))box.value.hidePopover();
     cleanup();
   }
   async function show(){
     if(open.value){close();return}
     open.value=true;await nextTick();
     if(!box.value)return;
     box.value.showPopover();position();
     move(rows.value.findIndex(row=>row.id===String(c().value)));
     input.value?.focus({preventScroll:true});
     window.addEventListener('resize',position);
     window.addEventListener('scroll',reposition,true);
   }
   function toggle(row){
     batch.value=batch.value.includes(row.id)?batch.value.filter(v=>v!==row.id):[...batch.value,row.id];
   }
   function commitBatch(){
     const ids=batch.value.slice();
     if(!ids.length)return;
     close();c().batch(ids);
   }
   function choose(row){
     if(!row||row.disabled||c().disabled)return;
     recent.value=[row.id,...recent.value.filter(v=>v!==row.id)].slice(0,10);
     close();anchor.value?.focus({preventScroll:true});c().change(row.id);
   }
   function key(e){
     e.stopPropagation();
     if(e.isComposing||e.keyCode===229)return;
     if(e.key==='Escape'){e.preventDefault();close();anchor.value.focus();return}
     if(e.key==='Enter'&&e.target===input.value){e.preventDefault();choose(active.value);return}
     if(['ArrowDown','ArrowUp','PageDown','PageUp'].includes(e.key)){
       e.preventDefault();move(index.value+(e.key.endsWith('Down')?1:-1)*(e.key.startsWith('Page')?pageSize:1));
       hover(index.value);
     }
   }
   watch(()=>c().scope,()=>{query.value='';filter.value='全部';favorites.value=[];recent.value=[];if(open.value)close()});
   watch([query,filter],()=>{reset();move(0)});
   onBeforeUnmount(cleanup);
   function table(){
     const headers=c().headers;
     const fave=row=>button(favorites.value.includes(row.id)?'★':'☆',e=>{
       e.preventDefault();e.stopPropagation();
       favorites.value=favorites.value.includes(row.id)?favorites.value.filter(v=>v!==row.id):[...favorites.value,row.id];move(index.value);
     },{'aria-label':'常用 '+row.cells[0],'aria-pressed':favorites.value.includes(row.id),class:'dc-star'});
     return h('div',{class:'dc-scroll',onMouseleave:reset},h('table',[
       h('thead',h('tr',headers.map((label,i)=>h('th',{scope:'col','aria-sort':sort.value===i?asc.value?'ascending':'descending':'none'},
         button(label+(sort.value===i?asc.value?' ↑':' ↓':''),()=>{reset();asc.value=i!==sort.value||!asc.value;sort.value=i;move(0)}))))),
       h('tbody',rows.value.slice(start.value,start.value+pageSize).map((row,j)=>h('tr',{
         key:row.id,'data-current':row===active.value,'aria-selected':row.id===String(c().value),'aria-disabled':!!row.disabled,
         onMouseenter:()=>hover(start.value+j),onClick:()=>choose(row)
       },row.cells.map((v,i)=>h('td',{title:String(v)},i?formatSample(v):[c().batch?h('input',{type:'checkbox','aria-label':'勾选'+row.cells[0],checked:batch.value.includes(row.id),
         onClick:e=>e.stopPropagation(),onChange:()=>toggle(row)}):fave(row),button(String(v),null,{disabled:row.disabled}),row.reason?h('small',{class:'dc-reason'},row.reason):null]))) ))
     ]));
   }
   return ()=>[
     button([h('span',String(c().label||'请选择')),h('span',{'aria-hidden':true},'⌄')],show,{ref:anchor,class:'dc-anchor','aria-label':c().name,
       title:c().name+' · '+(c().label||'请选择'),disabled:c().disabled,'aria-haspopup':'dialog','aria-expanded':open.value}),
     h('div',{ref:box,popover:'auto',role:'dialog','aria-label':'选择'+c().name,class:'dc-popup',
       onBeforetoggle:e=>{if(e.newState==='closed')cleanup()},onKeydown:key,onClick:e=>{e.stopPropagation();if(e.target.tagName!=='INPUT')e.preventDefault()}},
       open.value?[
         h('header',{onPointerdown:drag},[h('strong',c().name),h('small',c().hint||'选择一行即可应用'),
           button(pinned.value?'恢复位置':'固定位置',()=>{pinned.value=!pinned.value;position()},{'aria-pressed':pinned.value}),button('×',close,{'aria-label':'关闭选择'})]),
         h('input',{ref:input,type:'search','aria-label':'搜索'+c().name,placeholder:'搜索名称、来源或样例',value:query.value,onInput:e=>query.value=e.target.value}),
         h('div',{class:'dc-tabs'},['全部',...listed.value.some(r=>r.reason)?['推荐']:[],...c().batch?[]:['常用'],'最近'].map(v=>button(v,()=>filter.value=v,{'aria-pressed':filter.value===v}))),
         rows.value.length?table():h('p',{role:'status'},query.value?'没有匹配项，请换个关键词。':filter.value==='常用'?'点击行首星标，加入本次常用。':filter.value==='最近'?'当前设置还没有选择记录。':'暂无可用数据'),
         h('footer',[h('small',{'aria-live':'polite'},rows.value.length?'第 '+(index.value+1)+' / '+rows.value.length+' 项':'0 项'),
           c().batch&&batch.value.length?button('查看已选 '+batch.value.length+' 项',commitBatch):null,
           rows.value.length>pageSize?[button('上一页',()=>move(start.value-pageSize),{disabled:!start.value}),button('下一页',()=>move(start.value+pageSize),{disabled:start.value+pageSize>=rows.value.length})]:null,
           h('small','↑ ↓ 选择　Enter 应用　Esc 取消')])
       ]:null)
   ];
 }
});
export const picker=config=>h(Choice,{key:config.name,config});
export function fields(name,value,items,change,s,id,opts={}){
 const owner=s?.p.sources.find(a=>a.id===id);
 return picker({name,value,scope:id??opts.owner,label:items[value],change,headers:['指标名称','数据来源','类型','数据样例'],
   list:()=>fieldRows(items,opts.rows??s?.data.value[id],owner?.name??opts.owner,opts.attrs).map(r=>{
     const derived=owner?.display?.derived?.find(d=>d.as===r.id);
     const linked=s?.p.sources.find(a=>a.id===derived?.source);
     if(linked)r.cells[1]=linked.name;
     if((opts.numeric||name==='数值依据')&&r.id&&r.cells[2]==='文本'&&r.id!==value){
       r.disabled=true;r.cells[2]='文本 · 不能计算';
     }
     r.reason=suggestion(name,r);return r;
   }),...opts});
}
export function sources(name,value,items,change,s){
 return picker({name,value,label:items[value],change,headers:['业务对象','类型','已加载','主要字段'],list:()=>sourceRows(items,s)});
}
