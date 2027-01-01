import {healthView} from './health-view.mjs';
import {exploreCard} from './explore-card.mjs';
import {chatTiles} from './chat-tiles.mjs';
import {commandThreads} from './turn-thread.mjs';
import {historyPosition} from './history-position.mjs';
import {recoverMaps,sessionPurpose} from './history-maps.mjs';
import {MobileView} from './mobile-view.mjs';
import {markRaw,h,nextTick,onBeforeUnmount,ref,shallowRef,watch} from 'vue';
import {Composer} from '../../src/multi/page.mjs';
import {previewOrder} from '../../src/multi/layer-order.mjs';
import {restoreChart} from '../../src/multi/chart-turn.mjs';
import {fingerprint} from '../../portable/command-preview.mjs';
import {identity,portablePlan} from '../../portable/protocol.mjs';
import {bindSnapshot,readSnapshot,readHistoricalSnapshot} from '../../portable/snapshot.mjs';
import {AnalysisView} from '../../portable/analysis-view.mjs';
import {comparisonStrip} from '../../portable/board-view.mjs';

import {ConversationScreenshot,screenshotTimeout} from './conversation-screenshot.mjs';
import {conversationImageStore} from './conversation-image-store.mjs';
import {syncedConversationImages} from './conversation-image-sync.mjs';

export function conversationPreview(expose,transport,applicationFiles,editorStyle,registry,appId,notify){
  const source=shallowRef(null),snapshot=shallowRef(null),issue=ref('');
  const capture=shallowRef(null),anchor=ref(null);
  const lifecycle=new AbortController();
  let account;
  const owner=()=>account??=identity(transport(AbortSignal.any([lifecycle.signal,AbortSignal.timeout(10000)])))
    .catch(error=>{account=null;throw error});
  const local=conversationImageStore(owner);
  const reported=new Set();
  const images=syncedConversationImages(local,applicationFiles,(stage,error)=>{
    if(reported.has(stage)||lifecycle.signal.aborted)return;
    reported.add(stage);
    console.warn('会话地图缩略图服务端'+stage+'失败。',error.status??error.code??error.name);
  });
  watch(source,async (request,_,onCleanup)=>{
    snapshot.value=null;issue.value='';
    if(!request)return;
    const {ref:value,round}=request;
    const controller=new AbortController();
    onCleanup(()=>controller.abort());
    try{
      const api=transport(controller.signal);
      const result=value.startsWith('html:')?await readHistoricalSnapshot(api,value.slice(5)):await readSnapshot(api,value);
      if(controller.signal.aborted)return;
      if(!round){snapshot.value={...result,plan:previewOrder(result.plan)};return}
      const {turnFilter,...config}=round.plan;
      const plan=portablePlan(config);
      const data=bindSnapshot(result,plan);
      if(await fingerprint(data)!==round.digest)throw Error('当轮数据不一致');
      const baseRegistry=await registry(api).catch(()=>({items:[],defaultId:'planet',unavailable:true}));
      if(!controller.signal.aborted)snapshot.value={plan,data,baseRegistry,turnFilter,round:true};
    }catch{
      if(!controller.signal.aborted)issue.value=round?'当前来源、权限或数据已变化，无法还原这一轮。':'无法读取原轮次地图。请关闭浮窗后从原入口打开。';
    }
  },{flush:'sync'});
  async function render(ref,signal,override){
      signal.throwIfAborted();
      const historical=ref.startsWith('html:');
      const snapshot=override??(historical?await readHistoricalSnapshot(transport(signal),ref.slice(5)):
        await readSnapshot(transport(signal),ref));
      const stop=AbortSignal.any([signal,lifecycle.signal,AbortSignal.timeout(screenshotTimeout)]);
      stop.throwIfAborted();
      let job;
      const cancel=()=>job.reject(stop.reason);
      let image;
      try{
        image=await new Promise((resolve,reject)=>{
          job={editorStyle,target:anchor.value?.closest('.chora-home')?.parentElement,snapshot:override??{...snapshot,plan:previewOrder(snapshot.plan)},signal:stop,resolve,reject};
          stop.addEventListener('abort',cancel,{once:true});
          capture.value=job;
        });
      }finally{
        stop.removeEventListener('abort',cancel);
        capture.value=null;
        await nextTick();
      }
      const preview={ref,title:snapshot.plan.title,image,layoutVersion:3};
      if(!historical&&!override)await images.put(preview,AbortSignal.any([signal,lifecycle.signal]));
      return preview;
    }
  // Both cached and newly resolved cards share one offscreen Composer.
  let tail=Promise.resolve();
  const pending=new Map();
  function enqueue(ref,signal){
    if(pending.has(ref))return pending.get(ref);
    const job=tail.then(()=>render(ref,AbortSignal.any([signal,lifecycle.signal]))).finally(()=>pending.delete(ref));
    tail=job.catch(()=>undefined);
    pending.set(ref,job);
    return job;
  }
  expose({
    mobileView:markRaw(MobileView),
    taskHealth:healthView(transport,applicationFiles,notify),
    exploreCard:exploreCard(transport,lifecycle.signal,editorStyle,applicationFiles,appId,images),
    async saveChatTiles(event,agent){
      const stop=AbortSignal.any([lifecycle.signal,AbortSignal.timeout(120000)]);
      return chatTiles(transport(stop),applicationFiles,appId,agent,event,stop);
    },
    commandTurns:commandThreads(transport,lifecycle.signal,(ref,signal,snapshot)=>{
      const job=tail.then(()=>render(ref,signal,snapshot));
      tail=job.catch(()=>undefined);
      return job;
    },{
      get:(session,stepId,digest)=>images.getRound(session,stepId,digest),
      put:(preview,signal)=>images.putRound(preview,signal)
    }),
    show(value){source.value=value?{ref:value}:null},
    showRound(ref,plan,digest){source.value={ref,round:{plan,digest}}},
    async historyPosition(app,agent){
      const actor=await owner();
      lifecycle.signal.throwIfAborted();
      return historyPosition(window.localStorage,actor,app,agent);
    },
    sessionPurpose(session,agent,signal,draftRuns){
      const stop=AbortSignal.any([signal,lifecycle.signal,AbortSignal.timeout(12000)]);
      return sessionPurpose(transport(stop),session,agent,stop,draftRuns);
    },
    historyMaps(session,agent,paths,signal,verified){
      const stop=AbortSignal.any([signal,lifecycle.signal]);
      return recoverMaps(transport(stop),session,agent,paths,stop,applicationFiles,undefined,verified);
    },
    async savedThumbnail(session,run,candidate){
      if(candidate.ref?.startsWith('html:'))return null;
      const saved=await images.get(session,run,candidate);
      if(!saved||saved.layoutVersion>=3)return saved;
      try{return await enqueue(saved.ref,lifecycle.signal)}
      catch(error){
        if(lifecycle.signal.aborted||[401,403].includes(error.status))return null;
        console.warn('会话预览更新失败，保留原图。',error.name);
        return saved;
      }
    },
    clearThumbnails(session){return images.clearSession(session)},
    thumbnail:enqueue
  });
  onBeforeUnmount(()=>{lifecycle.abort();images.close();source.value=null});
  return ()=>{
    const item=snapshot.value;
    const screenshot=[h('span',{hidden:true,ref:anchor}),capture.value?h(ConversationScreenshot,{job:capture.value}):null];
    if(!source.value)return [screenshot];
    if(issue.value)return [screenshot,h('p',{class:'ce-note',role:'alert'},issue.value)];
    if(!item)return [screenshot,h('p',{class:'ce-note',role:'status'},'正在读取地图快照…')];
    return [screenshot,h('div',{class:'ce-root ce-map-view'},[
      // Mount toolbar styles before the first layout, even while the library is loading.
      editorStyle?h('style',editorStyle):null,
      h(Composer,{key:source.value.ref,plan:item.plan,reader:async source=>item.data[source.id],
        adapters:{workspace:true,readOnly:true,lockSources:true,externalRefresh:true,
          ...item.round?{baseRegistry:item.baseRegistry,onRoundLoaded:s=>restoreChart(s,item.turnFilter)}:{board:comparisonStrip}}},
      item.round?undefined:{authorTools:({state})=>item.plan.analysisRecipe?
        h(AnalysisView,{recipe:item.plan.analysisRecipe,rows:state.rows.result,api:transport}):null})
    ])];
  };
}
