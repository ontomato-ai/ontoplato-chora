import {autoDisplay} from './conversation-opening.mjs';
import {identity} from '../../portable/current-user.mjs';
import {openingVersion,startDirectory} from './session-draft.mjs';
import {existingImage,currentCover,openingCover} from './opening-cover.mjs';
import {liveInputs} from './live-inputs.mjs';
import {openingTrace} from './opening-trace.mjs';
import {nearbyPreview} from './nearby-preview.mjs';
import {openingReads,openingTransport} from './opening-reads.mjs';
import {warmPublicBase} from './public-basemap.mjs';
import {receiptPages} from './preview-batch.mjs';
import {preloadCameras} from './preview-camera.mjs';
import {openingPlan,verifyOpening} from './preview-opening.mjs';
import {openEditor} from '../../portable/storage.mjs';
import {verifyDesign} from '../../geo-agent/design.mjs';
import {historyRouter} from './history-turn.mjs';
import {toolLabel} from '../../src/multi/tool-icons.mjs';
import {readPreview,savedPreview,warmSlot,transient} from './preview-runtime.mjs';
import {replayDesign,prepareDesign,renderSavedDesign} from './explore-design.mjs';
import {Teleport,defineComponent,h,ref,shallowRef,reactive,computed,onMounted,onBeforeUnmount,nextTick} from 'vue';
import {analysis,planFor} from '../../geo-agent/explore.mjs';
import {ExploreMap} from './explore-map.mjs';
import {scenes} from './explore-scenes.mjs';
import css from './explore.css';

import {authorizedPreview} from './preview-access.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {receipt,previousReceipt,presentationChange,groupingChange} from './design-context.mjs';
async function openReceipt(api,{sessionId,runId},signal,storage,continued=false,artifact,watch,verified){
 const immediate=storage&&!watch&&!verified?.receipt;
 const readVersion=verified?.readVersion??(immediate&&storage.listFiles?startDirectory(storage):undefined);
 const [result,prior,actor]=await Promise.all([verified?.receipt??receipt(api,{sessionId,runId},false,artifact),
   continued?previousReceipt(api,sessionId,runId,continued):undefined,immediate?identity(api):undefined]);
 verified={...verified,readVersion,actor};
 const build=reader=>renderReceipt(reader,{sessionId,runId},signal,storage,result,prior,verified?.readVersion,verified?.early,verified?.actor);
 if(!watch||result.version!==3||!result.facts?.live||result.continuationOf&&!prior)return build(api);
 return liveInputs(api,signal,watch,[result,prior],build);
}
async function renderReceipt(api,{sessionId,runId},signal,storage,result,prior,readVersion,early,actor){
 const {version,config,facts,question,f,continuationOf,grouping}=result;
 const batch=version===3&&continuationOf?receiptPages(api,signal):null;
 try{
 api=batch?.request??api;
 const parent=()=>prior??previousReceipt(api,sessionId,runId);
 const patch=typeof grouping==='boolean';
 const inherited=patch?await groupingChange(api,sessionId,runId,grouping,question,signal,prior):
   continuationOf&&await presentationChange(api,sessionId,runId,config,question,signal,prior);
 batch?.next();
 if(patch&&(!continuationOf||!sameConfig(config,inherited.config)))throw Error('聚合调整与已保存内容不一致');
 if(continuationOf&&(!inherited||inherited.continuationOf!==continuationOf||!patch&&version!==3))throw Error('无法核对前一轮来源');
 if(version===2||version===3){
   const ref=[sessionId,runId,f.path.slice('outputs/chora-explore-'.length).slice(0,12),f.sha256].join('.');
   return {...await replayDesign(api,config,inherited?.question??question,facts,signal,version,{files:storage,ref,parent,readVersion,early,actor}),ref};
 }
 const plan=planFor(question,config);
 const data=await analysis(api,plan);
 if(version!==1||JSON.stringify(data.facts)!==JSON.stringify(facts))throw Error('来源已变化');
 return {...data,plan};
 }finally{batch?.clear()}
}
export function exploreCard(transport,lifecycle,style,files,appId,images){
 const router=historyRouter(),slot=warmSlot(),opened=new Set(),mountedAt=Date.now();
 // A virtualized message can be remounted when the chat column narrows.
 // Carry only a short-lived click intent, never an image, plan or grant.
 let pendingOpen;

 return defineComponent({name:'ExploreCard',props:['message','startExpanded','early','placeholder','historyOnly','resetPreview'],setup(props){
   const initialShot=shallowRef(props.placeholder);
   const turn=()=>JSON.stringify([props.message.sessionId,props.message.runId]);
   let activeTrace,deadline,leaveTimer,resumed=false;
   const visible=ref(false),host=shallowRef(),loading=ref(false),data=shallowRef(),issue=ref('');
   const state=reactive({});
   const card=ref(),anchor=ref(),target=shallowRef();
   const cover=shallowRef(),opening=shallowRef(),transition=shallowRef();
   const image=ref(''),mounted=ref(false),prepared=shallowRef(),note=ref(''),warning=ref('');
   const cardWidth=ref(0),boardWidth=ref(0),boardHeight=ref(0);
   let liveFrame=false,resize,key,attempt=0,expire,retry,painted=false;
   const release=()=>{
     slot.drop(release);
     if(!visible.value){
       mounted.value=false;
       if(!image.value)note.value='点击加载应用';
     }
   };
   function park(){
     slot.claim(release);mounted.value=true;
     clearTimeout(expire);
     expire=setTimeout(release,30000);
   }
   function capture(url,interactive=false){
     // A live globe frame belongs to this authorized view, never to another user's saved cover.
     if(interactive){
       if(visible.value&&prepared.value&&!prepared.value.local&&url&&!document.hidden){
         image.value=url;note.value='本次查看的三维画面';liveFrame=true;
       }
       return;
     }
     if(!prepared.value||painted||prepared.value.local)return;
     if(!url){note.value='预览未就绪，点击打开应用';return}
     painted=true;image.value=url;note.value='';
     performance.mark('chora:preview-ready');
     if(key&&images)void images.putRound({...key,layoutVersion:1,image:url},controller.signal)
       .catch(()=>{note.value='预览仅本页可用'});
   }
   function retryNow(){clear();void load(true)}
   const services={transport,files,close:()=>{clear();preview()},requestClose,guard:null,appId,reload:()=>{guard.local=null;retryNow()},capture,
     hasImage:()=>!!image.value,
     saved(){image.value='';painted=true;note.value='已保存，收起后显示新预览'}};
   let warmed;
   function warmCamera(){
     const hit=cover.value,layout=openingPlan(hit);
     if(!layout)return;
     const idle=window.requestIdleCallback?.bind(window)??window.setTimeout.bind(window);
     idle(()=>{
       if(cover.value!==hit||visible.value||document.hidden||warmed?.digest===hit.key.digest)return;
       void warmPublicBase(layout.plan.maps);
       if(!layout.plan.maps.some(m=>!m.center))return;
       warmed={digest:hit.key.digest,open:preloadCameras(files,hit.key,layout.plan.maps)};
     });
   }
   function display(hit,signal){
     if(signal.aborted||!hit?.image||painted)return;
     image.value=hit.image;painted=true;note.value='';
     performance.mark('chora:saved-preview');
   }
   async function prepare(item,signal,fromCover,verifyMissing){
     const result=await prepareDesign(item,services,signal);
     signal.throwIfAborted();
     const hit=await savedPreview(result,fromCover?existingImage(transition.value):images);
     signal.throwIfAborted();
     prepared.value=result;key=hit.key;
     // Do not recapture or fetch a different image when preview access is unavailable.
     // A missing file can be filled on an explicit open only after a new
     // authorization for the exact revision produced by the live reader.
     if(verifyMissing&&!hit.image){
       const checked=await verifyMissing(hit.key.digest).catch(()=>null);
       signal.throwIfAborted();
       if(checked?.image&&checked.key.digest===hit.key.digest)hit.image=checked.image;
       if(checked?.pending)fromCover=false;
     }
     if(fromCover&&!hit.image){
       painted=true;
       note.value='';
     }
     display(hit,signal);
     if(image.value)note.value='';
     if(visible.value)mounted.value=true;
     else if(!image.value)park();
   }
   let tick,timer,controller,observer,nearby,checking=false,inView=false,inRange=false;
   const adjacent=nearbyPreview(signal=>{
     const api=transport(AbortSignal.any([signal,lifecycle,AbortSignal.timeout(12000)]));
     return authorizedPreview(api,props.message,files,appId,images);
   });
   function preview(){
     if(inView&&!visible.value&&!document.hidden&&!cover.value&&!loading.value&&!data.value&&!issue.value)load(false);
   }
   const guard={};services.guard=guard;
   let unregister,topics=[];
   function edit(text){
     const result=guard.receive?.(text);
     if(!result)guard.explain?.('已定位到该地图，请单独说明需要修改的内容。');
     return result||true;
   }
   function requestClose(){
     if(guard.keep?.())return false;
     close();return true;
   }
   function otherMap(event){if(visible.value&&!requestClose())event.preventDefault()}
   onMounted(async()=>{
     host.value=anchor.value.closest('.chora-content');
     host.value?.addEventListener('chora-open-explore',otherMap);
     target.value=anchor.value.closest('.response')?.querySelector('.response-text');
     await nextTick();
     if(!card.value||lifecycle.aborted)return;
     resize=new ResizeObserver(()=>{
       if(!card.value||!host.value)return;
       const width=host.value.clientWidth;
       const chat=parseFloat(getComputedStyle(host.value).getPropertyValue('--chat-size'))||380;
       const next=width<=760?width:width-Math.min(width*.37,chat);
       if(!visible.value&&boardWidth.value&&Math.abs(boardWidth.value-next)>1&&prepared.value){
         clear();preview();
       }
       boardWidth.value=next;boardHeight.value=host.value.clientHeight;
       cardWidth.value=card.value.clientWidth;
     });
     resize.observe(host.value);resize.observe(card.value);
     if(!props.startExpanded&&!opened.has(turn())&&!document.hidden){
       let fresh=false;
       try{
         const signal=AbortSignal.any([lifecycle,AbortSignal.timeout(5000)]);
         fresh=await autoDisplay(transport(signal),props.message,props.historyOnly,mountedAt);
       }
       catch{if(!lifecycle.aborted)note.value='请展开地图核验本轮结果'}
       if(lifecycle.aborted||!card.value)return;
       if(fresh&&!document.hidden&&!opened.has(turn())){
         opened.add(turn());
         if(!visible.value&&!loading.value)void load(true);
       }
     }
     if(files&&images){
       nearby=new IntersectionObserver(entries=>{
         const entry=entries.at(-1);
         inRange=entry.isIntersecting;
         if(!inRange){
           adjacent.cancel();
           if(!inView&&!visible.value)clear();
           return;
         }
         // A preceding thumbnail can move the next card below the viewport.
         // Only authorize a saved image here, never load rows for a nearby card.
         if(!inView&&!document.hidden&&!guard.local&&!visible.value&&!loading.value&&!cover.value&&!data.value&&!issue.value){
           adjacent.approach();
           void load(false);
         }
       },{rootMargin:'520px 0px',scrollMargin:'520px 0px'});
       nearby.observe(card.value);
     }
     observer=new IntersectionObserver(entries=>{
       clearTimeout(leaveTimer);
       const entry=entries.at(-1);
       const leaving=inView;
       inView=entry.isIntersecting;
       if(leaving&&!inView&&!visible.value)leaveTimer=setTimeout(()=>{if(!inView&&!visible.value&&(!inRange||(!cover.value&&!loading.value)))clear()},250);
       else preview();
     });
     unregister=router.register(card.value,{session:props.message.sessionId,close:requestClose,edit,topics:()=>topics,
       open:request=>void load(true,request)});
     observer.observe(card.value);
     if(props.startExpanded&&!document.hidden){initialShot.value=null;void load(true,undefined,props.early);return}
     if(pendingOpen?.host===host.value&&pendingOpen.turn===turn()&&pendingOpen.until>performance.now()&&!document.hidden){
       pendingOpen=undefined;resumed=true;void load(true);
     }
   });
   function clear(keepPending=false){
     activeTrace?.finish('取消');activeTrace=null;
     clearTimeout(deadline);clearTimeout(leaveTimer);
     if(!keepPending)adjacent.cancel();
     slot.drop(release);clearTimeout(expire);clearTimeout(retry);
     liveFrame=false;image.value='';painted=false;note.value='';warning.value='';mounted.value=false;prepared.value=null;key=null;cover.value=null;opening.value=null;transition.value=null;warmed=null;
     delete guard.follow;visible.value=false;controller?.abort();clearInterval(tick);clearInterval(timer);data.value=null;
     loading.value=false;state.running=false;
   }
   function close(){
     if(props.resetPreview&&!document.hidden){clear();props.resetPreview();return}
     if(loading.value){clear();preview();return}
     visible.value=false;clearInterval(tick);state.running=false;
     if(document.hidden)clear();
     else if(liveFrame&&image.value){
       // Release WebGL immediately. Retain the frame only while the normal permission check is active.
       mounted.value=false;prepared.value=null;
     }else if(prepared.value){clear();preview()}
     else if(observer&&card.value){
       // Recheck intersection after restoring the chat width.
       observer.unobserve(card.value);
       nextTick(()=>{if(card.value&&!lifecycle.aborted)observer.observe(card.value)});
     }
   }
   let resume=false;
   function visibility(){
     if(document.hidden){
       initialShot.value=null;resume=visible.value;
       guard.local=guard.stash?.();
       close();
     }else if(resume){resume=false;void load()}
     else preview();
   }
   function play(count){
     clearInterval(tick);
     if(state.running||!count){state.running=false;return}
     state.locate=0;
     if(state.frame>=count-1)state.frame=0;
     state.running=true;
     tick=setInterval(()=>{
       if(!state.running||state.frame>=count-1){clearInterval(tick);state.running=false;return}
       state.frame++;
     },850);
   }
   async function load(expand=true,request,early){
     if(expand&&!host.value){issue.value='地图区域未就绪，请重新打开会话。';return}
     if(expand&&!host.value.dispatchEvent(new Event('chora-open-explore',{cancelable:true})))return;
     if(expand){opened.add(turn());initialShot.value=null;pendingOpen=undefined}
     const hint=early?.hint?.();
     const cached=expand&&!guard.local&&!request?cover.value??hint:null;
     const layout=openingPlan(cached);
     const readyCamera=layout&&warmed?.digest===cached.key.digest?warmed.open:null;
     const firstCover=!expand&&images&&files&&!guard.local;
     clear(firstCover);
     const trace=activeTrace=expand?openingTrace():null;
     trace?.mark('并行核验');
     issue.value='';loading.value=true;visible.value=expand;
     controller=new AbortController();
     const signal=AbortSignal.any([lifecycle,controller.signal]);
     const foreground=trace&&openingTransport(transport,signal,trace);
     if(expand)deadline=setTimeout(()=>{
       if(signal.aborted||!loading.value)return;
       trace.finish('等待超时');
       clear();
       if(!request&&!guard.local&&attempt++===0&&!document.hidden){
         issue.value='加载较慢，正在重新核对权限和数据…';
         void load(true);
       }else issue.value='读取超时，点击重新打开。';
     },!request&&!guard.local&&attempt===0?4500:12000);
     const read=async (storage,scope,watch,verified)=>{
       const start=performance.now();
       const connection=transport(AbortSignal.any([signal,AbortSignal.timeout(30000)]));
       const result=await readPreview(scope?.request??foreground??connection,api=>openReceipt(api,props.message,signal,storage,(scope||watch)&&cached?.continued,(scope||watch)&&cached?.artifact,watch,verified??(early?{early}:undefined)));
       performance.measure('chora:receipt',{start});
       return result;
     };
     async function readCover(expected){
       const api=transport(AbortSignal.any([signal,AbortSignal.timeout(12000)]));
       return authorizedPreview(api,props.message,files,appId,images,{pendingDigest:expected??(prepared.value&&!cover.value?key?.digest:undefined)});
     }
     function watchCover(){
       timer=setInterval(async()=>{
         if(checking||signal.aborted)return;
         checking=true;
         try{
           const hit=await readCover();
           if(signal.aborted)return;
           if(hit?.pending){
             if(!mounted.value&&!image.value)note.value='预览未就绪，点击打开应用';
             return;
           }
           if(!hit){clear();issue.value='预览版本已变更，点击重新加载。';return}
           if(prepared.value){
             if(hit.deferred||hit.key.digest!==key?.digest){clear();preview();return}
             if(!visible.value)release();
           }
           if(warmed?.digest!==hit.key?.digest)warmed=null;
           cover.value=hit;image.value=hit.image??'';topics=hit.topics??[];
         }catch{
           if(!signal.aborted){clear();issue.value='无法确认预览访问权限，请重新加载。'}
         }finally{checking=false}
       },15000);
     }
     try{
       if(firstCover){
         const hit=await adjacent.consume(signal);
         initialShot.value=null;
         if(signal.aborted)return;
         if(hit){
           cover.value=hit;topics=hit.topics??[];
           display(hit,signal);loading.value=false;
           watchCover();return;
         }
         if(props.historyOnly||props.placeholder){cover.value={deferred:true,missing:true};loading.value=false;return}
         if(!inView){loading.value=false;return}
       }
       const requestEditor=(path,options)=>transport(AbortSignal.any([signal,AbortSignal.timeout(30000)]))(path,options);
       const editorApi=foreground??requestEditor;
       const fresh=cached?.image&&!cached.deferred&&!cached.draft&&cached.key?.digest&&cached.ref&&cached.owner;
       const scope=layout||fresh?openingReads(editorApi,cached,signal,appId):null;
       const verified=scope&&{early,receipt:receipt(scope.request,props.message,false,cached.artifact),
         readVersion:openingVersion(files,cached),fresh:editorApi};
       // Never block the live path on an optional image or carry it across opens.
       if(scope&&!hint)void authorizedPreview(scope.request,props.message,files,appId,existingImage(cached),verified).then(hit=>{
           if(!signal.aborted&&loading.value&&visible.value&&!document.hidden){
             transition.value=currentCover(cached,hit,signal);
           }
         }).catch(()=>{if(!signal.aborted&&!trace?.closed())trace?.mark('跳过过渡图')});
       const preopen=async()=>{
         if(!layout)return;
         const [user,cameras]=await Promise.all([scope.start(),
           (readyCamera??preloadCameras(files,cached.key,layout.plan.maps))(signal,text=>{if(!signal.aborted)warning.value=text})]);
         layout.cameras=cameras;
         signal.throwIfAborted();
         if(!sameConfig(user,cached.owner))throw Error('当前账号已变化');
         opening.value=layout;

       };
       const resolve=async()=>{
         const [,,item]=await Promise.all([scope?.prime(!!layout),preopen(),read(files,scope,undefined,verified)]);
         // The editor now consumes the post-row build permission check.
         trace?.mark('草稿核验');
         const editor=layout&&await openEditor(scope.request,cached.ref,layout.plan,{workspace:true,workspaceApp:appId});
         return [item,editor];
       };
       let item;
       try{
         const result=await resolve();
         item=result[0];
         const editor=result[1];
         if(fresh&&item.context){
           if(!sameConfig(item.owner,cached.owner)||item.ref!==cached.ref)throw Error('预览来源已变化');
           item.context.openingAPI=scope.request;
         }
         if(editor){
           if(!item.context?.build||item.context.prior)throw Error('草稿权限已变化');
           item.context.editor=verifyOpening(cached,item,editor);
         }
         if(signal.aborted)return;
         if(item.rows)Object.assign(state,{a:'',b:'',id:'',page:0,q:'',name:'',grade:'',wind:0,locate:0,frame:item.rows.length-1,sort:'减少最多',max:Infinity,
           inside:false,radius:item.plan.radius,goal:'total',min:0,metric:'pop',zoom:0,detail:false,km:0,filter:''});
         if(request&&item.config)guard.follow=request;
         topics=[item.question,item.plan.title,...(item.facts?.summary??[]).flatMap(s=>[s.related,s.via,...(s.path??[])]),...(item.plan.sources??[]).map(s=>s.name)].filter(s=>typeof s==='string');
         if(item.config){
           if(!image.value&&!cached)note.value='正在生成应用预览';
           const start=performance.now();
           trace?.mark('组装');
           if(trace&&item.context)item.context.foreground=foreground;
           // History opens without a verified cover must not pull an old
           // screenshot by owner key alone, including after a role change.
           const verifyMissing=cached?.missing||(!cached&&!early&&props.historyOnly&&!props.resetPreview);
           await prepare(item,signal,!!cached||!!props.historyOnly||!!props.resetPreview,verifyMissing?readCover:null);
           delete item.context;
           if(signal.aborted)return;
           performance.measure('chora:draft',{start});
         }
       }finally{scope?.close()}
       trace?.mark('挂载');
       attempt=0;
       clearTimeout(deadline);resumed=false;data.value=item;loading.value=false;opening.value=null;
       await nextTick();
       if(signal.aborted)return;
       if(trace)requestAnimationFrame(()=>{
         if(signal.aborted)return;
         transition.value=null;
         trace.finish(host.value?.querySelector('.xp-board')?'已挂载':'未挂载');
       });
       if(!expand&&item.config&&images&&files){
         watchCover();return;
       }
       const baseline=item.facts?.live?null:JSON.stringify(item);
       const live=baseline===null?{owner:item.owner}:null;
       let previous=item.facts,failures=0;
       timer=setInterval(async()=>{
         if(checking||signal.aborted)return;
         checking=true;
         try{
           const next=await read(undefined,undefined,live);
           if(signal.aborted)return;
           if(live&&next.unchanged){
             performance.mark('chora:live-unchanged');
           }else if(baseline!==null){
             if(JSON.stringify(next)!==baseline)throw Error('变化');
           }else{
             if(next.ref!==item.ref||JSON.stringify(next.owner)!==JSON.stringify(item.owner))throw Error('身份变化');
             verifyDesign(previous,next.facts,3);
             performance.mark('chora:live-rebuilt');
             if(next.facts.live.stamp!==previous.live.stamp){
               guard.refreshLive?.(next);
               data.value=next;
               if(prepared.value){
                 prepared.value={...prepared.value,data:next.data,facts:next.facts};
               }
               previous=next.facts;
             }
           }
           if(!signal.aborted){
             if(liveFrame&&!visible.value&&!inView){clear();return}
             await guard.verify?.();
             failures=0;warning.value='';
           }
         }
         catch(error){
           if(signal.aborted)return;
           if(live)live.verified=null;
           if(transient(error)&&failures++===0){
             warning.value='连接暂时异常，正在重试，当前显示上次核验结果';return;
           }
           if(!signal.aborted){topics=[];close();clear();issue.value='权限、连接或来源已变化，专题已隐藏，请重新核对。'}}
         finally{checking=false}
       },15000);
     }catch(error){
       if(signal.aborted)return;
       trace?.finish('失败',error);
       const reopen=visible.value;
       topics=[];clear();
       if(transient(error)&&attempt++===0){
         issue.value='网络异常，正在重试…';
         retry=setTimeout(()=>{if(!document.hidden&&(inView||reopen||inRange))void load(reopen,request);else issue.value=""},800);
       }else issue.value=error?.status===403?'当前无查看权限，请核对授权':'无法核实本轮专题、来源或权限，点击重新加载。';
     }
   }
   document.addEventListener('visibilitychange',visibility);
   onBeforeUnmount(()=>{
     activeTrace?.finish('组件卸载');
     if(!resumed&&visible.value&&loading.value&&!guard.local&&!guard.follow&&!lifecycle.aborted&&!document.hidden){
       const intent=pendingOpen={host:host.value,turn:turn(),until:performance.now()+1800};
       setTimeout(()=>{if(pendingOpen===intent)pendingOpen=undefined},1800);
     }
     unregister?.();host.value?.removeEventListener('chora-open-explore',otherMap);observer?.disconnect();nearby?.disconnect();resize?.disconnect();document.removeEventListener('visibilitychange',visibility);clear()});
   const view=computed(()=>data.value?.rows&&scenes[data.value.plan.mode](data.value,state,play));

   return ()=>{
     const scene=view.value,custom=data.value?.config;
     const ready=!!(scene||custom);
     const width=boardWidth.value,height=boardHeight.value;
     const scale=width&&height?Math.min(1,Math.max(0,cardWidth.value-2)/width,window.innerHeight*.54/height):0;
     const inline=!!(custom&&mounted.value&&!visible.value&&!image.value&&scale&&card.value&&!note.value.startsWith('预览未就绪'));
     const placeholder=!visible.value&&!issue.value&&!cover.value&&!data.value&&props.placeholder&&initialShot.value;
     const caption=placeholder?'展开地图':cover.value?.deferred?'展开地图 · 重新核验数据':image.value?'展开地图':loading.value?'正在加载地图预览 · 展开地图':issue.value?'重新加载地图预览':'加载地图预览';
     const preview=h('div',{ref:card,class:'xp-card'},[
       h('button',{class:['xp-open','chora-map-card'],type:'button','aria-expanded':visible.value,
         'aria-label':visible.value?'收起地图':ready?'展开地图：'+data.value.plan.title:caption,
         onClick:()=>{
           if(visible.value)return requestClose();
           if(!loading.value||!host.value||!prepared.value){attempt=0;return load()}
           if(!host.value.dispatchEvent(new Event('chora-open-explore',{cancelable:true})))return;
           visible.value=true;
         }},[
         (image.value||(!visible.value&&(ready||loading.value||(!issue.value&&!cover.value?.deferred))))&&h('span',{class:'xp-thumb',inert:true,'aria-hidden':'true'},[
           placeholder?h('img',{src:placeholder.image,alt:'',class:'xp-shot'}):(image.value||custom||loading.value||!ready)?(image.value?h('img',{src:image.value,alt:'',class:'xp-shot',onLoad:warmCamera}):
             h('span',{class:'xp-skeleton',style:inline?{height:height*scale+'px',minHeight:0}:null},inline?'':note.value||'正在核对来源和草稿权限')):ready&&h(ExploreMap,{scene:view.value,pick:()=>{},zoom:()=>{},preview:true})]),
         h('span',{class:'chora-map-card-caption'},[
           placeholder?h('strong',placeholder.title):cover.value?.title?h('strong',cover.value.title):ready&&h('strong',data.value.plan.title),
           h('span',ready?toolLabel('view',visible.value?'收起地图':'展开地图'):caption)
         ])
       ]),issue.value&&h('span',{role:'alert'},issue.value),
       data.value?.continued&&h('small','按上一轮的实时来源重绘，显示当前数据'),(image.value||placeholder)&&h('small',note.value||'保存时的预览 · 展开查看当前数据'),warning.value&&h('small',{role:'status'},warning.value)
     ]);
     return [h('span',{hidden:true,ref:anchor}),h('style',css),
       target.value?h(Teleport,{to:target.value},[preview]):preview,
       (visible.value||mounted.value)&&host.value&&h(Teleport,{to:inline?card.value:host.value},[
         h('section',{class:[visible.value?'xp-board':'xp-warm','chora-canvas',(custom||opening.value)&&'xp-custom'],
           inert:!visible.value,'aria-hidden':!visible.value,
           style:visible.value?null:{width:width+'px',height:height+'px',
             ...inline&&{left:(cardWidth.value-width*scale)/2+'px',transform:'scale('+scale+')'}}, 'aria-label':'会话交互地图',
           onChoraTurn:e=>{
             if(!custom||!visible.value||loading.value||!guard.receive)return;
             const result=router.route(host.value,card.value,e.detail.text)??guard.receive(e.detail.text);
             if(result){e.preventDefault();e.detail.notice=result===true?'':result}
           },
           onKeydown:e=>{if(e.key==='Escape'&&!e.defaultPrevented){if(requestClose())card.value?.querySelector('button')?.focus()}}},[
           h('div',{class:'xp-view',inert:!!transition.value},[
             h('div',{class:'xp-head'},[h('strong',custom&&!loading.value?'会话地图':data.value?.plan.title||'会话地图'),
               h('button',{type:'button',onClick:close,'aria-label':'收起地图'},'收起地图')]),
             warning.value?h('small',{role:'status'},warning.value):null,
             opening.value?renderSavedDesign(opening.value,style,services):loading.value?h('div',{class:'xp-loading',role:'status'},'正在核对地图数据与访问权限…'):
             custom?renderSavedDesign(prepared.value,style,visible.value?{...services,interactive:true}:services):scene&&[
           h('div',{class:'xp-tools'},scene.tools),
           h('div',{class:'xp-stats'},scene.stats.map(([k,v])=>h('span',[k,h('b',v)]))),
           h('div',{class:'xp-main'},[visible.value&&h(ExploreMap,{scene,pick:scene.pick,zoom:n=>state.zoom=n}),h('div',{class:'xp-side'},scene.side)]),
           h('div',{class:'xp-foot'},scene.foot)
             ]
           ]),transition.value&&openingCover(transition.value.image,close)
         ])
       ])];
   };
 }});
}
