import {captureDocks,rememberDocks} from '../src/multi/dock-anchors.mjs';
import {styleRecipe,reuseStyle} from './style-template.mjs';
import {optimize} from './optimize.mjs';
import {looks} from './beautify.mjs';
import {h,ref,shallowRef,defineComponent,onMounted,onBeforeUnmount} from 'vue';
import {fitContent,frames,updateFrames,maxFrameHeight,gap,minimum,collisions} from '../src/multi/free-geometry.mjs';
import {plain} from '../src/multi/model.mjs';
import {keepLayout} from './layout-advice.mjs';
import {pack,role} from './layout-candidates.mjs';
import {applyBatch} from './batch-edit.mjs';

// Scale the completed editor surface, never reflow it to half the window.
const LayoutSheet=defineComponent({
 props:['viewport'],
 setup({viewport:v},{slots}){
   const root=ref(),scale=ref(1);
   let observer;
   onMounted(()=>{
     const host=root.value.parentElement;
     const fit=()=>scale.value=Math.min(1,host.clientWidth/v.width,host.clientHeight/v.height);
     observer=new ResizeObserver(fit);observer.observe(host);fit();
   });
   onBeforeUnmount(()=>observer?.disconnect());
   return ()=>h('div',{class:'ft-viewport',ref:root,style:{width:v.width*scale.value+'px',height:v.height*scale.value+'px'}},
     h('div',{class:'ft-mirror',inert:true,style:{width:v.width+'px',height:v.height+'px',transform:'scale('+scale.value+')'}},slots.default()));
 }
});

export const BatchPreview=defineComponent({
 props:['state','batch'],
 setup({state:s,batch}){
   const dialog=ref(),error=ref(''),ui=s.adapters.studio;
   const current=ref(batch),mode=ref('并排对比');
   const before=JSON.parse(batch.base);
   const revision=ref(0),impact=ref('');
   function explainPreview(){
     const sheet=dialog.value.querySelector('[data-after] .mx-work');
     if(!sheet||!batch.layoutOnly)return;
     const mirror=sheet.closest('.ft-mirror'),scale=mirror.getBoundingClientRect().width/mirror.offsetWidth;
     if(!scale)return;
     const scroll=sheet.querySelector('.fb-scroll');
     const bottom=scroll?scroll.getBoundingClientRect().bottom:sheet.getBoundingClientRect().top+batch.viewport.height*scale;
     const targets=[...sheet.querySelectorAll(scroll?'.fb-box[data-frame]':'.mx-widget[data-widget],.mx-mapblock[data-map]')].filter(n=>n.offsetWidth&&n.offsetHeight);
     if(!targets.length)return;
     const offscreen=targets.filter(el=>{
       const region=el.closest('.mx-region');
       const edge=region?Math.min(bottom,region.getBoundingClientRect().bottom):bottom;
       return Math.round((el.getBoundingClientRect().bottom-edge)/scale)>0;
     });
     const maps=offscreen.filter(n=>n.matches('.mx-mapblock')||n.querySelector('.mx-mapblock')).length;
     const tables=[...sheet.querySelectorAll('.mx-widget[data-widget]')].filter(n=>n.querySelector('table')&&n.scrollHeight>n.clientHeight).length;
     const label=batch.lines[0]===keepLayout?'保持原分区与顺序':({左右分栏:'地图与侧栏并排',地图优先:'优先展示地图',上下分区:'按行组织地图和组件'}[batch.lines[1]]);
     impact.value=[label,offscreen.length?offscreen.length+' 个对象需下滚查看'+(maps?'（含 '+maps+' 张地图）':''):'各对象外框均在首屏内',tables?tables+' 张表可在表内滚动':''].filter(Boolean).join(' · ');
   }
   // Changing the comparison view can remount a scaled copy at its
   // initial width. Never remeasure a proposal during this transition.
   let reviewed=false;
   function showMode(name){
     if(batch.viewport)reviewed=true;
     mode.value=name;
   }
   function fitResults(p,grid,base,heights,room){
     const scale=grid.getBoundingClientRect().width/grid.offsetWidth;
     for(const w of grid.querySelectorAll('.mx-widget[data-widget]')){
       const id=w.dataset.widget,b=base.get(id),node=p.nodes.find(n=>n.id===id);
       if(!node||role(node)!=='明细'||!b||b.locked||b.group||!w.offsetHeight)continue;
       const below=[...base.values()].filter(f=>f.y>b.y&&f.x<b.x+b.w&&b.x<f.x+f.w);
       const free=Math.min(room,...below.map(f=>f.y-gap))-b.y;
       if(free<minimum(node).h)continue;
       // Header margins, table padding and wrapped cells are part of the
       // actual first row budget. A sum of header heights misses these.
       const top=w.getBoundingClientRect().top;
       const rows=[...w.querySelectorAll('tbody tr')].filter(r=>r.offsetHeight);
       if(!rows.length)continue;
       const ends=rows.map(r=>b.h-w.offsetHeight+Math.ceil((r.getBoundingClientRect().bottom-top)/scale));
       const last=ends.filter(h=>h<=free).at(-1);
       if(!last)continue;
       const height=Math.max(minimum(node).h,Math.min(maxFrameHeight,last));
       if(height!==b.h)heights.set(id,height);
     }
   }
   function fitMaps(p,base,heights){
     if(batch.lines[0]===keepLayout)return;
     const grid=dialog.value.querySelector('[data-after] .fb-grid');
     if(!grid?.offsetWidth)return;
     const scale=grid.closest('.ft-mirror');
     const zoom=grid.getBoundingClientRect().width/grid.offsetWidth*scale.offsetWidth/scale.getBoundingClientRect().width;
     if(!Number.isFinite(zoom)||zoom<=0)return;
     const room=Math.floor(grid.closest('.fb-scroll').clientHeight/zoom)-gap;
     fitResults(p,grid,base,heights,room);
     for(const el of grid.querySelectorAll('.mx-mapblock[data-map]')){
       const id=el.dataset.map,b=base.get(id),canvas=el.querySelector('.mx-canvas');
       const prior=batch.mapAreas?.get(id);
       if(!prior||!b||b.locked||b.group||!canvas?.offsetHeight)continue;
       const overhead=b.h-canvas.offsetHeight+Math.max(0,el.scrollHeight-el.clientHeight);
       const needed=overhead+Math.ceil(prior.draw/zoom);
       const map=p.maps.find(m=>m.id===id);
       const space=room-b.y;
       if(!map||space<=0)continue;
       const minDraw=parseFloat(getComputedStyle(canvas).minHeight)||0;
       const height=Math.min(maxFrameHeight,Math.max(minimum(map).h,overhead+minDraw,Math.min(space,Math.max(b.h,needed))));
       if(height!==b.h)heights.set(id,height);
     }
   }
   function fitPreview(){
     if(reviewed||!batch.viewport||!current.value.next.freeBoard||revision.value>=2)return;
     const p=current.value.next,base=frames(p),heights=new Map();
     fitMaps(p,base,heights);
     for(const w of dialog.value.querySelectorAll('[data-after] .fb-box .mx-widget[data-widget]')){
       const id=w.dataset.widget,b=base.get(id),node=p.nodes.find(n=>n.id===id);
       if(!b||b.locked||b.group||!node||role(node)==='明细'||!w.clientHeight)continue;
       const overflow=w.scrollHeight-w.clientHeight;
       if(overflow>0&&b.h<maxFrameHeight)heights.set(id,b.h+overflow);
     }
     if(!heights.size)return;
     const fitted=before.freeBoard&&batch.lines[0]===keepLayout?fitContent(base,heights,true):pack(p,base,heights);
     if(collisions(fitted).size||[...base].some(([id,b])=>(b.locked||b.group)&&b.y!==fitted.get(id).y))return;
     const next=plain(p);
     updateFrames(next,fitted);
     current.value={...current.value,next,identical:false};
     revision.value++;
   }
   function change(part){
     try{
       const {layout,theme}=current.value;
       current.value=optimize(before,undefined,{layout,theme,...part});
       error.value='';
     }catch(e){error.value=e.message}
   }
   function selector(label,key,options){
     return h('select',{'aria-label':label,value:current.value[key],onChange:e=>change({[key]:e.target.value})},
       Object.entries(options).map(([value,name])=>h('option',{value},name)));
   }
   const reference=ref(-1);
   const file=ref(),styleIssue=ref(''),library=ref(false);
   function useStyle(style){
     current.value=reuseStyle(before,batch.intent,style);
     styleIssue.value='';error.value='';reference.value=-1;mode.value='并排对比';
   }
   function saveStyle(){
     try{
       const recipe=styleRecipe(current.value.next,batch.intent.map);
       const a=document.createElement('a');
       a.download='Chora-'+current.value.layout+'.json';
       a.href=URL.createObjectURL(new Blob([JSON.stringify(recipe)],{type:'application/json'}));
       a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
       styleIssue.value='';
     }catch(e){styleIssue.value=e.message}
   }
   async function loadStyle(event){
     const input=event.target,source=input.files?.[0];
     if(!source)return;
     input.value='';
     try{
       if(source.size>2048)throw Error('请选择导出的轻量样式文件。');
       const raw=JSON.parse(await source.text());
       useStyle(raw);
       styleIssue.value='';error.value='';mode.value='并排对比';
     }catch(e){styleIssue.value=e instanceof SyntaxError?'样式文件格式错误，请重新选择。':e.message}
   }
   function choices(){
     return h('div',{class:'ft-choice bf-tabs'},[
       ...batch.variants.map((v,i)=>{
         const w=v.next.maps.find(m=>m.id===batch.intent.map).freeBox.w/10+'%';
         return h('button',{type:'button','aria-pressed':current.value.layout===v.layout,onClick:()=>{
           if(reference.value===i)reference.value=-1;
           current.value=v;error.value='';mode.value='并排对比';
         }},[h('i',{'aria-hidden':true,style:{background:'linear-gradient(to right,'+looks[v.theme].color+' '+w+',var(--edge,#ddd) '+w+')'}}),
           (i===0?'推荐 · ':'')+v.layout+' '+w+' · '+looks[v.theme].name]);
       }),
       h('label',['对比基准 ',h('select',{value:reference.value,onChange:e=>{reference.value=Number(e.target.value);mode.value='并排对比'}},[
         h('option',{value:-1},'原图'),...batch.variants.map((v,i)=>h('option',{value:i,disabled:current.value.layout===v.layout},v.layout))
       ])])
     ]);
   }
   function compare(){
     const plan=current.value;
     const pair=mode.value==='并排对比';
     const other=batch.variants?.[reference.value];
     return [
       batch.variants?choices():null,
       h('div',{class:'ft-choice'},[
         h('strong',plan.origin),
         batch.layoutOnly||batch.intent||batch.styleOnly?null:selector('预览排版','layout',{'地图优先':'地图优先','左右分栏':'左右分栏','上下分区':'上下分区'}),
         batch.layoutOnly||batch.intent||batch.styleOnly?null:selector('预览风格','theme',Object.fromEntries(Object.entries(looks).map(([k,v])=>[k,v.name]))),
         ...['并排对比','修改前','修改后'].map(name=>h('button',{type:'button','aria-pressed':mode.value===name,onClick:()=>showMode(name)},name)),
         batch.layoutOnly?null:h('button',{type:'button',onClick:()=>{current.value=batch;reference.value=-1;error.value=''}},'恢复建议')
       ]),
       h('div',{class:['ft-compare',{'ft-pair':pair}]},[other?.next??before,plan.next].map((p,i)=>{
         const title=i?'修改后':'修改前';
         if(!pair&&mode.value!==title)return null;
         return h('section',{key:title},[h('strong',batch.variants?(i?'待应用 · '+plan.layout:'对比 · '+(other?.layout??'原图')):title),h('div',{class:'ft-sheet'},[
           batch.viewport?h(LayoutSheet,{key:title+(i?revision.value:0),'data-after':i?'':null,viewport:batch.viewport},{default:()=>ui.layoutPreview(p,s.rows,batch.viewport)}):
           h('div',{class:'ft-scale',key:i?plan.theme+plan.layout:other?.layout??'before'},ui.previewPlan(p,(i||other)?batch.binding?.data??s.rows:s.rows))
         ])]);
       }))
     ];
   }
   const close=applied=>{
     ui.batchPreview=null;
     ui.notice=applied?'已应用整组修改，可一次撤销':'已取消，保留原图';
     batch.result?.(applied);
   };
   const base=batch.arranged?frames(batch.next):null;
   const fitted=shallowRef(null);
   const previewFrames=()=>fitted.value;
   let observer,stopChanges;
   function measure(){
     if(!base)return;
     const heights=new Map();
     const grid=dialog.value.querySelector('.fb-sample .fb-grid');
     if(!grid)return;
     const widgets=grid.querySelectorAll('.fb-box .mx-widget[data-widget]');
     const handle=parseFloat(getComputedStyle(grid).getPropertyValue('--fb-handle-height'))||0;
     function collect(){
       for(const widget of widgets){
         const id=widget.dataset.widget;
         if(batch.fixedSize?.includes(id))continue;
         const box=widget.closest('.fb-box');
         const border=box.offsetHeight-box.clientHeight;
         const content=Math.max(widget.offsetHeight,widget.scrollHeight);
         heights.set(id,Math.max(heights.get(id)??0,content+handle+border));
       }
     }
     collect();
     // The preview can be wider than the editing area. Measure wrapping at
     // the canvas minimum too, then restore its width before the browser paints.
     const width=grid.style.width;
     try{grid.style.width='0px';collect()}finally{grid.style.width=width}
     fitted.value=fitContent(base,heights,batch.local);
   }
   onMounted(()=>{
     dialog.value.showModal();
     if(batch.viewport){
       const compare=dialog.value.querySelector('.ft-compare');
       let frame;
       const schedule=()=>{
         cancelAnimationFrame(frame);
         frame=requestAnimationFrame(()=>{fitPreview();explainPreview()});
       };
       observer=new ResizeObserver(schedule);
       const track=()=>{
         observer.disconnect();
         for(const node of compare.querySelectorAll('[data-after] :is(.fb-scroll,.mx-canvas,.mx-widget)'))observer.observe(node);
         schedule();
       };
       const changes=new MutationObserver(track);
       changes.observe(compare,{subtree:true,childList:true});
       track();
       stopChanges=()=>{changes.disconnect();cancelAnimationFrame(frame)};
     }
     if(!base)return;
     observer=new ResizeObserver(measure);
     for(const widget of dialog.value.querySelectorAll('.fb-sample .mx-widget'))observer.observe(widget);
     measure();
   });
   onBeforeUnmount(()=>{stopChanges?.();observer?.disconnect();dialog.value?.close()});
   function measuredPlan(){
     if(!base)return current.value;
     measure();
     if(!fitted.value)throw Error('排版预览尚未就绪，请稍后重试。');
     for(const id of batch.protectedIds??[]){
       const a=base.get(id),b=fitted.value.get(id);
       if(a&&(a.h!==b.h||a.y!==b.y))throw Error('内容排版会移动要求保留的对象，请调整布局。');
     }
     const next=plain(batch.next);
     updateFrames(next,fitted.value);
     return {...batch,next};
   }
   function confirm(){
     try{
       if(batch.viewport){
         const work=dialog.value.closest('.mx-work');
         const view=batch.viewport;
         if(work.closest('.mx').offsetWidth!==view.width||Math.floor(window.innerHeight-work.getBoundingClientRect().top)!==view.height)
           throw Error('编辑区尺寸已改变，请取消后重新生成预览。');
       }
       const plan=measuredPlan();
       const prior=plan.docked?captureDocks(dialog.value.closest('.mx-work')):null;
       applyBatch(s,plan);
       rememberDocks(s.p.nodes,prior);
       close(true);
     }catch(e){error.value=e.message}
   }
   return ()=>h('dialog',{ref:dialog,class:'fb-review','aria-label':'整组预览',onCancel:e=>{e.preventDefault();close(false)}},[
     h('header',[h('strong',batch.layoutOnly?'AI 优化布局':batch.comparison?'整图优化':batch.beauty?'智能美化预览':'整组预览'),batch.comparison?h('small','仅预览 · 确认后可一次撤销'):h('small',batch.lines.length+' 项修改 · 未保存')]),
     batch.fallback?h('p',{role:'alert'},batch.fallback):null,
     batch.request?h('small','原要求 · '+batch.request):null,
     h('div',{class:'fb-lines'},current.value.lines.map(line=>h('span',line))),
     batch.layoutOnly&&impact.value?h('small',{class:'ft-impact',role:'status'},impact.value):null,
     batch.arranged?h('small','按内容调整高度，空间不足时自动避让。'):null,
     batch.comparison?compare():h('div',{class:'fb-sample','data-fit':base?'':null},ui.previewPlan(batch.next,s.rows,base?previewFrames:undefined)),
     error.value?h('p',{role:'alert'},error.value):null,
     h('footer',[batch.intent&&!batch.binding?h('div',{class:'ft-choice',style:{marginRight:'auto'}},[
       ui.designPicker?h('button',{type:'button',onClick:()=>library.value=true},'设计模板库'):null,
       library.value?ui.designPicker(()=>styleRecipe(current.value.next,batch.intent.map),useStyle,()=>library.value=false):null,
       h('input',{ref:file,type:'file',accept:'.json',hidden:true,style:{display:'none'},onChange:loadStyle}),
       h('button',{type:'button',onClick:saveStyle},'保存样式模板'),
       h('button',{type:'button',onClick:()=>file.value.click()},'导入样式模板'),
       h('small',{role:'status'},styleIssue.value||'仅配色与布局比例，不含业务数据')
     ]):null,h('button',{type:'button',onClick:()=>close(false)},'取消预览'),
       h('button',{type:'button',class:'mx-primary',disabled:!!error.value||current.value.identical,onClick:confirm},current.value.identical?'与当前相同':batch.variants?'应用此方案':batch.comparison?'应用优化':'整组应用')])
   ]);
 }
});
