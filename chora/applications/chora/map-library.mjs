import {SceneStudio} from './scene-studio.mjs';
import {searchMaps} from './map-search.mjs';
import {DemoBackups} from './demo-dialog.mjs';
import {ConversationScreenshot,screenshotTimeout} from './conversation-screenshot.mjs';
import {CardMenu} from './card-menu.mjs';
import {Maker} from './maker.mjs';
import {ResourcePanel} from './resources.mjs';
import {ShareDialog} from './share-view.mjs';
import {previews} from './thumbnails.mjs';
import {defineComponent,h,ref,shallowRef,computed,nextTick,onMounted,onBeforeUnmount} from 'vue';
import {mapRows,mapAddress} from './maps.mjs';

const button=(label,click,disabled=false)=>h('button',{type:'button',onClick:click,disabled},label);
const link=(label,href,edit=false)=>h('a',{href:'#'+href,'data-chora-edit':edit?'true':undefined},label);
const cardWidth=264,cardGap=12,maxColumns=4,cardRows=3,listPageSize=12;
const warnings={
 '启用发布':'使用原地图编号接入工作区草稿，保留原有配置。确认后仍为私有，需另行发布。',
 '另存为模板':'保存布局、样式及本体绑定，使用时按权限重新取数。',
 '删除草稿':'删除后无法恢复。此操作仅删除选中的私有草稿。',
 '取消发布':'原正式链接将停止访问，发布版及其授权会被移除。保留草稿和旧版预览。',
 '重命名':'只修改草稿名称，正式地图保持原名，直到重新发布。',
 '复制':'复制为独立私有草稿，不复制发布记录和访问授权。',
 '发布':'发布后可以在新标签页打开地图。',
 '重新发布':'用这份草稿替换正式版，保留正式地址和访问范围。'
};
export const MapLibrary=defineComponent({
 props:['backupFiles','personal','checkDrafts','openPoint','previewPlan','registry','app','agent','api','directoryState','thumbnail','directoryImages','directoryStyle','last','rows','home','focusKey','manage','refresh'],
 setup(props){
   const drawer=ref(null),replay=ref(false);
   const saved=props.directoryState,root=ref(null),grid=ref(null),columns=ref(saved.columns??1);
   const capture=shallowRef(null);
   async function screenshot(snapshot,stop,row){
     const signal=AbortSignal.any([stop,AbortSignal.timeout(screenshotTimeout)]);
     signal.throwIfAborted();
     const abort=()=>capture.value?.reject(signal.reason);
     try{
       return await new Promise((resolve,reject)=>{
         capture.value={snapshot,directory:true,board:row.board,home:root.value?.closest(".chora-home"),editorStyle:props.directoryStyle,registry:props.registry,signal,resolve,reject};
         signal.addEventListener('abort',abort,{once:true});
       });
     }finally{
       signal.removeEventListener('abort',abort);
       capture.value=null;
       await nextTick();
     }
   }
   const Thumbnail=previews(props.thumbnail,saved.thumbnails??=new Map(),props.directoryImages,screenshot,maxColumns*cardRows);
   const pointView=shallowRef(null);
   const personal=(props.personal?.rows??[]).map(r=>({personal:r,revision:r.updatedAt,ref:'point-'+(r.tileKey??r.type),kind:'草稿',mine:true,title:r.title,updatedAt:r.updatedAt}));
   const rows=[...personal,...mapRows(props.rows)];
   const date=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
   function updated(value){
     const time=Date.parse(value);
     return Number.isFinite(time)?'更新于 '+date.format(time):'更新时间未知';
   }
   let container,layoutObserver,resizeAnchor;
   function remember(){
     saved.scroll=container.scrollTop;
   }
   const revisionInterval=15000;
   let timer,checking=false,disposed=false;
   function idleDirectory(){
     return !disposed&&!document.hidden&&root.value?.getClientRects().length&&!busy.value&&
       !action.value&&!drawer.value&&!share.value&&!pointView.value&&!capture.value&&
       !root.value.querySelector('dialog[open],[aria-expanded="true"],input:focus');
   }
   const syncIssue=ref('');
   async function resumeDirectory(){
     if(checking||!idleDirectory()||!props.checkDrafts)return;
     checking=true;
     try{
       const changed=await props.checkDrafts();
       if(disposed)return;
       syncIssue.value='';
       if(changed&&idleDirectory())await props.refresh();
     }catch{
       if(!disposed)syncIssue.value='暂时无法同步草稿，将自动重试，也可刷新目录。';
     }finally{checking=false}
   }
   let navigation;
   onMounted(()=>{
     const home=root.value.closest('.chora-home');
     if(home){
       function enter(){
         if(!home.hasAttribute('data-scene-open'))return;
         home.removeAttribute('data-scene-open');
         replay.value=true;
       }
       navigation=new MutationObserver(enter);
       navigation.observe(home,{attributes:true,attributeFilter:['data-scene-open']});
       enter();
     }
     timer=setInterval(resumeDirectory,revisionInterval);
     document.addEventListener('visibilitychange',resumeDirectory);
     layoutObserver=new ResizeObserver(([entry])=>{
       const width=entry.contentRect.width;
       if(!width)return;
       const count=Math.min(maxColumns,Math.max(1,Math.floor((width+cardGap)/(cardWidth+cardGap))));
       if(count===columns.value)return;
       resizeAnchor??=page.value*pageSize.value;
       columns.value=count;
       page.value=Math.floor(resizeAnchor/pageSize.value);
     });
     layoutObserver.observe(grid.value);
     container=root.value.closest('.chora-directory');
     if(!container)return;
     container.scrollTop=props.last?0:saved.scroll??0;
     container.addEventListener('scroll',remember);
   });
   onBeforeUnmount(()=>{
     navigation?.disconnect();disposed=true;clearInterval(timer);
     document.removeEventListener('visibilitychange',resumeDirectory);
     layoutObserver?.disconnect();
     saved.scope=scope.value;saved.term=term.value;saved.page=page.value;saved.columns=columns.value;
     container?.removeEventListener('scroll',remember);
   });
   const next=['发布','重新发布'].includes(props.last?.action)?'已发布':'草稿';
   const focus=props.last?rows.find(r=>r.key===props.last.key&&r.kind===next):rows.find(r=>r.key===props.focusKey&&r.legacy);
   const share=ref(null);
   const ordered=[...rows].sort((a,b)=>Number(b===focus)-Number(a===focus));
   const tabs=['草稿','已发布',...rows.some(r=>!r.mine)?['共享给我']:[]];
   const scope=ref(focus?.kind??(tabs.includes(saved.scope)?saved.scope:!rows.some(r=>r.mine)&&tabs.length===3?'共享给我':'草稿')),term=ref(props.last?'':saved.term??''),dialog=ref(null),action=ref(''),title=ref('');
   const page=ref(props.last?0:saved.page??0);
   const compact=ref(saved.compact===true);
   const pageSize=computed(()=>compact.value?listPageSize:columns.value*cardRows);
   function layout(next){
     if(next===compact.value)return;
     const first=page.value*pageSize.value;
     saved.compact=compact.value=next;
     move(Math.floor(first/pageSize.value));
   }
   function move(index){
     resizeAnchor=undefined;
     page.value=index;
     container?.scrollTo({top:0});
   }
   const busy=ref(false),error=ref(''),message=ref(props.last?props.last.action+'成功':''),address=ref('');
   let current;
   const matched=computed(()=>searchMaps(ordered,term.value));
   const list=k=>matched.value.filter(r=>r.kind===k);
   async function ask(row,label){
     if(busy.value)return;
     current=row;action.value=label;title.value=row.title;error.value='';
     await nextTick();dialog.value?.focus();
   }
   async function confirm(){
     if(busy.value)return;
     busy.value=true;error.value='';
     try{
       await props.manage(current,action.value,title.value.trim());
       action.value='';
       props.refresh();
     }catch(e){error.value=e.message+' 请刷新目录核对。'}
     finally{busy.value=false}
   }
   async function copy(row){
     message.value='';address.value='';
     try{
       address.value=mapAddress(row.ref);
       await navigator.clipboard.writeText(address.value);
       address.value='';message.value='已复制独立页面链接';
     }catch(e){message.value=address.value?'请手动复制链接':e.message}
   }
   function card(r,show){
     const draft=r.kind==='草稿';
     const edit=r.editable&&draft;
     const operation=label=>button(label,()=>ask(r,label));
     if(r.personal){
       const open=()=>pointView.value=props.openPoint(r.personal,()=>{pointView.value=null;if(r.personal.sessionCopy)props.refresh()});
       return h('article',{key:r.ref,hidden:!show,style:show?null:{display:'none'}},[
         h('div',{class:'chora-card-heading'},[h('button',{class:'chora-card-link',title:r.title,style:{textAlign:'start',color:'inherit'},onClick:open},[h('strong',r.title)]),
           h(CardMenu,{title:r.title,items:[...r.personal.sessionCopy&&!r.personal.task?[{label:'启用发布',click:()=>ask(r,'启用发布')}]:[],{label:'删除草稿',danger:true,click:()=>ask(r,'删除草稿')}],show})]),
         compact.value?null:h(Thumbnail,{row:r,show,open}),
         h('div',{class:'chora-point-meta'},[
           h('small',updated(r.updatedAt)+(r.personal.tileKey?' · 私有业务地图':' · 私有点位图')),
           compact.value?null:h('details',[h('summary','字段信息'),h('dl',[
             h('dt','数据对象'),h('dd',r.personal.type),
             h('dt','标识字段'),h('dd',r.personal.key),
             h('dt','坐标字段'),h('dd',r.personal.spec?.layers?'按图层绑定':r.personal.spec?.geometry??((r.personal.spec??r.personal).x+' / '+(r.personal.spec??r.personal).y))
           ])])
         ]),
         h('footer',[button(r.personal.sessionCopy?'继续编辑':'打开草稿',open)])]);
     }
     const items=[];
     const add=(label,danger=false)=>items.push({label,danger,click:()=>ask(r,label)});
     if(draft)items.push({label:'预览',href:props.home+'?sourceRef=preview-'+r.key});
     if(r.legacy)items.push({label:'旧版预览 ↗',href:r.legacy,external:true});
     if(edit){
       add('重命名');add('复制');add('另存为模板');
       if(!r.hasLive&&!r.legacy)add('删除草稿',true);
     }
     if(!draft){
       if(r.draftHref)items.push({label:'继续编辑',href:r.draftHref,edit:true});
       items.push({label:'新标签页打开 ↗',href:mapAddress(r.ref),external:true,absolute:true});
       if(r.mine&&r.editable)items.push({label:'管理共享',click:()=>share.value=r});
     }
     if(!draft&&r.editable&&r.hasDraft)add('取消发布',true);
     return h('article',{key:r.ref,hidden:!show,style:show?null:{display:'none'},'aria-current':r===focus?'true':null},[
       h('div',{class:'chora-card-heading'},[
         h('a',{href:'#'+r.href,class:'chora-card-link',title:r.title,'aria-label':'打开 '+r.title},[h('strong',r.title)]),
         !r.archived&&items.length?h(CardMenu,{title:r.title,items,show}):null
       ]),
       compact.value?null:h(Thumbnail,{row:r,show}),
       h('small',updated(r.updatedAt)+' · '+(r.archived?'旧版预览':r.kind)+' · v'+r.revision+(draft&&r.hasLive?' · 发布版 v'+r.liveRevision:r.mine&&!draft&&r.hasDraft?' · 有草稿':'')),

       edit&&(r.hasLive||r.legacy)?h('small',r.hasLive?'删除草稿前，请先在「已发布」中取消发布。':'已关联旧版预览，不能直接删除草稿。'):null,
       h('footer',[
         link(edit?'继续编辑 →':draft?'查看草稿 →':'打开地图 →',r.href,edit),
         edit?operation(r.hasLive?'重新发布':'发布'):null,
         !draft?button('复制链接',()=>copy(r)):null,
       ])
     ]);
   }
   return ()=>{
     const items=list(scope.value),size=pageSize.value;
     const pages=Math.max(1,Math.ceil(items.length/size));
     const index=Math.min(page.value,pages-1);
     const shown=items.slice(index*size,(index+1)*size);
     return h('section',{ref:root,class:'ce-library chora-maps'},[
       replay.value?h(SceneStudio,{api:props.api,files:props.backupFiles,agent:props.agent,close:()=>replay.value=false}):null,pointView.value?h(pointView.value):null,syncIssue.value?h('p',{role:'status'},syncIssue.value):null,props.personal?.issue?h('p',{role:'alert'},props.personal.issue):null,
       capture.value?h(ConversationScreenshot,{job:capture.value}):null,
       h('header',[h('div',[h('h1','我的地图'),h('p','查看可用地图，或继续编辑自己的草稿。')]),h('div',{class:'mk-tabs'},[button('场景推演',()=>replay.value=true),props.backupFiles?h(DemoBackups,{files:props.backupFiles,api:props.api}):null,button('刷新目录',props.refresh,busy.value),button(props.registry?.unavailable?'资源不可用，刷新重试':'地图资源',()=>drawer.value='resources',busy.value||props.registry?.unavailable),
          h('button',{class:'mk-primary',onClick:()=>drawer.value='new'},'＋ 新建地图')])]),
       drawer.value?h(drawer.value==='new'?Maker:ResourcePanel,{api:props.api,registry:props.registry,...drawer.value==='new'?{previewPlan:props.previewPlan}:{app:props.app},close:()=>drawer.value=null}):null,
       h('nav',{'aria-label':'地图状态'},[
         ...tabs.map(k=>h('button',{'aria-pressed':scope.value===k,onClick:()=>{scope.value=k;move(0);address.value='';message.value=''}},k+' '+list(k).length)),
         h('input',{type:'search','aria-label':'搜索地图',placeholder:'空格分隔多个关键词',value:term.value,onInput:e=>{move(0);term.value=e.target.value}}),
         h('div',{class:'chora-layout',role:'group','aria-label':'显示方式'},['卡片','列表'].map((name,i)=>
           h('button',{type:'button','aria-pressed':compact.value===Boolean(i),onClick:()=>layout(Boolean(i))},name)))
       ]),
       message.value?h('p',{role:'status'},message.value):null,
       address.value?h('input',{readonly:true,value:address.value,'aria-label':'地图链接',onFocus:e=>e.target.select()}):null,
       h('div',{ref:grid,class:['ce-grid',{'chora-list':compact.value}],
         style:{'--chora-card-columns':columns.value,'--chora-card-gap':cardGap+'px'}},ordered.map(r=>card(r,shown.includes(r)))),
       pages>1?h('footer',{class:'chora-pages'},[
         button('上一页',()=>move(index-1),!index),
         h('span',{'aria-live':'polite'},(index+1)+' / '+pages),
         button('下一页',()=>move(index+1),index===pages-1)
       ]):null,
       items.length?null:h('p',{role:'status'},term.value?['没有符合当前搜索条件的地图。',button('清空搜索',()=>{term.value='';move(0)})]:scope.value==='草稿'?'还没有草稿。点击上方「新建地图」开始绘制。':scope.value==='共享给我'?'暂无可查看的共享地图。':'还没有已发布的地图。可以先打开草稿，确认内容后发布。'),
       share.value?h(ShareDialog,{api:props.api,agent:props.agent,mapKey:share.value.key,title:share.value.title,onClose:()=>share.value=null}):null,
       action.value&&h('section',{ref:dialog,tabindex:-1,class:'ce-inline-review','aria-label':action.value},[
         h('h3',action.value),h('strong',current?.title),h('p',current?.personal?.task?'将一并删除本草稿的私有瓦片和关联定时任务。删除后无法恢复。':warnings[action.value]),['发布','重新发布'].includes(action.value)?h('p','草稿 v'+current.revision+(current.hasLive?' → 更新正式版 v'+current.liveRevision+'。已有访问者将看到这次更新。':' · 默认仅自己可见，发布后可管理共享。')):null,
         ['重命名','另存为模板'].includes(action.value)?h('input',{'aria-label':'地图名称',value:title.value,onInput:e=>{title.value=e.target.value;error.value=''}}):null,
         error.value?h('p',{role:'alert'},error.value):null,
         h('footer',[button('取消',()=>action.value='',busy.value),button(busy.value?'正在核对…':'确认'+action.value,confirm,busy.value||!!error.value)])
       ])
     ]);
   };
 }
});
