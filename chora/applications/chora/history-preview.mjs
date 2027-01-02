import {memberPreview} from './member-preview.mjs';
import {launchReads,singleFlight} from './preview-runtime.mjs';
import {openingTrace} from './opening-trace.mjs';
import {receipt} from './design-context.mjs';
import {ReadingMap} from './reading-map.mjs';
import {earlyOpening} from './early-opening.mjs';
import {startDirectory} from './session-draft.mjs';
import {layoutCover} from './layout-cover.mjs';
import {defineComponent,h,ref,nextTick,shallowRef,Teleport,onMounted,onBeforeUnmount,watch} from 'vue';
import {authorizedPreview} from './preview-access.mjs';
import {workspaceLocation} from './maps.mjs';
import {roundReader} from './conversation-image-sync.mjs';
import {request} from '../../src/spatial-assets.mjs';

// The history projection alone never grants access to the conversation viewer.
export async function previewMember(instance,api){
 const {projection}=await instance.memberContext('conversationMap');
 const componentId=projection?.componentId;
 const pkg=typeof componentId==='string'&&/^domain-package:(chora-workspace(?:-v\d+-\d+-\d+)?):ChoraMapEditor$/.exec(componentId)?.[1];
 if(!pkg||projection.config?.conversationPreview!==true)
   throw Error('会话地图成员不可用');
 const result=await api('/api/domain-component-packages/resolve',{method:'POST',body:{componentIds:[componentId]}});
 if(!result.packages?.some(p=>p.name===pkg&&p.digest))throw Error('无法核对地图组件');
}

export function historyPreview(instance,files,life,start){
 let images;
 const rounds=()=>images??=roundReader(files,life,(stage,error)=>{
   if(!life.aborted)console.warn('历史预览'+stage+'失败',error.status??error.name);
 });
 const transport=(signal,trace)=>trace.wrap((path,{method='GET',body,text}={})=>
   request(path,method,body,{signal,text,onHeaders:path.endsWith('/getWholeClassDataByPage')?
     ()=>trace.mark('分页响应头'):undefined}));
 async function read(message,signal,visible,permit){
   const trace=openingTrace(),api=singleFlight(launchReads(transport(signal,trace),signal));
   trace.mark('预览核验');
   try{
     const result=await authorizedPreview(api,message,files,workspaceLocation().app,rounds(),{visible,permit,signal,trace,receipt:receipt(api,message,false,message.artifact),allowLayout:true,member:previewMember(instance,api),readVersion:startDirectory(files)});
     trace.finish(result?.image?'保存图':'无可用图');
     // The visible member card can consume this read's directory and schema
     // only. No identity, permission, data page or later review uses it.
     return result?.layout?{...result,metadata:api}:result;
   }catch(error){trace.finish('预览失败',error);throw error}
 }
 const inputs=['message','viewer','mobileView','warm','historyOnly'];
 const cardView=defineComponent({name:'ChoraHistoryPreview',props:[...inputs,'resetPreview'],setup(props){
   const anchor=ref(),target=shallowRef(),button=ref(),hit=shallowRef(),clicked=ref(false),slow=ref(false);
   const controller=new AbortController();
   const signal=AbortSignal.any([controller.signal,life]);
   const {sessionId,runId}=props.message;
   const enlarged=shallowRef(),scene=shallowRef(),failed=ref(false);
   const handoff=ref(false),reader=ref();
   let restricted=false,suspended,restore,checking,accepted,retries=0;
   const behind=ref(false);
   function loadMobile(){requested.value=true;props.warm('three')}
   const requested=ref(false);
   const delegate=()=>props.viewer&&((!props.historyOnly&&!requested.value&&!clicked.value)||handoff.value);

   const recheckMs=15000;
   let observer,expiry,opening,take,refresh,host,memberHint;
   function recheck(){
     clearTimeout(expiry);
     expiry=setTimeout(()=>{
       if(signal.aborted||clicked.value)return;
       hit.value=null;
       if(!document.hidden&&button.value?.checkVisibility?.())void check(true);
       else warm();
     },recheckMs);
   }
   function collapse(){
     suspended=restore=accepted=undefined;retries=0;behind.value=false;
     clearTimeout(refresh);scene.value=null;opening?.abort();opening=undefined;take=undefined;clicked.value=false;enlarged.value=null;
     if(!signal.aborted&&hit.value)recheck();
   }
   function cancel(){
     observer?.disconnect();checking?.abort();controller.abort();clearTimeout(expiry);
     hit.value=null;collapse();
   }
   function warm(){handoff.value=true;if(!signal.aborted)props.warm()}
   function edit(){
     hit.value=null;collapse();clicked.value=true;warm();
   }
   function update(previous=hit.value){
     let presented=false;
     const task=opening=new AbortController();
     const active=AbortSignal.any([life,task.signal,AbortSignal.timeout(15000)]);
     const trace=openingTrace(),api=transport(active,trace);
     task.signal.addEventListener('abort',()=>trace.finish('取消'),{once:true});
     take=earlyOpening(api,{sessionId,runId},files,workspaceLocation().app,previous,active,
       checked=>{if(!delegate()&&!document.hidden&&task===opening){
         hit.value=checked;
         if(!scene.value)enlarged.value=checked.image;
       }},
       (value,facts)=>{if(!delegate()&&!document.hidden&&task===opening){
         accepted=facts;behind.value=false;retries=0;presented=true;scene.value={...value,trace};enlarged.value=null;clearTimeout(expiry);
       }},()=>previewMember(instance,api),trace,accepted);
     take.ready.then(()=>{
       if(task!==opening||task.signal.aborted||delegate())return;
       if(!presented){trace.finish('完整工作区');scene.value=null;warm();return}
       take=undefined;
       refresh=setTimeout(update,recheckMs);
     },error=>{
       trace.finish('展开失败',error);
       if(task!==opening||task.signal.aborted||delegate())return;
       if(error?.code==='CHORA_SNAPSHOT_BEHIND'){
         restore=reader.value?.snapshot()??restore;
         scene.value=enlarged.value=null;
         behind.value=true;
         if(retries++<2)refresh=setTimeout(()=>update(),recheckMs);
         else behind.value='manual';
         return;
       }
       hit.value=null;collapse();failed.value=true;
       console.warn('地图展开核验失败',error.status??error.name);
     });
   }
   function open(){
     if(failed.value){failed.value=false;void check();return}
     if(clicked.value)return collapse();
     clearTimeout(expiry);
     if(!host||!host.dispatchEvent(new Event('chora-open-explore',{cancelable:true}))){recheck();return}
     clicked.value=true;
     // Clicks can precede bitmap generation. Recheck the receipt and
     // read fresh rows in earlyOpening, never use the thumbnail as a grant.
     if(!hit.value&&memberHint&&!props.viewer){
       update(memberHint);memberHint=null;warm();return;
     }
     if(hit.value?.member){
       const {member,owner,ref,artifact}=hit.value;
       hit.value=null;
       if(!props.viewer)update({member,owner,ref,artifact});
       warm();return;
     }
     if(hit.value?.layout){hit.value=null;warm();return}
     if(hit.value){
       update();
       // Start the authorized projection in parallel with the fresh checks.
       // No rows are passed to its renderer until presentation is approved.
       if(!document.hidden&&!navigator.connection?.saveData&&!props.mobileView)loadMobile();
     }
     else warm();
   }
   function hide(){
     if(signal.aborted||delegate()||handoff.value||!button.value)return;
     if(document.hidden){
       clearTimeout(expiry);clearTimeout(refresh);checking?.abort();
       if(clicked.value){
         restore=reader.value?.snapshot()??restore;
         suspended=hit.value??suspended;
         opening?.abort();opening=take=undefined;
         scene.value=enlarged.value=null;
       }
       hit.value=null;
     }else if(clicked.value&&suspended){
       // Recheck the original owner, revision, grants and region packs before display.
       update(suspended);
     }else if(!clicked.value&&button.value.checkVisibility?.()){
       observer?.disconnect();void check(true);
     }
   }
   function painted(){
     performance.mark(hit.value?.member?'chora:member-preview':hit.value?.layout?'chora:layout-cover':'chora:history-preview');
   }
   async function check(resuming=false){
     if(document.hidden||signal.aborted)return;
     memberHint=null;checking?.abort();
     const job=checking=new AbortController();
     try{
       // Resolve only the workspace code while this visible card checks its
       // cover. Restricted covers query only after receipt and source checks.
       if(!resuming&&!navigator.connection?.saveData){
         requested.value=true;
         props.warm('workspace');
       }else props.warm('reader');
       const active=AbortSignal.any([signal,job.signal,AbortSignal.timeout(12000)]);
       const message={sessionId,runId};
       const pending=!resuming?start.take(message,active):undefined;
       if(pending)performance.mark('chora:parallel-preview');
       const result=await (pending??read(message,active));
       if(signal.aborted||job.signal.aborted||document.hidden)return;
       restricted=!!result?.deferred;
       if(result?.layout){
         const visible=()=>{
           if(signal.aborted||job.signal.aborted||clicked.value||delegate()||document.hidden)return false;
           const bounds=button.value?.getBoundingClientRect();
           if(!active.aborted&&bounds?.bottom>0&&bounds.top<innerHeight&&button.value.checkVisibility?.())return true;
           recheck();return false;
         };
         if(!visible())return;
         if(result.ref&&result.owner&&result.result?.f?.id&&!result.result.continuationOf)
           memberHint={member:true,owner:result.owner,ref:result.ref,artifact:result.result.f.id};
         let cover;
         try{
           const trace=openingTrace();
           try{
             const fresh=transport(active,trace);
             const api=(path,options)=>/\/ontology\/query\/(overview|schema)$/.test(path)?
               result.metadata(path,options):fresh(path,options);
             cover=await memberPreview(result,api,active,()=>read({...message,artifact:result.result.f.id},active));
             trace.finish(cover?'权限概览':'布局');
           }catch(error){trace.finish('权限概览失败',error);throw error}
         }catch(error){
           if(!active.aborted)console.warn('当前权限预览不可用',error.status??error.name);
         }
         if(!visible())return;
         hit.value=cover??{layout:true,image:layoutCover(result.layout),title:'应用布局'};
         recheck();return;
       }
       if(!result?.image){warm();return}
       hit.value=result;recheck();
     }catch(error){
       if(!signal.aborted&&!job.signal.aborted&&!document.hidden){performance.mark('chora:history-preview-fallback');warm()}
     }
   }
   function other(){if(clicked.value&&!delegate())collapse()}
   onMounted(async()=>{
     if(delegate())return;
     host=anchor.value.closest('.chora-content');
     host?.addEventListener('chora-open-explore',other);
     target.value=anchor.value.closest('.response')?.querySelector('.response-text');
     await nextTick();
     if(signal.aborted||!button.value)return;
     expiry=setTimeout(()=>{hit.value=null;slow.value=true;collapse();warm()},15000);
     const bounds=button.value.getBoundingClientRect();
     if(bounds.width&&bounds.bottom>0&&bounds.top<innerHeight&&button.value.checkVisibility?.()){
       void check();return;
     }
     observer=new IntersectionObserver(entries=>{
       if(!entries.at(-1).isIntersecting)return;
       observer.disconnect();void check();
     });
     observer.observe(button.value);
   });
   watch(delegate,viewer=>{
     if(viewer){clearTimeout(refresh);scene.value=null;observer?.disconnect();checking?.abort();controller.abort();clearTimeout(expiry);enlarged.value=null}
   });
   document.addEventListener('visibilitychange',hide);
   life.addEventListener('abort',cancel,{once:true});
   onBeforeUnmount(()=>{host?.removeEventListener('chora-open-explore',other);document.removeEventListener('visibilitychange',hide);life.removeEventListener('abort',cancel);cancel()});
   return ()=>{
     if(delegate())return h(props.viewer,{message:props.message,startExpanded:clicked.value,early:clicked.value?take:undefined,resetPreview:restricted?props.resetPreview:undefined,placeholder:hit.value&&{image:hit.value.image,title:hit.value.title},historyOnly:props.historyOnly});
     const shot=hit.value;
     const card=h('div',{class:'xp-card chora-history-shot'},[
       h('button',{ref:button,type:'button',class:'xp-open chora-map-card','aria-expanded':clicked.value,onClick:open},[
         h('span',{class:'xp-thumb','aria-hidden':true},shot?
           h('img',{class:shot.member?'xp-shot xp-member-cover':shot.layout?'xp-layout-cover':'xp-shot',fetchpriority:'high',decoding:'sync',src:shot.image,alt:'',onLoad:painted,onError:warm}):
           h('span',{class:'xp-skeleton'},failed.value?'权限或数据已变化，点击重新核验':slow.value?'地图加载较慢，请重新打开会话':'正在核对来源和草稿权限')),
         h('span',{class:'chora-map-card-caption'},[shot&&h('strong',shot.title),
           h('span',{role:'status'},scene.value?'收起地图':clicked.value?'正在打开地图 · 点击取消':'展开地图')])
       ]),shot&&h('small',shot.member?'当前权限下的点位概览 · 展开查看完整应用':shot.layout?'仅显示布局 · 展开后按权限加载数据':'保存时的预览 · 展开查看当前数据')
     ]);
     return [h('span',{hidden:true,ref:anchor}),target.value?h(Teleport,{to:target.value},[card]):card,
       clicked.value&&h(Teleport,{to:anchor.value.closest('.chora-content')},[
         scene.value?h(ReadingMap,{ref:reader,mobileView:props.mobileView,loadMobile,restore,scene:scene.value,close:collapse,editor:edit}):h('section',{class:'chora-opening-cover'},[
           h('div',[h('strong',{role:'status'},behind.value?(behind.value==='manual'?'来源快照仍早于已核验版本，请稍后重试':'来源快照时间倒退，暂停展示，15 秒后重新核验'):enlarged.value?'保存时的预览 · 正在加载最新数据…':'正在核对地图数据与访问权限…'),
             behind.value&&h('button',{type:'button',onClick:()=>{clearTimeout(refresh);behind.value=false;retries=0;update()}},'立即重试'),
             h('button',{type:'button',onClick:collapse},'收起地图')]),
           enlarged.value&&h('img',{src:enlarged.value,alt:'保存时的应用预览'})
         ])
       ])];
   };
 }});
 // Closing the full viewer starts a new card lifetime, with no retained grant or bitmap.
 const entryCard=defineComponent({props:inputs,setup(props){
   const generation=ref(0);
   return ()=>h(cardView,{...props,key:generation.value,resetPreview:()=>generation.value++});
 }});
 return {entryCard,read};
}
