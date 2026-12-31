import {captureCameras} from './draft-camera.mjs';
import {liveStamp,checkNext} from '../src/multi/observations.mjs';
import {liveStatus} from '../src/multi/live-status.mjs';
import {chartCommand,currentChart,restoreChart,chartFacts} from '../src/multi/chart-turn.mjs';
import {coverageFacts} from '../src/multi/turn-analysis.mjs';
import {commandFrame,commandPreview} from './command-preview.mjs';
import {coverageInput,compareReach,reachSource,reachCommand,unclearReachEdit} from '../src/multi/reach.mjs';
import {keepLayout,rebuildLayout,measureLayout,layoutQuestion,layoutPlan} from './layout-advice.mjs';
import {interpret,businessQuestion,businessPlan} from './business-focus.mjs';
import {optimize,optimizeQuestion} from './optimize.mjs';
import {Versions,keepVersion} from './draft-history.mjs';
import {editJournal} from './edit-journal.mjs';
import {selectionPlan,selectionReply} from './batch-edit.mjs';
import {assistantEdit,selection,selectedEdit,applySelected} from './selected-edit.mjs';
import {useLinkedView} from './linked-view.mjs';
import {PublishProgress} from './publish-progress.mjs';
import {selectionSync} from './selection-sync.mjs';
import {sourceLabel} from '../src/business-labels.mjs';
import {waitForCharts} from './run-charts.mjs';
import {h,ref,computed,watch,onMounted,onBeforeUnmount,defineComponent,shallowRef,nextTick} from 'vue';
import {button} from '../src/multi/editor.mjs';
import {MoreActions} from '../src/multi/change-bar.mjs';
import {batchPlan,mapStyleCommand,chatPreviewPlan,splitCommands} from './batch-edit.mjs';
import {materialize} from '../src/multi/free-geometry.mjs';
import {historyFor} from '../src/multi/project.mjs';
import {plain,kinds,widgetKinds} from '../src/multi/model.mjs';
import {coverageProfile,statisticsGuide} from './coverage.mjs';
import {linkedEntry} from './linked-dashboard.mjs';
import {authorize} from './intent.mjs';
import {candidate} from './proposal.mjs';
import {layerLabel} from './inspector.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {NativePicker} from './native-picker.mjs';
import {portablePlan} from './protocol.mjs';

function summary(plan,active,version,dirty,revision,receipt,linked,selected,editing,ids){
 // The workspace builds the assistant's list from these three fields.
 const layers=ids?[]:plan.layers.map(({id,name,type,map,visible,color})=>({id,name,type,map,visible:visible!==false,color}));
 const charts=plan.nodes.filter(n=>!ids||ids.includes(n.id)).map(({id,name,component})=>({id,name,component}));
 const controls=plan.controls?.filter(c=>c.component==='ChoraMapControls').map(({map,tools})=>({map,tools}));
 const profile=coverageProfile(plan);
 return JSON.stringify({...profile?{coverage:profile,statistics:statisticsGuide(profile),linked}:{},version,title:plan.title,active,selected,editing,...editing?{mapNames:plan.maps.filter(m=>!ids||ids.includes(m.id)).map(m=>m.name||'地图')}:{},dirty,revision,layers,charts,controls,receipt});
}
function apply(state,next){
 state.reset();
 for(const k of ['layers','nodes','controls','panels','filterBindings','links'])if(next[k])state.p[k]=next[k];
 if(!next.layers.some(l=>l.id===state.active.value))state.active.value=next.layers.at(-1)?.id;
}
function describeChange(s,next,colorOnly){
 const old=[...s.p.layers,...s.p.nodes],after=[...next.layers,...next.nodes];
 return [...new Set([...old,...after].map(t=>t.id))].flatMap(id=>{
   const a=old.find(t=>t.id===id),b=after.find(t=>t.id===id);
   if(sameConfig(a,b))return [];
   const label=x=>!x?'无':[x.name||x.id,kinds[x.type]||widgetKinds[x.component],x.visible===false?'隐藏':'显示',x.palette||x.category||x.color].filter(Boolean).join(' · ');
   const sample=x=>x?.color&&!x.category&&!x.palette?h('i',{class:'ce-sample',style:{background:x.color}}):null;
   if(colorOnly)return [h('div',{key:id,class:'ce-color-change'},[
     h('strong',layerLabel(s.p,a)),h('span',[sample(a),a.palette||a.category||a.color||'默认色']),
     '→',h('span',[sample(b),b.color])
   ])];
   return [h('p',{key:id},[sample(a),label(a),' → ',sample(b),label(b)])];
 });
}
const Review=defineComponent({props:['workspace','review','state','session','busy','progress','canStop'],emits:['accept','cancel','stop'],setup(props,{emit}){
 const dialog=ref(null);
 const destination=ref('geo'),source=shallowRef(null);
 const seconds=ref(props.state.p.refreshSeconds??30);
 onMounted(()=>props.workspace?dialog.value.focus():dialog.value.showModal());
 onBeforeUnmount(()=>dialog.value?.close?.());
 return ()=>{
   const {state:s,session,review:r}=props,proposal=r.type==='proposal',save=r.type==='save';
   const app=r.type==='app';
   const native=r.type==='publish'&&destination.value==='native';
   const action={create:'创建仪表盘',update:'更新仪表盘',verify:'核对仪表盘',complete:'补齐图表'}[source.value?.mode];
   const title=native?'发布到仪表盘':proposal?'核对改图建议':app?'保存应用':save?'保存私有草稿':session.live?(props.workspace?'重新发布':'发布更新'):'发布';
   return h(props.workspace?'section':'dialog',{ref:dialog,tabindex:-1,class:props.workspace?'ce-inline-review':'ce-confirm','aria-label':title,onCancel:e=>{e.preventDefault();if(!props.busy)emit('cancel')}},[
     h('h3',title),h('strong',s.p.title),
     ...proposal?[h('p',r.text),...describeChange(s,r.next,r.colorOnly),h('p',r.colorOnly?'保留标题、指标和当前筛选。应用后可撤销。':'只应用到当前页面，临时筛选将重置。')]:[
       native?null:h('details',[h('summary','数据来源'),h('ul',(s.p.analysisRecipe?.base??s.p).sources.map(src=>h('li',sourceLabel(src))))]),
       s.p.analysisRecipe?h('p','保留底图来源、计算参数与显示样式。重开时按访问者权限重新计算，结果可能随数据变化。'):native?null:h('p','保留地图设置和数据来源。打开时按访问权限重新读取数据，不保存原始记录和临时选区。'),
       save||app||props.workspace?null:h('label',['发布位置 ',h('select',{'aria-label':'发布位置',value:destination.value,disabled:props.busy,
         onChange:e=>{destination.value=e.target.value;source.value=null}},[
           h('option',{value:'geo'},'地理可视化'),
           s.p.analysisRecipe?null:h('option',{value:'native'},'仪表盘（平台左侧）')
         ])]),
       props.workspace&&!native&&!save&&s.p.sources.length?h('label',['默认数据刷新 ',h('select',{
         'aria-label':'默认数据刷新',value:seconds.value,disabled:props.busy,
         onChange:e=>{seconds.value=Number(e.target.value)}
       },[0,10,30,60,300].map(t=>h('option',{value:t},t?'每 '+t+' 秒':'手动刷新'))),
         h('small',' 查看者可单独调整。刷新只读取已同步的数据。')]):null,
       native?h(NativePicker,{session,state:s,busy:props.busy,progress:props.progress,onSelect:v=>source.value=v}):null,
       native?null:h('p',app?(session.board?'更新同一应用和私有草稿。':'同时保存私有草稿。')+'保存后进入「数字孪生应用」列表，不会公开分享或更改已发布地图。':
         save?'已发布地图保持不变。':props.workspace?(session.live?'先保存草稿，再更新正式地图。原链接和成员授权不变，访问者将看到更新。':'先保存草稿再发布。默认仅自己可见，发布后可管理共享。'):'将发布已保存的草稿 v'+session.draft.revision+'。不自动授权或扩大访问范围。')
     ],
     props.busy&&!native&&!proposal?h(PublishProgress,{label:props.progress||'正在检查地图…'}):null,
     h('footer',[props.canStop?button('停止发布',()=>emit('stop')):button('取消',()=>emit('cancel'),{disabled:props.busy,autofocus:true}),
       button(props.busy?'正在核对…':native&&action?action:proposal?'应用建议':save||app?'确认保存':'确认发布',()=>emit('accept',destination.value,source.value,seconds.value),
         {class:'mx-primary',disabled:props.busy||destination.value==='native'&&!source.value})])
   ]);
 };
}});

function timestamp(value){
 const date=new Date(value);
 return Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{dateStyle:'short',timeStyle:'short'}):'时间未知';
}

export const AuthorTools=defineComponent({
 props:['roundComposer','files','editIntent','share','mapAddress','appIcon','workspace','state','session','proposal','report','validate','refresh','onDirty','tools','currentSource','showApps',
   'update','snapshot','data','showOriginal','saveThumbnail','publishComparisonApp'],
 setup(props,{expose}){
   const {state:s,session}=props;
   const pending=ref(false),review=shallowRef(null),published=ref(null),sharing=ref(false);
   const appHref=ref(''),appBusy=ref(false);
   const display=ref(null),displayDialog=ref(null);
   let resolveDisplay;
   function finishDisplay(choice){
     displayDialog.value?.close();
     display.value=null;
     resolveDisplay?.(choice);
     resolveDisplay=null;
   }
   onBeforeUnmount(()=>finishDisplay(null));
   function chooseDisplay(initial,existing){
     return new Promise(resolve=>{
       resolveDisplay=resolve;
       display.value={...initial,existing};
       nextTick(()=>displayDialog.value?.showModal());
     });
   }
   function displayForm(){
     const v=display.value;
     if(!v)return null;
     const row=(key,label)=>h('label',{style:{display:'flex',gap:'10px',alignItems:'center',margin:'12px 0',cursor:'pointer'}},[
       h('input',{type:'checkbox',checked:v[key],onChange:e=>v[key]=e.target.checked}),label]);
     return h('dialog',{ref:displayDialog,class:'ce-confirm','aria-label':'独立应用显示设置',
       onCancel:e=>{e.preventDefault();finishDisplay(null)}},[
       h('h3','独立应用显示设置'),h('strong',s.p.title),
       row('share','显示顶部「分享」'),row('assistant','显示底部「智能助手」'),
       h('p','仅调整独立应用的页面显示，不改变访问权限或已有分享链接。'),
       h('footer',[button('取消',()=>finishDisplay(null)),
         button(v.existing?'保存设置':'确认发布',()=>finishDisplay({share:v.share,assistant:v.assistant}),{class:'mx-primary'})])
     ]);
   }
   async function publishIndependent(){
     if(!props.publishComparisonApp||appBusy.value||!draft.value||dirty.value)return;
     const key=session.ids.draft.replace(/^chora-edit-/,'');
     appBusy.value=true;
     try{
       const address=await props.publishComparisonApp('live-'+key,chooseDisplay);
       if(address){appHref.value=address;s.message.value='独立应用已就绪，可从更多操作打开。'}
     }
     catch(e){s.message.value=e.message}
     finally{appBusy.value=false}
   }
   const progress=ref(''),canStop=ref(false);
   let task;
   function stop(){
     task?.abort();canStop.value=false;progress.value='正在停止发布…';
   }
   let history;
   const beginEdit=()=>{history??=historyFor(s)};
   if(s.edit.value&&props.workspace&&session.editable)beginEdit();
   const refreshing=shallowRef(null);
   const freshness=ref(props.snapshot?'数据快照 · '+timestamp(props.snapshot.createdAt):'本体数据');
   const receipt=shallowRef(null),handled=new Set();
   const version=ref(crypto.randomUUID()),issue=ref(''),draft=shallowRef(session.draft);
   const boardLink=shallowRef(null),nativeLink=shallowRef(null);
   let disposed=false;
   const opening=ref('');
   const openingDraft=session.draft;
   if(openingDraft?.link&&session.editable){
     const current=()=>!disposed&&draft.value===openingDraft&&!nativeLink.value&&props.currentSource()===session.sourceRef;
     linkedEntry(session.api,openingDraft,{current,progress:text=>{opening.value=text}}).then(target=>{
       if(current())nativeLink.value=target;
     }).catch(()=>{
       if(current()&&!pending.value&&!issue.value)issue.value='未能核实关联看板，请从左侧仪表盘查看。草稿仍可编辑。';
     }).finally(()=>{opening.value=''});
   }
   if(!props.workspace&&session.board&&session.editable){
     session.publishedEntry('dashboard').then(target=>{
       if(!boardLink.value)boardLink.value=target;
     }).catch(()=>{if(!boardLink.value)issue.value='无法核对数字孪生应用入口，请重新读取。'});
   }
   if(session.live&&session.editable){
     session.publishedEntry().then(target=>{
       if(!published.value)published.value=target;
     }).catch(()=>{if(!published.value)issue.value='无法核对正式应用入口，请重新读取。'});
   }
   const designCopy=ref(''),savingDesign=ref(false);
   const bindingChanged=computed(()=>['sources','relations'].some(key=>!sameConfig(s.p[key],session.original[key])));
   async function saveDesignCopy(){
     if(savingDesign.value)return;
     savingDesign.value=true;issue.value='';
     try{designCopy.value=await s.adapters.studio.saveDesign(portablePlan(s.p))}
     catch(e){issue.value=e.message}
     finally{savingDesign.value=false}
   }
   const dirty=computed(()=>!sameConfig(s.p,draft.value?.plan??session.original));
   const journal=props.workspace&&session.editable?editJournal(s,session,props.files,dirty,draft):null;
   const linkedView=useLinkedView(session,s,draft,dirty);
   const syncView=selectionSync(session,s,draft,nativeLink,dirty,pending,props);
   const busy=computed(()=>!!opening.value||pending.value||!!refreshing.value||Object.values(s.loading).some(Boolean));
   if(s.adapters.studio&&session.editable)s.adapters.studio.travel=op=>{
     s.adapters.studio.dockNote='';
     if(!history||!s.edit.value||busy.value)return;
     if(op==='undo'&&history.canBack.value){journal?.mark('撤销');history.back()}
     if(op==='redo'&&history.canForward.value){journal?.mark('重做');history.forward()}
   };
   const canvas=s.adapters.studio;
   function coverageCommand(text){
     if(!session.editable||!props.workspace||s.edit.value)return;
     if(!reachSource(s.p))return chartCommand(s,text);
     try{
       const data=coverageInput(s);
       if(!data)return;
       const query=reachCommand(data,s.p.reach??data.initial,text);
       if(query)return {type:'coverage',query};
       if(unclearReachEdit(data,text))return {type:'clarifyCoverage'};
     }catch(error){issue.value=error.message;return}
   }
   const rounds=commandPreview(s,props.roundComposer,()=>!disposed&&props.currentSource()===session.sourceRef,async (plan,selection)=>{
     if(!session.editable||!props.workspace||s.edit.value||busy.value||review.value||canvas?.batchPreview||canvas?.whole)
       throw Error('请先结束编辑再继续追问');
     beginEdit();
     s.reset();
     for(const key of Object.keys(s.p))if(!Object.hasOwn(plan,key))delete s.p[key];
     Object.assign(s.p,plain(plan));
     restoreChart(s,selection);
     if(!s.p.layers.some(l=>l.id===s.active.value))s.active.value=s.p.layers[0]?.id;
     await nextTick();
   });
   expose({coverageFacts:()=>coverageFacts(s,true)??chartFacts(s),showCommandRound:rounds.show,coverageCommand,previewChatEdit(ref,expected,text,result,picks){
     if(!props.workspace||!session.editable||!canvas)throw Error('当前地图仅可查看，无法修改。');
     if(!expected||version.value!==expected||ref!==session.sourceRef||props.currentSource()!==ref)
       throw Error('地图已变化，请核对后重试。');
     if(busy.value||review.value||canvas.batchPreview||canvas.whole)throw Error('请先完成当前地图操作。');
     if(typeof text==='object'&&text){
       if(text.title&&text.title!==s.p.title)throw Error('指定标题与当前地图不同，请核对后重试。');
       if(text.type==='save'||text.type==='publish'){
         if(bindingChanged.value)throw Error('请先另存跨本体方案。');
         if(text.fresh&&draft.value)throw Error('当前地图已有草稿，请使用另存。');
         if(text.privateOnly&&session.live)throw Error('当前地图已发布，请先核对共享范围。');
         if(text.type==='save'&&draft.value&&!dirty.value)throw Error('当前草稿已保存。');
         ask(text.type);
         if(!review.value)throw Error(issue.value);
         return {review:true};
       }
       if(text.type==='unclearChart')throw Error('请指定一个图表分类或整点，或说“取消筛选”。当前地图未变。');
       if(text.type==='chartTurn'){
         const before=portablePlan(s.p),prior=currentChart(s);
         restoreChart(s,text.selection);
         result(true,commandFrame(s,before,prior));
         return {review:true};
       }
       if(text.type==='clarifyCoverage')throw Error('已保留当前地图。请明确要保留的类别、范围或站点，避免同时要求修改和保持不变。');
       if(text.type==='coverage'){
         const data=coverageInput(s);
         if(!data)throw Error('当前地图没有可读取的覆盖数据。');
         compareReach(data,text.query);
         const before=portablePlan(s.p);
         beginEdit();
         s.p.reach=plain(text.query);
         result(true,commandFrame(s,before));
         return {review:true};
       }
       text=mapStyleCommand(s.p,text);
     }
     const before=portablePlan(s.p);
     const plan=chatPreviewPlan(s,text,picks);
     if(plan.choices)return plan;
     beginEdit();
     const entered=!s.edit.value;
     if(entered)props.tools.toggleManual();
     canvas.batchPreview={...plan,result(applied){
       if(!applied&&entered&&s.edit.value)props.tools.toggleManual();
       result(applied,applied?commandFrame(s,before):null);
     }};
   }});
   const layoutDialog=ref(),layoutMode=ref(keepLayout);
   function showLayouts(){
     layoutMode.value=keepLayout;
     layoutDialog.value.showModal();
   }
   async function generateLayout(){
     const dialog=layoutDialog.value;
     try{
       const info=measureLayout(dialog.closest('.mx').querySelector('.mx-work.mx-edit'),s.p,layoutMode.value);
       dialog.close();
       issue.value='';
       await canvas.optimize(true,null,null,null,info);
     }catch(e){issue.value=e.message}
   }
   function layoutButton(){
     if(!props.workspace||!s.edit.value||!canvas?.assistant)return null;
     return button(canvas.whole?'停止等待':'AI 优化布局',()=>canvas.whole?clearCanvas():showLayouts(),
       {disabled:busy.value||!!canvas.batchPreview||!!review.value,'aria-haspopup':'dialog',title:'AI 优化布局'});
   }
   function layoutModal(){
     if(!props.workspace||!s.edit.value||!canvas?.assistant)return null;
     return h('dialog',{class:'ce-layout-choice',ref:layoutDialog,'aria-label':'AI 优化布局'},[
       h('h2','AI 优化布局'),
       ...[[keepLayout,'保留当前分区和顺序，按内容调整卡片高度。'],[rebuildLayout,'按地图和组件重新安排自由画布，保留锁定位置。']].map(([mode,text])=>
         h('label',[h('input',{type:'radio',name:'layout-mode',checked:layoutMode.value===mode,onChange:()=>layoutMode.value=mode}),
           h('span',[h('strong',mode),h('small',text)])])),
       h('footer',[button('取消',()=>layoutDialog.value.close()),button('生成预览',generateLayout,{class:'mx-primary'})])
     ]);
   }
   let canvasTimer;
   function clearCanvas(){
     clearTimeout(canvasTimer);
     if(canvas)canvas.whole=null;
   }
   function designBatch(intent,answer,binding){
     const result=intent?businessPlan(binding?.plan??s.p,intent,answer):optimize(s.p,answer);
     if(!binding)return result;
     const base=JSON.stringify(s.p);
     const attach=batch=>({...batch,base,binding});
     return {...attach(result),variants:result.variants?.map(attach)};
   }
   if(canvas&&session.editable){
     canvas.cancelWhole=clearCanvas;
     canvas.optimize=async (useAgent,brief,selectedIntent,binding,layoutInfo)=>{
       if(!s.edit.value||busy.value||canvas.batchPreview||canvas.whole)throw Error('请先完成当前操作。');
       const intent=selectedIntent??(brief?interpret(s.p,s.rows,brief):null);
       if(intent&&canvas.locked.has(intent.layer))throw Error('请先解锁要突出显示的图层。');
       if(!useAgent){canvas.batchPreview=designBatch(intent,undefined,binding);return}
       const id=crypto.randomUUID(),request=layoutInfo?layoutQuestion(s.p,layoutInfo):intent?businessQuestion(intent):optimizeQuestion(s.p);
       canvas.whole={id,intent,binding,layoutInfo,name:'整个画布',request,base:JSON.stringify(s.p)};
       await nextTick();
       try{
         if(canvas.whole?.id!==id)throw Error('选择已变化，请重新预览。');
         await canvas.assistant(request,id,true);
         if(canvas.whole?.id===id)canvasTimer=setTimeout(()=>{
           clearCanvas();issue.value='助手响应超时，请重试或使用本地建议。';
         },120000);
       }catch(e){clearCanvas();throw e}
     };
   }
   watch([()=>JSON.stringify(s.p),s.edit],()=>{if(canvas?.whole)clearCanvas()});
   onBeforeUnmount(clearCanvas);
   const flag=()=>props.onDirty(dirty.value||pending.value);
   watch(s.edit,editing=>{
     if(!editing&&s.adapters.studio){s.adapters.studio.locked.clear();s.adapters.studio.batch.clear()}
   });
   watch([dirty,pending],flag,{immediate:true});
   watch([()=>JSON.stringify(s.p),draft,s.active,s.edit,()=>canvas?.whole?.id??canvas?.multi?.id??selection(s)?.id],()=>{
     version.value=crypto.randomUUID();
     if(!pending.value)receipt.value=null;
     report();
   },{immediate:true});
   function report(){
     const multi=canvas?.multi,item=canvas?.whole??multi??selection(s);
     const selected=item?{kind:canvas?.whole?'地图':multi?'组件':s.adapters.studio.mode,id:item.id,name:item.name}:undefined;
     props.report(summary(s.p,s.active.value,version.value,dirty.value,draft.value?.revision,receipt.value,!!(session.live&&session.draft?.link),selected,s.edit.value,canvas?.whole?undefined:multi?.ids));
   }
   function showProgress(label){
     progress.value=label;
     if(receipt.value?.status==='pending'){
       receipt.value={...receipt.value,progress:label};
       report();
     }
   }
   function feedback(run,status,reason){
     receipt.value={run,status,reason};
     report();
   }
   function guard(config){
     if(props.currentSource()!==session.sourceRef||config!==JSON.stringify(s.p))throw Error('地图已变化，请重新核对。');
   }
   let timer,background;
   async function refreshLive(){
     if(disposed||document.hidden||busy.value||background||review.value||s.cursors.size||!s.p.layers.some(l=>l.live))return;
     const config=JSON.stringify(s.p);
     const task=background=new AbortController();
     try{
       const signal=AbortSignal.any([task.signal,AbortSignal.timeout(30000)]);
       const next=await props.update(JSON.parse(config),signal);
       signal.throwIfAborted();
       if(disposed||busy.value||review.value||s.cursors.size||config!==JSON.stringify(s.p))return;
       guard(config);
       const previous=liveStamp(s.p,props.data);
       if(!checkNext(previous,liveStamp(s.p,next)))return;
       Object.assign(props.data,next);
       Object.assign(s.rows,next);
       version.value=crypto.randomUUID();receipt.value=null;
     }catch{
       if(task.signal.aborted||disposed||config!==JSON.stringify(s.p))return;
       for(const source of s.p.sources)delete s.rows[source.id];
       issue.value='实时来源或权限无法核验，地图已隐藏。请手动刷新本体数据。';
       clearInterval(timer);
     }finally{background=null}
   }
   async function refreshData(){
     if(busy.value||review.value)return;
     const config=JSON.stringify(s.p),controller=new AbortController();
     refreshing.value=controller;issue.value='';s.message.value='';
     try{
       const next=await props.update(JSON.parse(config),controller.signal);
       controller.signal.throwIfAborted();
       guard(config);
       // Swap only after every source has passed validation. Keep the map,
       // unsaved edits, undo history and each side's independent selection.
       Object.assign(props.data,next);
       Object.assign(s.rows,next);
       freshness.value='本体数据 · '+timestamp(Date.now());
       version.value=crypto.randomUUID();receipt.value=null;report();
     }catch(e){
       if(!controller.signal.aborted)s.businessTiles?.invalidate();
       issue.value=(controller.signal.aborted?'已停止刷新。':'本体刷新失败。'+e.message)+' 已保留原数据和当前修改。';
     }finally{refreshing.value=null}
   }
   async function saveCurrent(config,action,source,timingMs={},bind){
     const start=performance.now();
     const unchanged=()=>guard(config);
     // publish() still reloads current data and checks every revision before writing.
     if(action==='geo'&&session.draft&&session.draft===draft.value&&sameConfig(session.draft.plan,portablePlan(s.p))){
       unchanged();
     }else{
       showProgress(draft.value?'正在核对原地图版本…':'正在核对同名地图和仪表盘…');
       let validated;
       const validate=async plan=>{
         validated=await props.validate(plan);
         return validated;
       };
       const previous=session.draft;
       const saved=await session.save(s.p,validate,unchanged,action==='native'?source:undefined,showProgress);
       draft.value=saved;
       journal?.saved(saved.revision);
       try{await keepVersion(props.files,session,previous)}
       catch{issue.value='草稿已保存，旧版本备份未确认。'}
       if(props.saveThumbnail&&validated?.data)await props.saveThumbnail(session,saved,validated.data);
       unchanged();
       if(s.p.title!==saved.plan.title){
         s.p.title=saved.plan.title;
         config=JSON.stringify({...JSON.parse(config),title:saved.plan.title});
       }
       await nextTick();
       unchanged();
     }
     const publishing=performance.now();timingMs.save=Math.round(publishing-start);
     if(action==='save')return;
     showProgress(action==='native'?'地图已保存，正在准备统计…':action==='dashboard'?'正在保存应用…':'正在发布正式地图…');
     // Every post-save guard must use the same snapshot including the title allocated by save.
     const bindSaved=bind?(data,id,group)=>bind(data,id,group,unchanged):undefined;
     const result=action==='native'?await session.native(s.p,props.validate,source,unchanged,{progress:showProgress},bindSaved):
       await session.publish(s.p,props.validate,action,unchanged);
     timingMs.publish=Math.round(performance.now()-publishing);
     if(!result.accessible)throw Error('无法核对访问入口。');
     if(action==='native')nativeLink.value=result;
     else if(action==='dashboard')boardLink.value=result;
     else published.value=result;
     unchanged();
     return result;
   }
   async function enterApps(success){
     await nextTick();
     if(dirty.value||props.currentSource()!==session.sourceRef)return;
     try{await props.showApps(session,success)}
     catch{
       issue.value='应用已保存，未能自动打开列表。请点击「数字孪生应用」。';
     }
   }
   async function execute(command){
     pending.value=true;
     s.message.value='';
     handled.add(command.run);
     feedback(command.run,'pending');
     showProgress('正在核对地图和发布范围…');
     const config=JSON.stringify(s.p);
     let saving=false;
     try{
       const meters=await authorize(session.api,command,version.value,session.sourceSession,session.sourceRef);
       guard(config);
       if(command.version!==version.value)throw Error('地图版本已变化。');
       saving=true;
       const bind=command.bind===true&&coverageProfile(s.p)?async(source,id,group,checkPage=()=>guard(config))=>{
         const progress=board=>{
           receipt.value={status:'pending',run:command.run,next:'geo cards '+board,step:'必须立即执行 next 一次生成图表，不要等待或重发。'};
           showProgress('统计表已保存，正在生成关联图表…');
         };
         const linked=await waitForCharts(session.api,source,id,group,progress,checkPage);
         feedback(command.run,'pending');
         showProgress('正在核对统计表与图表…');
         return linked;
       }:undefined;
       if(command.action==='sync'){
         const source={session:command.session,run:command.run};
         const result=await session.sync(s.p,props.validate,source,meters,()=>guard(config),undefined,bind,showProgress);
         guard(config);
         draft.value=result.draft;
         apply(s,result.draft.plan);
         Object.assign(s.rows,result.data);
         published.value=result.map;nativeLink.value=result.dashboard;
         await nextTick();
         receipt.value={run:command.run,action:'sync',status:'success',timingMs:result.timingMs,revision:result.draft.revision,
           title:result.draft.plan.title,draft:session.ids.address,published:result.map.path,publishedRevision:result.map.revision,dashboard:result.dashboard.path};
         s.message.value='已按 '+meters+' 米更新原地图与平台仪表盘。';
         report();
         return;
       }
       const timingMs={};
       const result=await saveCurrent(config,command.action,{session:command.session,run:command.run},timingMs,bind);
       receipt.value={run:command.run,action:command.action,status:'success',title:draft.value.plan.title,timingMs,draft:session.ids.address,revision:draft.value.revision,
         published:result?.path,publishedRevision:result?.revision,list:result?.list,
         ...command.action==='native'?{delivery:'统计已发布，[打开平台仪表盘]('+result.path+')。地图仅保存为[私有草稿]('+session.ids.address+')。'}:{}};
       s.message.value=command.action==='native'?'已发布到左侧仪表盘，共 '+result.cards+' 张卡片。':result?(result.list?'应用已保存。':'已保存并发布。'):'已保存私有草稿。';
     }catch(e){
       if(!saving){
         issue.value=e.message;
         feedback(command.run,'rejected',issue.value);
         return;
       }
       issue.value=e.message+(draft.value?' 已存草稿 v'+draft.value.revision+'，请核对保存结果。':' 请核对当前草稿与发布状态。');
       receipt.value={run:command.run,status:'unconfirmed',reason:issue.value,draft:draft.value?session.ids.address:null};
     }finally{pending.value=false;progress.value='';report()}
     if(receipt.value?.list)await enterApps(receipt.value);
   }
   watch(()=>props.proposal,value=>{
     if(!value)return;
     let command;
     try{
       command=JSON.parse(value);
       if(!session.editable)throw Error('当前仅可查看，无法提交建议或写入。');
       if(props.currentSource()!==session.sourceRef)throw Error('地图来源已变化，请重新核对。');
       if(review.value||busy.value)throw Error('有未完成的操作，请稍后重新提议。');
       if(command?.action){
         if(props.workspace&&command.action==='dashboard')throw Error('请明确选择保存草稿或发布地图，本次未写入。');
         if(handled.has(command.run)){issue.value='此请求已处理。';return}
         issue.value='';void execute(command);return;
       }
       beginEdit();
       if(s.edit.value&&s.adapters.studio&&command.version===version.value&&typeof command.text==='string'&&command.run){
         if(handled.has(command.run))throw Error('该修改已处理。');
         const studio=s.adapters.studio;
         if(studio.whole){
           const task=studio.whole;
           if(command.selectedOnly!==task.id||command.request!==task.request||studio.batchPreview||task.base!==JSON.stringify(s.p))
             throw Error('画布或请求已变化，未应用。');
           clearCanvas();
           const plan=task.layoutInfo?layoutPlan(s.p,task.layoutInfo,command.text):designBatch(task.intent,command.text,task.binding);
           handled.add(command.run);
           studio.batchPreview={...plan,result:ok=>nextTick(()=>feedback(command.run,ok?'applied':'cancelled'))};
           issue.value='';feedback(command.run,'review');return;
         }
         if(studio.multi){
           if(command.selectedOnly!==studio.multi.id||studio.batchPreview)throw Error('请核对当前框选范围。');
           let plan;
           try{plan=selectionReply(s,studio.multi.ids,command.request,command.text)}
           catch(error){
             plan=selectionPlan(s,studio.multi.ids,command.request);
             plan.fallback='未采用助手回复。以下按你的原话在本地预览，请核对后再应用。';
           }
           handled.add(command.run);
           studio.batchPreview={...plan,request:command.request,result:ok=>nextTick(()=>feedback(command.run,ok?'applied':'cancelled'))};
           issue.value='';feedback(command.run,'review');return;
         }
         if(command.selectedOnly&&command.selectedOnly!==selection(s)?.id)throw Error('选中对象已变化。');
         if(command.batch===true&&command.selectedOnly){
           const ui=s.adapters.studio;
           if(ui.batchPreview)throw Error('请先处理当前预览。');
           const batch=batchPlan(s,command.text);
           if(typeof command.request!=='string'||/保存|发布|删除|取消|别改|不要|权限|覆盖/.test(command.request))throw Error('请核对修改范围。');
           let expected;
           try{expected=batchPlan(s,command.request)}
           catch(error){
             if(!error.message.startsWith('没有找到')&&!error.message.includes('无法应用'))throw error;
           }
           if(expected&&!sameConfig(expected.next,batch.next))throw Error('助手建议和原要求不一致，请用预览核对。');
           if(splitCommands(command.request).length!==batch.lines.length)throw Error('助手建议的项数有变化，未应用。');
           const numbers=t=>t.match(/\d+(?:\.\d+)?/g)??[];
           if(numbers(command.request).some(n=>!numbers(command.text).includes(n)))throw Error('回复与要求的数字不一致，请重新预览。');
           handled.add(command.run);
           ui.batchPreview={...batch,request:command.request,result:applied=>nextTick(()=>feedback(command.run,applied?'applied':'cancelled'))};
           issue.value='';feedback(command.run,'review');return;
         }
         const edit=command.selectedOnly?assistantEdit(s,command.request,command.text):selectedEdit(s,command.text);
         if(edit){
           handled.add(command.run);
           journal?.mark('助手应用');
           applySelected(s,edit);
           issue.value='';
           nextTick(()=>feedback(command.run,'applied'));
           s.message.value='已修改当前对象，可撤销。';
           return;
         }
       }
       if(command.selectedOnly)throw Error('未能应用到当前对象，请核对所选属性或直接在属性栏修改。');
       if(s.adapters.studio?.locked?.size)throw Error('请先解锁图层再应用整图建议。');
       review.value=candidate(s,value,version.value);
       feedback(command.run,'review');
       issue.value='';
     }catch(e){
       issue.value=e instanceof SyntaxError?'改图建议格式错误。':e.message;
       if(!pending.value)feedback(command?.run,'rejected',issue.value);
     }
   },{immediate:true});
   function cancel(){
     if(review.value?.type==='proposal')feedback(review.value.run,'cancelled');
     review.value=null;
   }
   function warn(e){if(dirty.value||pending.value){e.preventDefault();e.returnValue=''}}
   let lastIntent;
   function enter(raw){
     if(!raw||lastIntent===raw||!props.workspace||!session.editable||busy.value||review.value)return;
     let intent;
     try{intent=JSON.parse(raw)}catch{return}
     if(intent?.ref!==session.sourceRef||!['edit','preview'].includes(intent.screen))return;
     lastIntent=raw;
     if((intent.screen==='edit')===s.edit.value)return;
     if(intent.screen==='edit')beginEdit();
     props.tools.toggleManual();
   }
   watch([()=>props.editIntent,busy],()=>enter(props.editIntent),{flush:'post'});
   onMounted(()=>{
     window.addEventListener('beforeunload',warn);enter(props.editIntent);
     if(!props.snapshot&&s.p.layers.some(l=>l.live))timer=setInterval(refreshLive,60000);
   });
   onBeforeUnmount(()=>{disposed=true;clearInterval(timer);background?.abort();task?.abort();refreshing.value?.abort();history?.stop();window.removeEventListener('beforeunload',warn)});
   function ask(type){
     issue.value='';s.message.value='';
     try{
       if(['save','app','publish'].includes(type))for(const map of s.p.maps)s.runtime.get(map.id)?.captureGlobe?.();
       if(type==='save')captureCameras(s.p.maps,s.runtime);
       else if(type==='app'||props.workspace&&type==='publish')for(const m of s.p.maps){
         const map=s.runtime.get(m.id);
         if(map&&!m.keepCamera&&!map.autoFit())Object.assign(m,map.camera());
       }
       review.value={type,config:JSON.stringify(portablePlan(s.p))};
       if(props.workspace&&type==='save')void confirm('geo');
     }catch(e){issue.value=e.message}
   }
   async function confirm(destination,source,seconds){
     const r=review.value;
     if(!r||pending.value)return;
     let savedApp=false;
     pending.value=true;
     try{
       if(r.type==='proposal'){
         if(r.version!==version.value)throw Error('建议已过期，请重新核对。');
         if(r.colorOnly)s.p.layers=r.next.layers;
         else apply(s,r.next);
         await nextTick();
         feedback(r.run,'applied');
         s.message.value='建议已应用，尚未保存。';return;
       }
       guard(r.config);
       if(props.workspace&&['publish','app'].includes(r.type)&&s.p.sources.length&&seconds!==undefined&&seconds!==(s.p.refreshSeconds??30)){
         const next=portablePlan({...s.p,refreshSeconds:seconds});
         s.p.refreshSeconds=next.refreshSeconds;
         r.config=JSON.stringify(s.p);
       }
       if(r.type==='app'||r.type==='save'){
         await saveCurrent(r.config,r.type==='app'?'dashboard':'save');
         if(r.type==='app'){
           savedApp=true;
           s.message.value='应用已保存。';
           return;
         }
         s.message.value='已回读私有草稿 v'+draft.value.revision+'，正式入口没有变化。';
       }else if(destination==='native'){
         task=new AbortController();
         const progressUpdate=(label,mayStop=true)=>{
           progress.value=label;canStop.value=mayStop&&!task.signal.aborted;
         };
         const result=await session.native(s.p,props.validate,source,()=>{
           if(props.currentSource()!==session.sourceRef||JSON.stringify(s.p)!==r.config)throw Error('地图已变化。');
         },{signal:task.signal,progress:progressUpdate});
         nativeLink.value=result;
         s.message.value=result.reused?'已核对原仪表盘的 '+result.cards+' 张卡片，无需重复发布。':'已发布到左侧仪表盘，共 '+result.cards+' 张卡片。';
       }else{
         showProgress(session.live?'正在更新正式地图，保留原地址…':'正在发布正式地图…');
         const result=props.workspace?await saveCurrent(r.config,'geo'):await session.publish(s.p,props.validate,'geo',()=>guard(r.config));
         published.value=result;
         if(!props.workspace&&props.share&&result.accessible)sharing.value=true;
         // Publishing changes the persisted link without mutating the plan or draft.
         version.value=crypto.randomUUID();
         receipt.value=null;
         report();
         s.message.value='已核对正式地图 v'+result.revision+(result.accessible?'。':'，当前账号尚无入口访问权。');
       }
     }catch(e){
       const partial=r.type==='app'&&draft.value&&!dirty.value?'已存草稿 v'+draft.value.revision+'，应用保存未确认。':'未提交或未核实。';
       issue.value=task?.signal.aborted&&!e.unconfirmed?'已停止发布。地图和草稿保持不变。':(r.type==='publish'?'发布未确认。'+(props.workspace&&draft.value&&!dirty.value?'草稿 v'+draft.value.revision+' 已保留。':''):partial)+e.message+' 当前修改保留。';
       if(r.type==='proposal')feedback(r.run,'rejected',issue.value);
     }finally{
       pending.value=false;review.value=null;task=null;progress.value='';canStop.value=false;
       if(savedApp)await enterApps();
     }
   }
   function action(icon,label,click,attrs){
     if(!props.appIcon)return button(label,click,attrs);
     const symbol=h(props.appIcon(icon),{size:16,'aria-hidden':true});
     const refresh=icon==='refresh-cw';
     return button(refresh?[symbol]:[symbol,label],click,{...attrs,'aria-label':label,
       title:refresh?label+' · '+freshness.value:label,'data-action':icon});
   }
   const draftLink=()=>h('a',{href:'#'+session.ids.address,target:'_blank',rel:'noopener'},'打开已存草稿');
   return ()=>[
     h('small',{class:['ce-version',{'is-dirty':dirty.value}]},dirty.value?'有未保存修改':draft.value?'私有草稿 v'+draft.value.revision:'会话地图'),
     ...liveStatus(h,s.p,s.data.value),
     h('small',{class:'ce-freshness',role:'status'},refreshing.value?'正在刷新本体数据…':freshness.value),
     refreshing.value?button('停止刷新',()=>refreshing.value?.abort()):
       action('refresh-cw','刷新本体数据',refreshData,{disabled:busy.value||!!review.value}),
     session.editable?[
       history&&(s.edit.value||history.canForward.value||history.canBack.value)?h('div',{class:'ce-history'},[
         button('撤销',()=>{journal?.mark('撤销');history?.back()},{disabled:busy.value||!history?.canBack.value}),
         button('重做',()=>{journal?.mark('重做');history?.forward()},{disabled:busy.value||!history?.canForward.value})
       ]):null,
       props.files&&draft.value?.plan.choraLayers&&s.edit.value?h(Versions,{files:props.files,session,state:s,disabled:busy.value||dirty.value,validate:props.validate}):null,
       props.workspace?journal?.renderDialog():journal?.render(),rounds.render(),
       !props.workspace&&s.edit.value&&s.adapters.studio?.dockPanel?button('数据面板',()=>{
         const ui=s.adapters.studio;ui.dock=ui.dock?'':(ui.dockSide||'左');ui.dockNote='';
       },{'aria-pressed':!!s.adapters.studio.dock,disabled:busy.value}):null,
       layoutModal(),
       !s.edit.value?action('pencil','编辑地图',()=>{beginEdit();props.tools.toggleManual()},{disabled:busy.value,'aria-pressed':false}):null,
       bindingChanged.value&&s.adapters.studio?.saveDesign?button('另存跨本体方案',saveDesignCopy,{disabled:savingDesign.value,class:'mx-primary'}):
         (!props.workspace||s.edit.value||dirty.value||!draft.value)?button('保存草稿',()=>ask('save'),{disabled:busy.value||!!draft.value&&!dirty.value}):null,
       designCopy.value?h('a',{href:'#'+designCopy.value,target:'_blank',rel:'noopener'},'打开新草稿'):null,
       bindingChanged.value?null:props.workspace?action('upload',session.live?'重新发布':'发布',()=>ask('publish'),{class:s.edit.value||dirty.value||!session.live?'mx-primary':null,disabled:busy.value}):button('保存应用',()=>ask('app'),{class:'mx-primary',disabled:busy.value,title:'保存并进入数字孪生应用列表'}),
       !props.workspace&&draft.value?button(session.live?'发布更新':'发布',()=>ask('publish'),{disabled:busy.value||dirty.value,
         title:dirty.value?'发布前请先保存当前修改':'选择发布位置'}):null,
       s.edit.value?action('check','完成编辑',()=>{beginEdit();props.tools.toggleManual()},{disabled:busy.value,'aria-pressed':true}):null,
       (pending.value&&!review.value||opening.value)?h(PublishProgress,{label:opening.value||progress.value||'正在核对地图…'}):null,
       review.value?h(Review,{workspace:props.workspace,state:s,session,review:review.value,busy:pending.value,progress:progress.value,canStop:canStop.value,onStop:stop,onCancel:cancel,onAccept:confirm}):null
     ]:h('small','仅查看 · 需要应用构建权限'),
     sharing.value&&props.share&&published.value?h(props.share(new URLSearchParams(published.value.path.split('?')[1]).get('sourceRef').slice(5)),{onClose:()=>sharing.value=false}):null,
     displayForm(),
     h(MoreActions,null,{default:()=>{
       const sep=()=>h('hr',{class:'mx-more-sep','aria-hidden':'true'});
       const editGroup=[
         props.workspace&&session.editable&&s.edit.value&&s.adapters.studio?.dockPanel?button(s.adapters.studio.dock?'关闭数据面板':'数据面板',()=>{
           const ui=s.adapters.studio;ui.dock=ui.dock?'':(ui.dockSide||'左');ui.dockNote='';
         },{'aria-pressed':!!s.adapters.studio.dock,disabled:busy.value}):null,
         props.workspace&&session.editable&&s.edit.value?layoutButton():null,
         props.workspace&&s.edit.value?button(s.p.freeBoard?'恢复常规布局':'自由布局',()=>{
           beginEdit();
           if(s.p.freeBoard)s.p.freeBoard=false;
           else materialize(s.p);
         },{disabled:busy.value,'aria-pressed':!!s.p.freeBoard}):null,
         !s.adapters.studio&&session.editable?button('快捷修改',()=>{beginEdit();props.tools.toggleRequest()},{'aria-expanded':props.tools.revising,disabled:busy.value}):null,
         props.tools.analysis
       ].filter(Boolean);
       const historyGroup=[
         props.workspace&&session.editable&&journal?button('编辑历史',journal.show):null
       ].filter(Boolean);
       const publishGroup=[
         ...(s.p.schemeComparison&&props.publishComparisonApp&&session.editable&&(published.value?.accessible||session.live)?
           [appHref.value?h('a',{href:'#'+appHref.value,target:'_blank',rel:'noopener'},'打开独立对比应用 ↗'):null,
             button(appBusy.value?'正在核对应用…':appHref.value?'独立应用显示设置':'发布为独立应用',publishIndependent,{disabled:appBusy.value||dirty.value})]:[]),
         props.share&&published.value?.accessible?button('管理共享',()=>sharing.value=true):null,
         props.workspace&&published.value?.accessible?h('a',{href:props.mapAddress(new URLSearchParams(published.value.path.split('?')[1]).get('sourceRef')),target:'_blank',rel:'noopener'},'新标签页打开正式地图 ↗'):null
       ].filter(Boolean);
       const legacyGroup=props.workspace?[]:[
         ...props.tools.view,
         props.showOriginal?button('原始地图预览',props.showOriginal,{disabled:busy.value}):null,
         button('重新打开',props.refresh,{disabled:busy.value||dirty.value,title:dirty.value?'请先保存或撤销修改':'重开当前入口并核对版本'}),
         h('a',{href:'#'+session.ids.home,target:'_blank',rel:'noopener'},'地理可视化')
       ].filter(Boolean);
       const groups=[editGroup,historyGroup,publishGroup,legacyGroup].filter(g=>g.length);
       return [
         props.workspace&&session.editable&&s.edit.value?h('div',{class:'ft-overflow'},[
           journal?button('编辑历史',journal.show):null,
           !refreshing.value?button('刷新本体数据',refreshData,{disabled:busy.value||!!review.value}):null,
           h('small',freshness.value)
         ]):null,
         props.workspace&&session.editable&&s.edit.value&&history?h('div',{class:'ft-travel'},[
           button('撤销',()=>s.adapters.studio.travel('undo'),{disabled:busy.value||!history.canBack.value}),
           button('重做',()=>s.adapters.studio.travel('redo'),{disabled:busy.value||!history.canForward.value})
         ]):null,
         ...groups.flatMap((g,i)=>i?[sep(),...g]:g)
       ];
     }}),
     session.editable&&draft.value?h('nav',{class:'ce-links','aria-label':'已存成果'},[
       props.workspace?null:draftLink(),
       !props.workspace&&published.value?.accessible?h('a',{href:'#'+published.value.path,target:'_blank',rel:'noopener'},'打开正式地图'):null,
       linkedView.path.value?h("a",{href:"#"+linkedView.path.value,target:"_blank",rel:"noopener"},"联动仪表盘 ↗"):null,
       linkedView.warning.value?h("small",{role:"alert"},linkedView.warning.value):null,
       nativeLink.value?h('a',{onClick:syncView.open,href:'#'+nativeLink.value.path,target:'_blank',rel:'noopener'},'打开平台仪表盘'):null,
       syncView.status.value?h('small',{role:'status',class:'ce-sync'},syncView.status.value):null,
       boardLink.value?.accessible?h('a',{href:'#'+boardLink.value.list,target:'_blank',rel:'noopener'},'数字孪生应用'):null
     ]):null,
     issue.value?h('p',{role:'alert',class:'ce-error'},issue.value):null
   ];
 }
});
