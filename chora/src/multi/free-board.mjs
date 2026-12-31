import {shortcuts} from './board-keys.mjs';
import {Floating} from './floating.mjs';
import {CanvasDialog,selectionActions,expandGroups} from './free-actions.mjs';
import {Navigator} from './free-navigator.mjs';
import {receiver} from './free-drop.mjs';
import {arrange,smartMove,distribute} from './free-arrange.mjs';
import {compactView} from './compact-view.mjs';
import {viewport} from './free-view.mjs';
import {onBeforeUnmount,h,defineComponent,ref,shallowRef,computed,watch} from 'vue';
import {avoidOverlap,collisions,frames,parts,aligned,resized,shifted,updateFrames,snap,span} from './free-geometry.mjs';
import {itemLabel} from '../business-labels.mjs';

const btn=(text,click,attrs={})=>h('button',{type:'button',onClick:click,...attrs},text);
const operations=['左对齐','右对齐','顶对齐','底对齐','水平居中','垂直居中','等宽','等高','水平等间距','垂直等间距'];
const quantize=(n,on)=>on?Math.round(n/snap)*snap:Math.round(n);
export const FreeBoard=defineComponent({
 props:['state'],
 setup({state:s},{slots}){
   const p=s.p,ui=s.adapters.studio;
   const editing=computed(()=>!!ui&&s.edit.value);
   const selected=ref([]),preview=shallowRef(null),snapping=ref(true),feedback=ref('');
   const boxes=computed(()=>s.adapters.previewFrames?.()??frames(p));
   const items=computed(()=>parts(p));
   const visible=computed(()=>editing.value||s.adapters.layoutPreview||s.adapters.previewFrames?
     boxes.value:compactView(items.value,boxes.value,view.available.value));
   const box=i=>preview.value?.get(i.id)??visible.value.get(i.id);
   const labelFor=(item,index)=>item.component?itemLabel(p.sources.find(v=>v.id===item.source),item):item.name||'地图 '+(index+1);
   const view=viewport(s,items,boxes,selected,choose,labelFor,editing,feedback);
   const selection=selectionActions(p,view,selected,boxes,feedback);
   const dialog=ref('');
   const nav=ref(false),styles=ref(false),reflow=ref(false);
   watch(editing,()=>{dialog.value='';selection.cancel();nav.value=false;styles.value=false});
   const brief=ref(''),briefOpen=ref(false);
   async function optimizeAll(useAssistant,goal){
     selected.value=[];
     feedback.value='';
     try{await ui.optimize(useAssistant,goal);briefOpen.value=false}catch(error){feedback.value=error.message}
   }
   function beautyBar(){
     return h('div',{class:'dt-styles'},[
       ...Object.entries(ui.looks).map(([key,style])=>btn([h('i',{style:{background:style.color}}),style.name],()=>{
         try{ui.batchPreview=ui.beautify(p,key,reflow.value);styles.value=false}
         catch(e){feedback.value=e.message}
       },{title:'预览'+style.name})),
       h('label',[h('input',{type:'checkbox',checked:reflow.value,onChange:e=>reflow.value=e.target.checked}),'同时自动排版']),
       btn('收起',()=>styles.value=false)
     ]);
   }
   const drop=receiver(s,view,editing,feedback,preview);
   function gallery(){
     selected.value=[];ui.mode='添加';ui.notice='';view.settings.value=true;
   }
   watch([selected,editing,()=>ui?.mode==='联动'],()=>{
     if(!ui)return;
     if(ui.whole)ui.cancelWhole();
     const ids=selected.value;
     ui.multi=editing.value&&ids.length>1&&ui.mode!=='联动'?{
       id:crypto.randomUUID(),ids:[...ids],name:items.value.filter(i=>ids.includes(i.id)).map(labelFor).join('、')
     }:null;
   },{flush:'sync'});
   onBeforeUnmount(()=>{if(ui)ui.multi=null});
   function quick(){
     if(ui.multi)return ui.multiTools?.(s,ui.multi);
     if(selected.value.length!==1||!ui.directTools)return null;
     const index=items.value.findIndex(i=>i.id===selected.value[0]);
     const item=items.value[index];
     if(!item||ui.mode==='添加'||ui.mode==='联动'||(ui.mode==='组件'&&ui.selected!==item.id))return null;
     const layer=ui.mode==='图层'&&p.layers.find(l=>l.id===s.active.value&&l.map===item.id);
     if(layer)return ui.directTools(s,layer,layer.name||'图层',()=>view.settings.value=true,()=>selected.value=[]);
     return ui.directTools(s,item,labelFor(item,index),()=>{
       choose(item,false);view.settings.value=true;
     },()=>selected.value=[]);
   }
   const overlap=computed(()=>editing.value?collisions(new Map(items.value.map(i=>[i.id,box(i)]))):new Set());
   const resolve=(edits,axis)=>ui.avoid===false?edits:avoidOverlap(boxes.value,edits,axis);
   const expanded=ref(false);
   const clear=()=>{selected.value=[];feedback.value=''};
   const keys=shortcuts(s,selected,boxes,feedback,clear);
   function menu(){
     const ids=selected.value,item=p.nodes.find(n=>n.id===ids[0]);
     const one=ids.length===1;
     const paint=one&&item&&ui.appearanceOf?.(item);
     const enabled=ui.brush&&ids.every(id=>{
       const n=p.nodes.find(v=>v.id===id);
       return n&&ui.appearanceOf?.(n)?.kind===ui.brush.kind;
     });
     const options={
       '放大选区':()=>view.zoomTo(ids),
       ...one&&item&&ui.paste?{'复制一份':()=>ui.paste(s,item)}:{},
       ...paint?{'复制样式':()=>{ui.brush=paint;feedback.value='已复制样式，选择同类组件后粘贴'}}:{},
       ...enabled?{'粘贴样式':()=>{p.nodes=ui.paintCards(p,ids,ui.brush);feedback.value='已应用样式，可撤销'}}:{},
       ...one?{'置顶':()=>view.depth(true),'置底':()=>view.depth(false)}:{}
     };
     for(const b of selection.tools().slice(1))if(b&&!b.props.disabled)options[b.children]=b.props.onClick;
     return h('select',{'aria-label':'对象操作',value:'',onChange:e=>{
       const run=options[e.target.value];e.target.value='';
       try{run()}catch(err){feedback.value=err.message}
     }},[h('option',{value:'',disabled:true},'对象操作'),...Object.keys(options).map(v=>h('option',{value:v},v))]);
   }
   const guides=ref([]),preset=ref('自动');
   function suggest(mode){
     const next=JSON.parse(JSON.stringify(p));
     try{
       const plan=mode==='经营总览'?'左右分栏':mode==='地图对比'?'地图优先':'上下分区';
       updateFrames(next,arrange(next,plan));
       ui.batchPreview={base:JSON.stringify(p),next,lines:[mode+' · '+plan,'保留现有数据、筛选和联动'],arranged:true};
       expanded.value=false;
     }catch(e){feedback.value=e.message}
   }
   function arrangeAll(){
     if(!commit(arrange(p,preset.value)))return;
     selected.value=[];
     view.mode.value='全图';
     view.host.value.scrollTo(0,0);
   }
   let drag=null;
   function cancel(){drag=null;preview.value=null;guides.value=[]}
   watch(()=>items.value.map(i=>i.id).join('/'),()=>{cancel();selected.value=selected.value.filter(id=>items.value.some(i=>i.id===id))});
   watch(editing,()=>{cancel();selected.value=[]});
   function choose(i,add){
     if(add){
       const ids=expandGroups(boxes.value,[i.id]);
       selected.value=selected.value.includes(i.id)?selected.value.filter(id=>!ids.includes(id)):expandGroups(boxes.value,[...selected.value,i.id]);
     }else if(!selected.value.includes(i.id))selected.value=[i.id];
     if(!add)selected.value=expandGroups(boxes.value,selected.value);
     if(i.component)ui.select(i.id);
     else{ui.mode='地图';ui.section='常用';ui.mapId=i.id}
     feedback.value='';
   }
   function commit(edits){
     try{updateFrames(p,edits);feedback.value='已更新，可撤销';return true}
     catch(e){feedback.value=e.message}
   }
   function align(op){
     const ids=selected.value;
     try{
       const list=ids.map(id=>boxes.value.get(id));
       const values=op.endsWith('等间距')?distribute(list,op==='水平等间距'?'x':'y'):aligned(list,op);
       commit(resolve(new Map(ids.map((id,i)=>[id,values[i]])),['顶对齐','底对齐','垂直居中'].includes(op)?'x':'y'))}
     catch(e){feedback.value=e.message}
   }
   function handlers(item,size){
     function moves(dx,dy){
       const {ids,start}=drag;
       const list=size?[resized(item,start[0],dx,dy)]:shifted(start,dx,dy);
       return resolve(new Map(ids.map((id,i)=>[id,list[i]])));
     }
     function move(e){
       if(drag?.pointer!==e.pointerId)return;
       const snapTo=snapping.value&&!e.altKey;
       const dx=quantize((e.clientX-drag.x)*span/drag.width,snapTo);
       const dy=quantize((e.clientY-drag.y)/drag.zoom,snapTo);
       if(!snapTo){guides.value=[];preview.value=moves(dx,dy);return}
       const others=[...boxes.value].filter(([id])=>!drag.ids.includes(id)).map(([,b])=>b);
       const {final,lines}=smartMove(item,drag.start,others,dx,dy,drag.width,drag.zoom,size);
       guides.value=lines;
       preview.value=resolve(new Map(drag.ids.map((id,i)=>[id,final[i]])));
     }
     return {
       onPointerdown:e=>{
         if(drag||e.button!==0||!e.isPrimary)return;
         choose(item,e.shiftKey&&!size);
         if(!selected.value.includes(item.id))return;
         if(selected.value.some(id=>boxes.value.get(id)?.locked)){feedback.value='位置已锁定';return}
         const ids=size?[item.id]:selected.value.slice();
         e.currentTarget.setPointerCapture(e.pointerId);
         drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,width:view.grid.value.getBoundingClientRect().width,
           zoom:view.grid.value.getBoundingClientRect().width/view.grid.value.offsetWidth,
           ids,start:ids.map(id=>boxes.value.get(id)),base:JSON.stringify(p)};
       },
       onPointermove:move,
       onPointerup:e=>{
         if(drag?.pointer!==e.pointerId)return;
         move(e);
         if(JSON.stringify(p)!==drag.base)feedback.value='地图已变化，请重新拖动';
         else if(drag.x!==e.clientX||drag.y!==e.clientY)commit(preview.value);
         cancel();
       },
       onLostpointercapture:cancel,onPointercancel:cancel,
       onKeydown:e=>{
         if(e.key==='Escape'){cancel();return}
         const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
         if(!delta||drag)return;
         e.preventDefault();choose(item,false);
         const ids=size?[item.id]:selected.value.slice();
         drag={ids,start:ids.map(id=>boxes.value.get(id))};
         commit(moves(...delta.map(n=>n*(e.shiftKey?snap:1))));cancel();
       }
     };
   }
   function tile(item,index){
     const f=box(item),active=editing.value&&selected.value.includes(item.id);
     const label=labelFor(item,index);
     const pos={left:f.x/10+'%',top:f.y+'px',width:f.w/10+'%',height:f.h+'px',zIndex:active?100002:(f.z??0)+1};
     const rule=editing.value&&ui.mode==='联动'&&ui.rule?.scope==='targets'?ui.rule:null;
     const linked=rule&&(rule.targets.includes(item.id)||(!item.component&&p.layers.some(l=>l.map===item.id&&rule.targets.includes(l.id))));
     return h('section',{'data-linked':!!linked,'data-trigger':rule?.from===item.id,class:'fb-box',key:item.id,style:pos,'data-frame':item.id,'data-picked':active,'data-overlap':overlap.value.has(item.id)},[
       rule?ui.ruleBadge?.(s,item):null,
       editing.value?h('div',{class:'fb-handle'},[
         h('input',{type:'checkbox','aria-label':'多选 '+label,checked:active,onChange:()=>choose(item,true)}),
         h('button',{type:'button',title:'拖动或使用方向键移动','aria-label':'拖动 '+label,...handlers(item,false)},(f.locked?'已锁定 · ':f.group?'组合 · ':'⠿  ')+label),
         active?h('small',Math.round(f.w/10)+'% × '+f.h):null
       ]):null,
       h('div',{class:'fb-body',onClickCapture:editing.value?e=>{
         if(rule&&!item.component)return;
         if(ui.mode==='联动'&&item.component&&ui.rule?.scope==='targets'){
           ui.attributes(s,item).onClickCapture(e);return;
         }
         if(!item.component&&e.target.closest('input,select,button,a'))return;
         if(!item.component&&ui.mode==='图层'&&p.layers.some(l=>l.id===s.active.value&&l.map===item.id)&&e.target.closest('canvas')){
           selected.value=[item.id];return;
         }
         selected.value=[item.id];choose(item,false);
       }:undefined},slots.default({item})),
       editing.value?h('button',{type:'button',class:'fb-corner','aria-label':'调整大小 '+label,title:'拖动或使用方向键调整大小',...handlers(item,true)},'◢'):null
     ]);
   }
   return ()=>h('div',{tabindex:editing.value?-1:undefined,onKeydown:editing.value?keys:undefined,
     onClick:editing.value?e=>{
       if(!e.target.closest('button,input,textarea,select,canvas,a,[contenteditable]'))e.currentTarget.focus({preventScroll:true});
     }:undefined,'data-look':p.freeTheme,class:['fb-root',{'fb-focus':view.focus.value,'fb-properties':view.settings.value,'fb-edit':editing.value}]},[
     editing.value?view.toolbar([
       btn('组件库',gallery,{class:'dt-library'}),
       selection.tools()[0],
       ui.optimize&&!s.adapters.workspace?btn(ui.whole?'停止等待':ui.assistant?'智能优化':'整图预览',()=>ui.whole?ui.cancelWhole():optimizeAll(!!ui.assistant),
         {class:'ft-optimize',title:'分析整张地图的组件和布局，确认后再应用'}):null,
       ui.optimize?btn('说出重点',()=>briefOpen.value=!briefOpen.value,{'aria-expanded':briefOpen.value}):null,
       btn('画布工具',()=>expanded.value=!expanded.value,{'aria-expanded':expanded.value})
     ]):null,
     editing.value&&briefOpen.value?h('form',{class:'bf-form',onSubmit:e=>{e.preventDefault();if(brief.value.trim())optimizeAll(!!ui.assistant,brief.value.trim())}},[
       h('input',{'aria-label':'业务重点',maxlength:160,placeholder:'例如：突出月租高的门店，地图尽可能大，图表辅助',value:brief.value,
         onInput:e=>brief.value=e.target.value,onVnodeMounted:v=>v.el.focus(),onKeydown:e=>{if(e.key==='Escape')briefOpen.value=false}}),
       btn('本地预览',()=>optimizeAll(false,brief.value.trim()),{disabled:!brief.value.trim()||!!ui.whole}),
       h('button',{type:'submit',class:'mx-primary',disabled:!brief.value.trim()||!!ui.whole},ui.assistant?'让助手设计':'生成方案')
     ]):null,
     editing.value&&expanded.value?h('div',{class:'fb-tools fb-extra',onKeydown:e=>{if(e.key==='Escape')expanded.value=false}},[
       h('label',[h('input',{type:'checkbox',checked:ui.avoid!==false,onChange:e=>ui.avoid=e.target.checked}),'自动避让']),
       h('label',[h('input',{type:'checkbox',checked:snapping.value,onChange:e=>snapping.value=e.target.checked}),'智能吸附']),
       h('select',{'aria-label':'预览与模板',value:'',onChange:e=>{dialog.value=e.target.value;e.target.value=''}},
         [h('option',{value:'',disabled:true},'预览与模板'),...['多尺寸预览','另存为模板',...ui.listTemplates?['复用模板组件']:[]].map(v=>h('option',{value:v},v))]),
       h('details',{class:'ft-help'},[h('summary','快捷键'),h('small','Ctrl / ⌘ + C 复制、V 粘贴、D 复制一份、G 组合、Shift + G 取消组合、A 全选、Z 撤销、Shift + Z 重做。Delete 移除组件，Esc 取消选择。')]),
       ui.openDesign?btn('设计模板库',()=>dialog.value='设计模板库'):null,
       btn('缩略导航',()=>nav.value=!nav.value,{'aria-pressed':nav.value}),
       ui.optimize?btn('本地建议',()=>optimizeAll(false)):null,
       ui.beautify?btn('智能美化',()=>styles.value=!styles.value,{'aria-expanded':styles.value}):null,
       h('select',{'aria-label':'排版方式',value:preset.value,onChange:e=>preset.value=e.target.value},
         ['自动','地图优先','左右分栏','上下分区'].map(v=>h('option',{value:v},v))),
       h('select',{'aria-label':'场景排版',value:'',onChange:e=>{suggest(e.target.value);e.target.value=''}},
         [h('option',{value:'',disabled:true},'场景排版'),...['经营总览','地图对比','分区分析'].map(v=>h('option',{value:v},v))]),
       btn('一键排版',arrangeAll,{class:'fb-auto',title:'重新排列全部地图和组件，可一次撤销'})
     ]):null,
     editing.value&&dialog.value==='设计模板库'?ui.openDesign(s,()=>dialog.value=''):
     editing.value&&dialog.value==='复用模板组件'?ui.reuse(s,()=>dialog.value=''):editing.value&&dialog.value?h(CanvasDialog,{state:s,kind:dialog.value,close:()=>dialog.value=''}):null,
     editing.value&&styles.value?beautyBar():null,
     editing.value&&selected.value.length&&!preview.value&&ui.mode!=='联动'&&ui.mode!=='添加'?
       h(Floating,{view,ids:selected.value,dismiss:clear},{default:()=>[
         quick(),
         h('div',{class:'fb-context'},[
           menu(),
           selected.value.length>1?h('select',{'aria-label':'对齐方式',value:'',onChange:e=>{align(e.target.value);e.target.value=''}},
             [h('option',{value:'',disabled:true},'对齐与分布'),...operations.map(x=>h('option',{value:x,disabled:x.endsWith('等间距')&&selected.value.length<3},x))]):null,
           selected.value.length>1?btn('清除选择',clear):null
         ])
       ]}):null,
     editing.value&&ui.whole?h('small',{class:'fb-status',role:'status'},'正在等待整图建议，取消等待不会停止问答。'):null,
     editing.value&&(overlap.value.size||feedback.value)?h('small',{class:'fb-status',role:'status'},overlap.value.size?overlap.value.size+' 个对象重叠':feedback.value):null,
     editing.value&&nav.value?h(Navigator,{view,entries:items.value.map((i,index)=>({id:i.id,box:box(i),map:!i.component,label:labelFor(i,index)})),current:selected.value,close:()=>nav.value=false}):null,
     h('div',{class:'fb-scroll',ref:view.host,
       style:editing.value&&view.room.value?{'--fb-room':view.room.value+'px'}:undefined,
       ...editing.value?drop.events:{}},h('div',{class:'fb-grid',ref:view.grid,style:{...view.layout.value,height:Math.max(...items.value.map(i=>box(i).y+box(i).h))+12+'px'}},[...items.value.map(tile),editing.value&&ui.mode==='联动'&&ui.rule?.scope==='targets'?ui.wires?.(ui):null,selection.mask(),drop.marker(),...guides.value.map(g=>h('i',{
       class:'fb-guide',style:g.axis==='x'?{left:g.at/10+'%',height:'100%',top:0,width:'1px'}:{top:g.at+'px',width:'100%',left:0,height:'1px'}
     }))]))
   ]);
 }
});
