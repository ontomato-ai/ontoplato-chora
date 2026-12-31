import {openingTrace} from './opening-trace.mjs';
import {receipt} from './design-context.mjs';
import {ReadingMap} from './reading-map.mjs';
import {earlyOpening} from './early-opening.mjs';
import {startDirectory} from './session-draft.mjs';
import {archiveComponent} from './archive-identity.mjs';
import {defineComponent,h,ref,nextTick,shallowRef,Teleport,onMounted,onBeforeUnmount,watch} from 'vue';
import {authorizedPreview} from './preview-access.mjs';
import {workspaceLocation} from './maps.mjs';
import {syncedConversationImages} from './conversation-image-sync.mjs';
import {request} from '../../src/spatial-assets.mjs';

// The history projection alone never grants access to the conversation viewer.
export async function previewMember(instance,api){
 const {projection}=await instance.memberContext('conversationMap');
 const componentId=archiveComponent;
 if(projection?.componentId!==componentId||projection.config?.conversationPreview!==true)
   throw Error('会话地图成员不可用');
 const result=await api('/api/domain-component-packages/resolve',{method:'POST',body:{componentIds:[componentId]}});
 if(!result.packages?.some(p=>p.name==='chora-workspace'&&p.digest))throw Error('无法核对地图组件');
}

export function historyPreview(instance,files,life,start){
 const images=syncedConversationImages({close(){}},files,(stage,error)=>{
   if(!life.aborted)console.warn('历史预览'+stage+'失败',error.status??error.name);
 });
 life.addEventListener('abort',()=>images.close(),{once:true});
 const transport=(signal,trace)=>trace.wrap((path,{method='GET',body,text}={})=>
   request(path,method,body,{signal,text,onHeaders:path.endsWith('/getWholeClassDataByPage')?
     ()=>trace.mark('分页响应头'):undefined}));
 async function read(message,signal,visible){
   const trace=openingTrace(),api=transport(signal,trace);
   trace.mark('预览核验');
   try{
     const result=await authorizedPreview(api,message,files,workspaceLocation().app,images,{visible,trace,receipt:receipt(api,message,false,message.artifact),member:previewMember(instance,api),readVersion:startDirectory(files)});
     trace.finish(result?.image?'保存图':'无可用图');
     return result;
   }catch(error){trace.finish('预览失败',error);throw error}
 }
 const entryCard=defineComponent({name:'ChoraHistoryPreview',props:['message','viewer','warm','historyOnly'],setup(props){
   const anchor=ref(),target=shallowRef(),button=ref(),hit=shallowRef(),clicked=ref(false),slow=ref(false);
   const controller=new AbortController();
   const signal=AbortSignal.any([controller.signal,life]);
   const {sessionId,runId}=props.message;
   const enlarged=shallowRef(),scene=shallowRef(),failed=ref(false);
   const handoff=ref(false);
   const delegate=()=>props.viewer&&(!clicked.value||handoff.value);

   const recheckMs=15000;
   let observer,expiry,opening,take,refresh,host;
   function recheck(){
     clearTimeout(expiry);
     expiry=setTimeout(()=>{
       if(signal.aborted||clicked.value)return;
       hit.value=null;
       if(!document.hidden&&button.value?.checkVisibility?.())void check();
       else warm();
     },recheckMs);
   }
   function collapse(){
     clearTimeout(refresh);scene.value=null;opening?.abort();opening=undefined;take=undefined;clicked.value=false;enlarged.value=null;
     if(!signal.aborted&&hit.value)recheck();
   }
   function cancel(){
     observer?.disconnect();controller.abort();clearTimeout(expiry);
     hit.value=null;collapse();
   }
   function warm(){handoff.value=true;if(!signal.aborted)props.warm()}
   function edit(){
     hit.value=null;collapse();clicked.value=true;warm();
   }
   function update(){
     let presented=false;
     const task=opening=new AbortController();
     const active=AbortSignal.any([life,task.signal,AbortSignal.timeout(15000)]);
     const trace=openingTrace(),api=transport(active,trace);
     task.signal.addEventListener('abort',()=>trace.finish('取消'),{once:true});
     take=earlyOpening(api,{sessionId,runId},files,workspaceLocation().app,hit.value,active,
       checked=>{if(!delegate()&&!document.hidden)enlarged.value=checked.image},
       value=>{if(!delegate()&&!document.hidden&&task===opening){
         presented=true;scene.value={...value,trace};enlarged.value=null;clearTimeout(expiry);
       }},()=>previewMember(instance,api),trace);
     take.ready.then(()=>{
       if(task!==opening||task.signal.aborted||delegate())return;
       if(!presented){trace.finish('完整工作区');scene.value=null;warm();return}
       take=undefined;
       refresh=setTimeout(update,recheckMs);
     },error=>{
       trace.finish('展开失败',error);
       if(task!==opening||task.signal.aborted||delegate())return;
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
     if(hit.value)update();
     else warm();
   }
   function hide(){
     if(document.hidden){hit.value=null;collapse()}
     else if(!props.viewer)warm();
   }
   function painted(){
     performance.mark('chora:history-preview');
   }
   async function check(){
     try{
       props.warm('reader');
       const active=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
       const message={sessionId,runId};
       const pending=start.take(message,active);
       if(pending)performance.mark('chora:parallel-preview');
       const result=await (pending??read(message,active));
       if(signal.aborted)return;
       if(!result?.image||document.hidden){warm();return}
       hit.value=result;recheck();
     }catch(error){
       if(!signal.aborted){performance.mark('chora:history-preview-fallback');warm()}
     }
   }
   function other(){if(clicked.value&&!delegate())collapse()}
   onMounted(async()=>{
     if(props.viewer)return;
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
     if(viewer){clearTimeout(refresh);scene.value=null;observer?.disconnect();controller.abort();clearTimeout(expiry);enlarged.value=null}
   });
   document.addEventListener('visibilitychange',hide);
   life.addEventListener('abort',cancel,{once:true});
   onBeforeUnmount(()=>{host?.removeEventListener('chora-open-explore',other);document.removeEventListener('visibilitychange',hide);life.removeEventListener('abort',cancel);cancel()});
   return ()=>{
     if(delegate())return h(props.viewer,{message:props.message,startExpanded:clicked.value,early:clicked.value?take:undefined,placeholder:hit.value&&{image:hit.value.image,title:hit.value.title},historyOnly:props.historyOnly});
     const shot=hit.value;
     const card=h('div',{class:'xp-card chora-history-shot'},[
       h('button',{ref:button,type:'button',class:'xp-open chora-map-card','aria-expanded':clicked.value,onClick:open},[
         h('span',{class:'xp-thumb','aria-hidden':true},shot?
           h('img',{class:'xp-shot',fetchpriority:'high',decoding:'sync',src:shot.image,alt:'',onLoad:painted,onError:warm}):
           h('span',{class:'xp-skeleton'},failed.value?'权限或数据已变化，点击重新核验':slow.value?'地图加载较慢，请重新打开会话':'正在核对来源和草稿权限')),
         h('span',{class:'chora-map-card-caption'},[shot&&h('strong',shot.title),
           h('span',{role:'status'},scene.value?'收起地图':clicked.value?'正在打开地图 · 点击取消':'展开地图')])
       ]),shot&&h('small','保存时的预览 · 展开查看当前数据')
     ]);
     return [h('span',{hidden:true,ref:anchor}),target.value?h(Teleport,{to:target.value},[card]):card,
       clicked.value&&h(Teleport,{to:anchor.value.closest('.chora-content')},[
         scene.value?h(ReadingMap,{scene:scene.value,close:collapse,editor:edit}):h('section',{class:'chora-opening-cover'},[
           h('div',[h('strong',{role:'status'},enlarged.value?'保存时的预览 · 正在加载最新数据…':'正在核对地图数据与访问权限…'),
             h('button',{type:'button',onClick:collapse},'收起地图')]),
           enlarged.value&&h('img',{src:enlarged.value,alt:'保存时的应用预览'})
         ])
       ])];
   };
 }});
 return {entryCard,read};
}
