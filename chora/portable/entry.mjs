import {liveStatus} from '../src/multi/live-status.mjs';
import {regionStore} from '../applications/chora/regions/store.mjs';
import {trackingRequest,loadObservations} from '../geo-agent/observation-source.mjs';
import {currentMapCommand} from './batch-edit.mjs';
import {styleRecipe,restyleCanvas} from './style-template.mjs';
import {beautify,looks} from './beautify.mjs';
import {createTemplate,templates,readTemplate} from './map-templates.mjs';
import {LinkedView} from './linked-view.mjs';
import {defineComponent,inject,h,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import {useMember,usePanelContext} from '@ontomato/sdk/panel';
import {Composer} from '../src/multi/page.mjs';
import {request} from '../src/spatial-assets.mjs';
import {AuthorTools} from './author.mjs';
import {Inspector} from './inspector.mjs';
import {canBuild,editorLocation,identity,portablePlan} from './protocol.mjs';
import {saveNew} from './new-map.mjs';
import {openEditor,optional,manageMap} from './storage.mjs';
import {readSnapshot,bindSnapshot} from './snapshot.mjs';
import {OriginalView} from './original-view.mjs';
import {enableRelease} from '../applications/chora/session-draft.mjs';
import {removeHistory} from './draft-history.mjs';
import {sessionTiles} from '../applications/chora/session-tiles.mjs';
import {publishedRows,readMap} from './data.mjs';
import {boardView,comparisonStrip} from './board-view.mjs';
import {Library} from './library-view.mjs';
import {library,openLive,draftsChanged} from './library.mjs';
import {AnalysisView} from './analysis-view.mjs';
import {BoardActions} from './board-actions.mjs';
import css from './editor.css';

function transport(signal){
 return (path,{method='GET',body,text,binary,ifMatch,idempotencyKey}={})=>request(path,method,body,{signal,text,binary,ifMatch,idempotencyKey});
}
function host(load,watchRef,slots,sessionRef,quickLink,access){
 const current=shallowRef(null),issue=ref(''),dirty=ref(false),waiting=ref(false);
 const repairing=ref(false);
 const original=ref(''),showOriginal=()=>{original.value=sessionRef?.()||''};
 let controller,serial=0;
 async function refresh(live=false){
   if(dirty.value){issue.value='已保留未保存的地图，请先保存或撤销后再切换。';return}
   controller?.abort();controller=new AbortController();
   const {signal}=controller;
   repairing.value=false;waiting.value=true;current.value=null;issue.value='';original.value='';
   try{
     const value=await load(signal,live);
     if(!signal.aborted&&value)current.value={...value,key:++serial};
   }catch(e){
     if(!signal.aborted)issue.value=e instanceof SyntaxError?'无法解析地图定义，请重新生成。':e.message;
   }finally{if(!signal.aborted)waiting.value=false}
 }
 watch(watchRef,()=>refresh(),{immediate:true});
 onBeforeUnmount(()=>controller?.abort());
 function stop(){controller.abort();waiting.value=false;issue.value='读取已停止，可重新加载。'}
 return ()=>{
   const item=current.value;
   return h('section',{class:['ce-root',{'ce-dashboard':item?.dashboard,'ce-map-view':item?.mapView}]},[
     h('style',css),item?.directoryStyle?h('style',item.directoryStyle):null,
     original.value?h(OriginalView,{source:original.value,title:item?.plan?.title,api:transport,onClose:()=>{original.value=''}}):null,
     waiting.value?h('div',{class:'ce-note',role:'status'},['正在加载地图…',h('button',{onClick:stop},'停止读取')]):null,
     issue.value?h('div',{class:'ce-note',role:'alert'},[issue.value,h('button',{onClick:()=>refresh()},'重新加载'),
       !item&&sessionRef?.()?[h('button',{onClick:()=>refresh(true)},'刷新本体数据'),
         h('button',{onClick:showOriginal},'原始地图预览')]:null]):null,
     item?.archive?item.archive():item?.failure?[h('style',item.style),h('div',{class:'ce-note rc-failure',role:'alert'},[
       h('strong',item.failure),h('span',item.hint),h('button',{onClick:()=>refresh(item.live)},'重新加载'),
       item.recover?h('button',{class:'mx-primary',onClick:()=>repairing.value=true},'更换数据来源'):null,
       sessionRef?.()?h('button',{onClick:()=>refresh(false)},'查看原会话快照'):null]),
       repairing.value?item.recover(()=>repairing.value=false):null]:
     item?.compare?h(LinkedView,{key:item.key,session:item.session,data:item.data,refresh:()=>refresh()}):item?.rows?h(item.directory||Library,{...item,refresh:()=>refresh()}):item?h(Composer,{key:item.key,class:'mx-report',plan:item.plan,
       reader:async s=>item.data[s.id],adapters:{regions:item.regions,regionViewer:!item.session?.editable,trackRequest:(params,signal)=>trackingRequest(transport(signal),params,signal),
       loadHistory:(options,signal,report)=>loadObservations(transport(signal),options,signal,report),tileStore:item.tileStore,quickLink,allowAnalysis:()=>access?.value??item.analysis??true,baseRegistry:item.registry,workspace:!!item.mapUrl||!!item.studio||!!item.preview,studio:item.studio,readOnly:!item.session?.editable,lockSources:true,
         board:item.dashboard&&!item.mapView?boardView:item.mapView||item.studio?comparisonStrip:null,fixedBindings:item.plan.sources.map(s=>s.id),externalRefresh:true}},
       {inspector:({state})=>h(Inspector,{state}),
        authorTools:({state,tools})=>[
          slots(item,state,()=>refresh(),flag=>{dirty.value=flag},tools,showOriginal),
          item.plan.analysisRecipe?h(AnalysisView,{recipe:item.plan.analysisRecipe,rows:state.rows.result,api:transport}):null
        ]}):null
   ]);
 };
}
export function createMapEditor(Selection,workspace){
 return defineComponent({name:'ChoraMapEditor',setup(_,context){
 const member=useMember(),panel=usePanelContext();
 if(workspace?.conversationPreview&&member.projection.config.conversationPreview===true)
   return workspace.conversationPreview(context.expose,transport,panel.applicationFiles,workspace.editorStyle,
     api=>workspace.registry(api,workspace.location().app),workspace.location().app,message=>panel.notify(message));
 const activeAccess=shallowRef(null);
 let selection,author,board;
 const bindAuthor=value=>{author=value};
 const bindBoard=value=>{board=value};
 const bindSelection=value=>{selection=value};
 const source=()=>member.inputs.value.sourceRef;
 watch(source,()=>{activeAccess.value=null},{flush:'sync'});
 // Directory and shared-map access do not imply access to the separate preview projection.
 if(workspace?.recoverMaps&&member.key==='map'){
   const lifecycle=new AbortController();
   const accessTransport=workspace.createAccessTransport?.(lifecycle.signal);
   onBeforeUnmount(()=>lifecycle.abort());
   function designServices(){
       const app=workspace.location().app;
       const api=signal=>transport(AbortSignal.any([lifecycle.signal,signal]));
       return {
         graph:signal=>workspace.readGraph(api(signal)),
         read:(plan,signal)=>readMap(api(signal),plan),
         files:panel.applicationFiles,
         canSave:signal=>canBuild(api(signal)),
         style:css+"\n"+workspace.editorStyle,
         preview:(plan,data)=>h(Composer,{plan,reader:async source=>data[source.id],
           adapters:{workspace:true,readOnly:true,lockSources:true,externalRefresh:true}}),
         async save(plan,signal){
           if(source())throw Error('当前地图已切换，请重新发起。');
           const request=api(signal),actor=await identity(request);
           return saveNew(request,plan,app,crypto.randomUUID().replaceAll('-',''),actor,readMap);
         }
       };
   }
   context.expose({
     coverageFacts(ref){
       if(ref===source()&&activeAccess.value!==false)return author?.coverageFacts?.();
     },
     showCommandRound(ref,plan,digest,title,follow){
       if(ref!==source()||activeAccess.value===false)throw Error('无权读取地图');
       return author?.showCommandRound?.(plan,digest,title,follow);
     },
     currentMapCommand(text){
       return author?.coverageCommand?.(text)??currentMapCommand(text);
     },
     previewChatEdit(ref,version,text,result,picks){
       if(ref!==source()||activeAccess.value===false)throw Error('当前地图不可操作，请核对权限。');
       if(board){
         const draft=board.editDraft(ref);
         if(!draft)throw Error('当前地图仅可查看，无法修改。');
         return draft;
       }
       if(!author)throw Error('请等待地图加载完成后重试。');
       return author.previewChatEdit(ref,version,text,result,picks);
     },
     startMap(kind,done,close){
       if(!workspace.startDialog||source())return null;
       return workspace.startDialog(kind,designServices(),done,close);
     },
     firstDesign(question,done,close,fallback,record,checkpoint){
       if(!workspace.firstDesignDialog||source())return null;
       return workspace.firstDesignDialog(question,designServices(),done,close,fallback,record,checkpoint);
     },
     firstCompare(question,schemes,select,close,saved){
       if(!workspace.firstCompareDialog||source())return null;
       const api=signal=>transport(AbortSignal.any([lifecycle.signal,signal]));
       return workspace.firstCompareDialog(question,schemes,{
         graph:signal=>workspace.readGraph(api(signal)),
         read:(plan,signal)=>readMap(api(signal),plan),
         style:css+"\n"+workspace.editorStyle,
         preview:(plan,data,report)=>h('div',{class:'ce-root ce-map-view'},[
           h(Composer,{plan,reader:async source=>data[source.id],
             adapters:{workspace:true,readOnly:true,lockSources:true,externalRefresh:true}},{authorTools:({state})=>{report(state.p);return null}})
         ]),
         saved,
         async save(plan,signal){
           if(source())throw Error('当前地图已切换，请重新发起。');
           const request=api(signal),app=workspace.location().app;
           return saveNew(request,plan,app,crypto.randomUUID().replaceAll('-',''),await identity(request),readMap);
         }
       },select,close);
     },
     async mapAccess(ref,signal){
       const stop=AbortSignal.any([signal,lifecycle.signal,AbortSignal.timeout(10000)]);
       const fallback=transport(stop);
       const reader=accessTransport&&ref.startsWith('live-')?(path,options)=>accessTransport(path,options,stop,fallback):fallback;
       const status=await workspace.mapAccess(reader,ref,panel.instance?.manifest?.components);
       stop.throwIfAborted();
       if(source()===ref&&activeAccess.value!==status.analysis)activeAccess.value=status.analysis;
       return status;
     },
     analysisSources(session,agent,paths,signal){
       const stop=AbortSignal.any([signal,lifecycle.signal]);
       return workspace.analysisSources(transport(stop),panel.applicationFiles,session,agent,paths,stop);
     },
     captureView(ref,explain=false,freeze=false){
       if(ref===source()&&activeAccess.value!==false)return selection?.capture?.(explain,freeze);
     },
     replayView(view){
       return source()===view.ref&&activeAccess.value!==false&&selection?.apply?.(view);
     },
     async refreshRows(ref,revision,signal){
       const stop=AbortSignal.any([signal,lifecycle.signal,AbortSignal.timeout(30000)]);
       const api=transport(stop),current=selection;
       const view=await openLive(api,ref,workspace.location());
       if(!current||view.revision!==revision)throw Error('发布版已变化，请重新打开地图');
       const {data}=await readMap(api,view.plan);
       const grant=await workspace.mapAccess(api,ref,panel.instance?.manifest?.components);
       stop.throwIfAborted();
       if(!grant.view||source()!==ref||selection!==current)throw Error('请重新核对地图访问权限');
       return current.refreshRows(data,grant.analysis&&activeAccess.value!==false);
     },
     async latestObjects(frame,signal){
       const stop=AbortSignal.any([signal,lifecycle.signal,AbortSignal.timeout(30000)]);
       const api=transport(stop),current=selection;
       const allowed=async()=>{
         if(source()!==frame.ref||selection!==current||activeAccess.value===false||
           !(await workspace.mapAccess(api,frame.ref,panel.instance?.manifest?.components)).analysis)throw Error('无法确认地图分析权限。');
       };
       await allowed();
       const view=await openLive(api,frame.ref,workspace.location());
       if(view.revision!==frame.revision)throw Error('发布版本已变化，无法沿用原有筛选。');
       const {data}=await readMap(api,view.plan);
       await allowed();
       stop.throwIfAborted();
       return current.latestObjects(frame,data);
     },
     compareTurns(from,to){
       if(activeAccess.value===false||source()!==from.ref||to.ref!==source())return null;
       return selection?.compare?.(from,to);
     },
     overlayTurns(enabled,sets){
       if(!enabled||activeAccess.value!==false)selection?.overlay?.(enabled,sets);
     },
     forgetTurns(){selection?.forget?.()},
     markChange(frame,ids,side){
       if(activeAccess.value!==false)return selection?.markChange?.(frame,ids,side);
     },
     locateProof(frame,part,group,index){
       return frame.ref===source()&&activeAccess.value!==false&&selection?.locateProof?.(frame,part,group,index);
     },
     markTurn(ids,side,useLatest){
       if(activeAccess.value!==false)return selection?.mark?.(ids,side,useLatest);
     },
     latestView(){return selection?.latest?.()},
     rememberAnalysis(session,agent,ref,frame){
       return workspace.rememberAnalysis(panel.applicationFiles,session,agent,ref,frame);
     },
     historyMaps(session,agent,paths,signal){
       const stop=AbortSignal.any([signal,lifecycle.signal]);
       return workspace.recoverMaps(transport(stop),session,agent,paths,stop,panel.applicationFiles,workspace.archiveEntry);
     }
   });
 }
 const assistant=workspace?inject('chora-map-editor-assistant',null):null;
 const report=text=>panel.instance.output(member.key,'editorState',text);
 const directoryState={};
 const directoryImages=workspace?.directoryImageStore?.(panel.applicationFiles);
 const reportImageError=error=>console.warn('地图目录缩略图同步失败。',error.status??error.name);
 async function saveThumbnail(ref,saved,data){
   if(!directoryImages||!panel.applicationFiles||saved.plan.blankDraft)return;
   try{
     const image=workspace.savedDirectoryImage(saved.plan,data,saved.revision);
     if(image)await directoryImages.put(ref,image);
   }catch(error){reportImageError(error)}
 }
 let saved,change;
 async function showApps(session,receipt){
   saved={ref:session.ids.appsRef,revision:session.board.revision};
   const result=await panel.instance.requestStateChange({
     sourceRef:saved.ref,proposal:null,editorState:JSON.stringify({screen:'apps',receipt})
   },{source:receipt?'agent':'human'});
   if(!result.ok)throw Error('页面切换已取消。');
 }
 const sessionRef=()=>source()?.includes('.')?source():null;
 const render=host(async (signal,live)=>{
   let api=transport(signal);
   const ref=source();
   // An idle workbench slot loads the editor module only. The directory has its own explicit apps reference.
   if(workspace&&!ref)return null;
   const workspaceApp=workspace?.location().app;
   const registry=workspace?.registry?await workspace.registry(api,workspaceApp).catch(()=>{
     return {items:[],defaultId:'planet',unavailable:true};
   }):null;
   const previewPlan=(plan,data,previewFrames,tileStore,personalTools=false)=>h(Composer,{plan,reader:async source=>data[source.id],
     adapters:{workspace:true,readOnly:true,lockSources:true,externalRefresh:true,baseRegistry:registry,previewFrames,tileStore,personalTools}});
   if(workspace?.archiveEntry&&/^(draft|board)-/.test(ref)){
     const entry=await workspace.archiveEntry(api,ref);
     if(entry.archive){
       const {plan,data,revision}=entry.archive;
       return {archive:()=>[h('div',{class:'ce-note','data-chora-archive':ref},
         '历史模拟地图 · 只读快照 · 清理前版本 '+revision+' · 不查询当前业务数据'),previewPlan(plan,data)]};
     }
     api=entry.api;
   }
   const recovery=(plan,close,id,failed=false)=>h(workspace.Recovery,{plan,close,source:id,failed,
     app:workspaceApp,registry,maker:workspace.Maker,previewPlan,api:(path,options,requestSignal)=>transport(
       AbortSignal.any([signal,AbortSignal.timeout(60000),...requestSignal?[requestSignal]:[]]))(path,options)});
   function unavailable(e,plan,allowed){
     if(!workspace?.Recovery||signal.aborted)throw e;
     const denied=[401,403].includes(e.status??e.http);
     return {failure:denied?'数据访问受限':'地图数据暂时无法加载',style:workspace.editorStyle,live,
       hint:denied?'请核对当前账号的数据权限。':allowed?'来源可能已下线、字段已变化或服务暂时不可用。可以重试，或换源后另存副本。':'请重试或联系地图所有者核对数据来源。',
       recover:!denied&&allowed&&plan.sources.length?close=>recovery(plan,close,undefined,true):null};
   }
   if(workspace&&/^apps(?:-[a-f0-9]{32})?$/.test(ref)){
     const catalogueNow=()=>library(api,workspace.location());
     const personalNow=async()=>{
       const points=workspace.pointDrafts?await workspace.pointDrafts(panel.applicationFiles):{rows:[]};
       if(!workspace.personalLibrary)return points;
       try{return await workspace.personalLibrary(panel.applicationFiles,points)}
       catch{return {...points,issue:'个人地图加载失败，请刷新目录。'}}
     };
     const [catalogue,personal]=await Promise.all([catalogueNow(),
       personalNow().catch(()=>({rows:[],issue:'点位图草稿加载失败，请刷新目录。'}))]);
     async function checkDrafts(){
       const [latest,points]=await Promise.all([catalogueNow(),personalNow()]);
       return !!personal.issue||points.revision!==personal.revision||draftsChanged(catalogue.rows,latest.rows);
     }
     const last=change;change=null;
     return {...catalogue,personal,checkDrafts,openPoint:(draft,close)=>draft.tileKey?workspace.personalDialog({agent:panel.instance.state.values.value.agentId,
       api,files:panel.applicationFiles,appId:workspaceApp,style:css+'\n'+workspace.editorStyle,preview:previewPlan
     },draft,close):workspace.startDialog('points',{
       graph:stop=>workspace.readGraph(transport(AbortSignal.any([signal,stop]))),
       read:(plan,stop)=>readMap(transport(AbortSignal.any([signal,stop])),plan),
       style:css+'\n'+workspace.editorStyle,preview:previewPlan
     },null,close,draft),directoryStyle:workspace.editorStyle,previewPlan,api,registry,app:workspaceApp,agent:panel.instance.state.values.value.agentId,directoryState,directoryImages,thumbnail:(row,stop)=>workspace.thumbnail(transport(AbortSignal.any([signal,stop])),row,readMap,workspace.readGraph),backupFiles:panel.applicationFiles,directory:workspace.MapLibrary,focusKey:ref?.slice(5),last,
       async manage(row,action,title){
         if(row.personal?.sessionCopy&&action==='启用发布'){
           await enableRelease(api,panel.applicationFiles,workspaceApp,row.personal);
           change={action,key:row.personal.tileKey};
           return;
         }
         if(row.personal?.tileKey&&action==='删除草稿')return workspace.deletePersonal(panel.applicationFiles,row.personal,api,panel.instance.state.values.value.agentId);
         if(row.personal&&action==='删除草稿')return workspace.updatePointDraft(panel.applicationFiles,row.personal,true);
         const key=crypto.randomUUID().replaceAll('-','');
         if(action==='另存为模板'){
           const session=await openEditor(api,row.ref,undefined,{workspaceApp});
           if(!session.editable||session.draft?.revision!==row.revision)throw Error('草稿已变化，请刷新。');
           await readMap(api,session.original);
           await createTemplate(api,session.original,title);
           change={action,key:row.key};
           return;
         }
         await manageMap(api,row,action,title,plan=>readMap(api,plan),key,workspaceApp,saveThumbnail);
         if(action==='删除草稿'&&panel.applicationFiles&&workspace.removeTiles){
           const legacy=personal.linked?.find(d=>d.linked===row.ref);
           if(legacy)await workspace.deletePersonal(panel.applicationFiles,legacy,api,panel.instance.state.values.value.agentId);
           try{await removeHistory(panel.applicationFiles,'chora-edit-'+row.key)}
           catch{throw Error('草稿已删除，但版本历史清理未完成，请核对文件权限。')}
           try{await workspace.removeTiles(panel.applicationFiles,'chora-edit-'+row.key)}
           catch{throw Error('草稿已删除，但私有瓦片清理未完成，请检查文件权限。')}
         }
         if(action==='删除草稿'||action==='取消发布')await directoryImages?.remove(row.ref).catch(reportImageError);
         change={action,key:action==='复制'?key:row.key};
       }};

   }
   if(!ref)return library(api);
   if(workspace&&/^preview-[a-f0-9]{32}$/.test(ref)){
     const session=await openEditor(api,ref.replace('preview-','draft-'),undefined,{workspaceApp});
     const {data}=await readMap(api,session.original);
     return {registry,domain:session.actor.domainId,plan:session.original,data,dashboard:true,mapView:true,preview:true,home:session.ids.home,
       edit:session.ids.address,revision:session.draft.revision};
   }
   if(/^compare-[a-f0-9]{32}$/.test(ref)){
     const session=await openEditor(api,ref.replace(/^compare-/,"draft-"),undefined,{workspaceApp});
     if(!session.editable)throw Error("当前账号无权打开此联动仪表盘。");
     const {data}=await readMap(api,session.original);
     return {compare:true,session,data};
   }
   const apps=/^apps(?:-([a-f0-9]{32}))?$/.exec(ref);
   if(apps){
     const catalogue=await library(api);
     const savedRevision=saved?.ref===ref?saved.revision:null;
     if(!signal.aborted)saved=null;
     return {...catalogue,apps:true,focusKey:apps[1],savedRevision};
   }
   saved=null;
   if(/^(live|board)-/.test(ref)){
     const view=await openLive(api,ref,workspace?.location());
     // openLive already verified access. Resolve independent reads together, before rendering.
     const [rows,actor,analysis]=await Promise.all([
       readMap(api,view.plan).then(({data})=>({data}),error=>({error})),
       workspace?identity(api):null,!view.shared||!workspace||workspace.analysis(api,ref)
     ]);
     if('error' in rows)return unavailable(rows.error,view.plan,!!view.edit);
     const domain=actor?.domainId??null,data=rows.data;
     const tileStore=view.plan.choraLayers?await sessionTiles(view.plan,data,view.plan.choraLayers,signal):undefined;
     return {...view,regions:()=>regionStore(panel.applicationFiles,transport,()=>actor??identity(api)),registry,api,analysis,domain,data,tileStore,dashboard:!!workspace||view.dashboard,
       mapView:!!workspace&&!view.dashboard,
       mapUrl:workspace?.mapAddress(ref),legacy:view.dashboard};
   }
   const [session,snapshot]=await Promise.all([
     openEditor(api,ref,undefined,{workspace:!!workspace,workspaceApp,onRelease:directoryImages?saveThumbnail:undefined}),!live&&sessionRef()?readSnapshot(api,ref):null
   ]);
   const validate=p=>readMap(api,p);
   const plan=session.original;
   let data;
   if(snapshot)data=bindSnapshot(snapshot,plan);
   else try{data=(await validate(plan)).data}catch(e){return unavailable(e,plan,session.editable)}
   const update=async (config,requestSignal)=>{
     const next=await readMap(transport(AbortSignal.any([signal,requestSignal])),config);
     return next.data;
   };
   const studio=workspace?.studio?.(assistant?(request,id,batch)=>assistant(request,ref,id,batch):null);
   if(studio&&workspace.Maker){
     if(workspace.MetricTools)studio.metricTools=context=>h(workspace.MetricTools,{
       key:context.layer.id,context,api,app:workspaceApp,files:panel.applicationFiles,previewPlan});
     if(workspace.StylePicker)studio.designPicker=(recipe,choose,close)=>h(workspace.StylePicker,{
       api,app:workspaceApp,files:panel.applicationFiles,recipe,choose,close});
     if(studio.designPicker)studio.openDesign=(state,close)=>studio.designPicker(
       ()=>styleRecipe(state.p,state.p.maps[0]?.id),style=>{
         if(!state.edit.value||studio.batchPreview||studio.whole)throw Error('请先结束当前操作。');
         studio.batchPreview=restyleCanvas(state.p,style);
       },close);
     studio.listTemplates=()=>templates(api);
     studio.readTemplate=async id=>{
       const plan=await readTemplate(api,id);
       await readMap(api,plan);
       return plan;
     };
     studio.saveTemplate=async(raw,title)=>{
       const copy=portablePlan(raw);
       await readMap(api,copy);
       await createTemplate(api,copy,title);
     };
     if(workspace.Recovery&&session.editable)studio.replaceSource=recovery;
     if(workspace.readGraph&&session.editable){
       studio.designGraph=()=>workspace.readGraph(transport(AbortSignal.any([signal,AbortSignal.timeout(30000)])));
       studio.readDesign=async plan=>(await readMap(transport(AbortSignal.any([signal,AbortSignal.timeout(60000)])),plan)).data;
       studio.saveDesign=plan=>saveNew(api,{...plan,title:plan.title+' · 跨本体方案'},workspaceApp,crypto.randomUUID().replaceAll('-',''),session.actor,readMap);
     }
     studio.previewPlan=previewPlan;
     // Isolated read-only Composer. Reserve the same columns and render actual
     // editing handles without sharing command, selection or save adapters.
     studio.layoutPreview=(plan,data,viewport)=>{
       const mirror=workspace.studio();
       mirror.optimize=()=>{};
       return h(Composer,{class:'mx-report',plan,reader:async source=>data[source.id],
         adapters:{workspace:true,readOnly:true,lockSources:true,externalRefresh:true,baseRegistry:registry,
           quickLink:workspace.quickLink,board:comparisonStrip,studio:mirror,layoutPreview:viewport}},
         {inspector:()=>[viewport.tree?h('aside',{class:viewport.tree},'内容'):null,
           viewport.panel?h('aside',{class:viewport.panel},'编辑面板'):null]});
     };
     studio.looks=looks;
     studio.beautify=beautify;
     studio.make=(plan,close)=>h(workspace.Maker,{api,registry,plan,close,previewPlan});
     studio.bases=workspace.options(registry);
   }
   const tileStore=plan.choraLayers?await sessionTiles(plan,data,plan.choraLayers,signal):workspace?.businessTiles&&panel.applicationFiles&&session.editable&&session.draft&&!snapshot&&!plan.analysisRecipe?
     state=>workspace.businessTiles({files:panel.applicationFiles,draft:session.ids.draft,signal,
       scope:[session.actor.domainId,session.actor.id,workspaceApp],async verify(layer,rows){
         const actor=await identity(api);
         if(actor.id!==session.actor.id||actor.domainId!==session.actor.domainId)throw Error('身份已切换，请重新打开地图。');
         if(!layer)return;
         const current=await openEditor(api,ref,undefined,{workspace:true,workspaceApp});
         if(!current.editable||current.ids.draft!==session.ids.draft||current.draft?.revision!==session.draft.revision)
           throw Error('来源已变化，请重新打开草稿。');
         const fresh=(await readMap(api,current.original)).data[layer.source];
         if(!fresh||JSON.stringify(fresh)!==JSON.stringify(rows))throw Error('来源已变化，请刷新数据后重试。');
       }},state):null;
   return {regions:workspace&&(()=>regionStore(panel.applicationFiles,transport,()=>session.actor)),tileStore,api,registry,studio,plan,data,session,validate,update,snapshot:snapshot?{createdAt:snapshot.createdAt}:null};
 },source,({api,session,shared,analysis,mapView,domain,validate,home,edit,revision,dashboard,preview,mapUrl,legacy,update,snapshot,data,href,plan},state,refresh,onDirty,tools,showOriginal)=>dashboard?[
   ...liveStatus(h,state.p,state.data.value),
   mapView&&workspace?.editorStyle?h('style',workspace.editorStyle):null,
   Selection?h(Selection,{ref:bindSelection,refresh,state,api,revision,shared,analysis:activeAccess.value??analysis,source:source(),domain,fixture:shared?null:member.projection.config.demoOrders,focus:member.inputs.value.analysisFocus,
     output:value=>panel.instance.output(member.key,'selectionSummary',value)}):null,
   h(BoardActions,{ref:bindBoard,share:edit&&!legacy&&!preview&&workspace?.ShareDialog?()=>h(workspace.ShareDialog,{api,agent:panel.instance.state.values.value.agentId,mapKey:source().slice(5),title:plan.title}):null,title:plan.title,href,home,edit,revision,refresh,preview,mapUrl,legacy,workspace:!!workspace},{default:()=>tools.view})]:!session?[
   h('a',{href:'#'+home},'地理可视化'),h('small','正式版 v'+revision),
   h('button',{onClick:refresh},'刷新数据'),...tools.view,tools.analysis,
   edit?h('a',{href:'#'+edit},'进入编辑'):null
 ]:[workspace?.editorStyle?h('style',workspace.editorStyle):null,Selection?h(Selection,{ref:sessionRef()?bindSelection:null,state,api,source:source(),domain:session.actor.domainId,
   fixture:member.projection.config.demoOrders,focus:member.inputs.value.analysisFocus,
   output:value=>panel.instance.output(member.key,'selectionSummary',value)}):null,h(AuthorTools,{ref:bindAuthor,roundComposer:Composer,files:workspace?panel.applicationFiles:null,editIntent:workspace?member.inputs.value.analysisFocus:null,
   publishComparisonApp:workspace?.publishComparisonApp&&session.editable?(ref,choose)=>workspace.publishComparisonApp(api,panel.applicationFiles,ref,choose):null,
   share:workspace?.ShareDialog?key=>h(workspace.ShareDialog,{api,agent:panel.instance.state.values.value.agentId,mapKey:key,title:state.p.title}):null,mapAddress:workspace?.mapAddress,appIcon:workspace?.appIcon,workspace:!!workspace,state,session,validate,refresh,onDirty,tools,report,showApps,currentSource:source,proposal:member.inputs.value.proposal,
   saveThumbnail:directoryImages?(current,saved,rows)=>saveThumbnail(current.ids.draft.replace(/^chora-edit-/,'draft-'),saved,rows):null,
   snapshot,update,data,showOriginal:sessionRef()?showOriginal:null
 })],sessionRef,workspace?.quickLink,activeAccess);
 if(!workspace||!/^comparison-[a-f0-9]{32}-map$/.test(member.projection.id))return render;
 // The expanded composer measures itself. Keep it in its own flex row only in this visible comparison.
 const visible='.panel-host-page:not([style*="display: none"]) .chora-comparison-page';
 const body=`.panel-entry-unit-body:has(${visible})`;
 const foot='.panel-entry-unit-foot',expanded='.page-ask .composer-placement';
 const reportSelector='.chora-comparison-page + .ce-root .mx.mx-report';
 const work=`${reportSelector}>.mx-work[data-layout=compare]`;
 // Only the side-by-side report fits the first viewport. Keep tables in the page scroll area.
 const dock=`
 ${body} + ${foot}:has(${expanded}){position:relative;flex:none}
 ${body}:has(+ ${foot} ${expanded}){container:chora-compare / size}
 @container chora-compare (width > 1000px){
   ${reportSelector}:has(>.mx-work[data-layout=compare]){display:flex;flex-direction:column;height:100cqh;min-height:0}
   ${work}{flex:1 0 auto}
   ${work}~.mx-bottom{flex:0 0 0;min-height:0}
   ${work}>.mx-stage{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:1fr auto}
   ${work}>.mx-stage>.mx-legend{grid-column:1/-1}
   ${work} .mx-mapblock .mx-canvas{height:184px}
 }`;
 const hide=member.projection.config.hideComparisonShare===true?
   `.platform-app-body:has(${visible}.chora-no-share) > .platform-app-frame-bar:has(> [data-share-trigger]:only-child){display:none}`:'';
 return ()=>[h('style',{class:['chora-comparison-page',hide&&'chora-no-share']},dock+hide),render()];
}});
}
export const ChoraMapEditor=createMapEditor();
async function authorEntry(api,projection){
 if(!/^chora-map-[a-f0-9]{32}-live$/.test(projection.id))return null;
 const user=await identity(api);
 if(String(projection.ownerId)!==user.id||String(projection.domainId)!==user.domainId||!await canBuild(api))return null;
 const current=await optional(api,'/api/product-projections/'+projection.id);
 if(current?.projection?.editable!==true||String(current.projection.ownerId)!==user.id)return null;
 return editorLocation(api,true);
}
export const ChoraPublishedMap=defineComponent({name:'ChoraPublishedMap',setup(){
 const member=useMember();
 return host(async signal=>{
   const plan=portablePlan(JSON.parse(member.projection.config.definition));
   const api=transport(signal);
   const {data}=await publishedRows(member,plan,signal,api);
   try{return {plan,data,editor:await authorEntry(api,member.projection)}}
   catch(e){return {plan,data,warning:'编辑入口未核实。'+e.message}}
 },()=>member.projection.revision,({editor,warning},state,refresh,onDirty,tools)=>{
   const key=/^chora-map-([a-f0-9]{32})-live$/.exec(member.projection.id)?.[1];
   return [...tools.view,tools.analysis,h('button',{onClick:refresh},'刷新数据'),warning?h('small',warning):null,key&&editor?
     h('a',{href:'#'+editor.path+'?sourceRef=draft-'+key,target:'_blank',rel:'noopener'},'进入编辑'):null];
 });
}});
