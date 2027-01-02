const mapPaths=['__MAP_PATH__','__EDITOR_PATH__'];
import {commandHistory} from './command-rounds.mjs';
import {guardMapDirectory} from './reference-guard.mjs';
import {roundParallel,saveRound,roundIndex,restoreRounds,replayRound,removeRounds} from './snapshot-store.mjs';
import {provide,ref,computed,watch,nextTick,onMounted,onBeforeUnmount,defineComponent,h,shallowRef,Teleport} from 'vue';
import {mountPanel,usePanelOperation,usePanelContext,appIcon} from '@ontomato/sdk/panel';
import {metricTitle} from '../../src/metric-title.mjs';
import {localLayout,isolatedOrigin,businessContinuation,hiddenVerificationTurn,analysisHistoryView,displayPlacement,requestsNewMap,workspaceReturn,frameMessage,questionFrames,historicalPairs,pairReceipt,pairFacts,changeFacts,pointFacts,pointMeanDifference,pointReport,layerStatistics,interruptionText,mentionedPoints,pointUnits,analysisPath,editorQuestion,historyPrompt,editLinkPath,readEditLink,bindEditLink,editRequest,editingReply,targetQuestion,targetReply,acceptedDesign,canvasDesignRequest,designQuestion,designHistoryRuns,mapFullscreen,standaloneMap,initialView,chatSize,cardReference,mapResults,mapLink,messageMapCandidate,cleanEditor,historyRun,selectedLayers,mapContext,questionTab,gridFormula,gridAnswerCheck,zoneRows,zoneQuestion,quickGridAnswer} from './result.mjs';

import {layoutMarker,pendingLayouts,dropLayout,continuationLink,reserveQuestion,reconcileSessions,hasSessionFile,saveDraftAnalysis,draftIndex,operationIndex} from './session-sync.mjs';
import {layoutHistorySafe,sessionDirectory,questionIssue} from './sessions.mjs';
import {conversationCards,clarificationRows} from './conversation-card.mjs';

import {firstPath,readFirst,writeFirst,rememberFirstScheme,selectFirstScheme,attachFirstDraft} from './first-record.mjs';

// The shared editor still labels its layout options as model suggestions.
function layoutLabels(root,previous,cleanup){
  if(!root)return;
  const old='AI 优化布局',title='智能布局',adjust='已按可用空间调整模型建议';
  const selector='.mx-head button[title="AI 优化布局"],.ce-layout-choice,.ce-layout-choice h2,.fb-review>header strong,.fb-review .ft-choice strong,.fb-review>.fb-lines span';
  function label(el){
    for(const attr of ['title','aria-label'])
      if(el.getAttribute(attr)===old)el.setAttribute(attr,title);
    for(const node of el.childNodes){
      if(node.nodeType!==3)continue;
      const text=node.data;
      if(text===old)node.data=title;
      else if(text==='AI 布局建议')node.data='布局建议';
      else if(text.startsWith(adjust))node.data=text.replace(adjust,'已根据可用空间自动调整布局');
    }
  }
  function scan(el){
    if(el.matches(selector))label(el);
    el.querySelectorAll(selector).forEach(label);
  }
  scan(root);
  const observer=new MutationObserver(records=>{
    for(const {target,addedNodes} of records){
      const el=target.nodeType===3?target.parentElement:target;
      if(el?.matches(selector))label(el);
      for(const node of addedNodes)if(node.nodeType===1)scan(node);
    }
  });
  observer.observe(root,{childList:true,subtree:true,characterData:true});
  cleanup(()=>observer.disconnect());
}

await mountPanel({
  components:{'conversation-map-card':conversationCards(appIcon)},
  setup(){
    const offline=ref(typeof navigator!=='undefined'&&navigator.onLine===false);
    const readingRounds=ref(false);
    const {instance,notify,applicationFiles}=usePanelContext();
    const data=instance.state.values;
    provide('chora-installation',{panel:'chora-spatial-workbench',manifest:instance.manifest});
    const mode=ref(initialView(data.value.sourceRef)),reading=ref(false);
    const folded=ref(mode.value==='detail'&&!/^draft-/.test(data.value.sourceRef)),rail=ref(true),chat=ref(null),pending=ref([]),notice=ref('');
    const source=computed(()=>data.value.sourceRef);
    const restored=shallowRef(null),legacyEdit=ref(false);
    let editTask;
    const designStatus=ref(''),designProblem=ref(''),designRuns=shallowRef(new Set());
    const exploreRuns=shallowRef(new Set());
    const confirmedExplore=new Set();
    const generatedHere=new Set();
    const historyOnly=message=>!generatedHere.has(message.sessionId+':'+message.runId);
    function recordExplore(event){
      if(!event?.ok||!event.sessionId||event.sessionId!==session.value)return;
      const hit=event.artifacts?.some(f=>f.sessionId===event.sessionId&&f.runId===event.runId&&/^outputs\/chora-explore-[a-f0-9-]{36}\.json$/.test(f.path));
      const key=event.sessionId+':'+event.runId;
      if(!hit||exploreRuns.value.has(key))return;
      confirmedExplore.add(key);
      exploreRuns.value=new Set([...exploreRuns.value,key]);
    }
    function restoreExplore(id,agent,history){
      if(history.session?.id!==id||history.session.agentId!==agent)return;
      const found=new Set();
      for(const {runId,message} of history.messages){
        if(!runId||message?.role!=='toolResult'||!Array.isArray(message.content))continue;
        for(const part of message.content){
          if(typeof part?.text!=='string'||!part.text.includes('ExploreReady'))continue;
          let result;
          try{result=JSON.parse(part.text)}catch{continue}
          if(result?.marker==='ExploreReady'&&result.facts?.hash&&Array.isArray(result.facts.summary))found.add(id+':'+runId);
        }
      }
      for(const key of confirmedExplore){
        if(key.startsWith(id+':'))found.add(key);
        else confirmedExplore.delete(key);
      }
      exploreRuns.value=found;
      const latest=history.latestRun;
      if(latest?.run?.stopReason==='stop')recordExplore({sessionId:id,runId:latest.run.id,ok:true,artifacts:latest.artifacts});
    }

    const designDeadlineMs=120000,designPollMs=2000;
    const designTimeoutText='生成方案超时，未应用方案。请重新生成或使用本地预览。';
    let activeDesign=null,panelClosed=false;
    onBeforeUnmount(()=>{panelClosed=true});
    const recovered=shallowRef([]),indexing=ref(false),recoveryIssue=ref('');
    let lookup;
    const mapMember=ref(null);
    const interruptedRef=!source.value&&/^(live|board)-[a-f0-9]{32}$/.test(data.value.closedSourceRef??'')
      ?data.value.closedSourceRef:'';
    const closedMap=ref(interruptedRef),analysisBlocked=ref(false);
    const accessNotice=ref(interruptedRef?'正在重新检查地图访问权限。':'');
    const historyReader=computed(()=>previewMember.value?.component?.historyMaps??mapMember.value?.component?.historyMaps);
    async function openHistory(ref){
      if(!recovered.value.some(item=>item.ref===ref))return;
      if(ref.startsWith('html:')){
        if(!previewMember.value?.component?.show){recoveryIssue.value='当前账号无法使用原始地图预览。';return}
        showDialog({ref,title:'原始地图 · 只读'},document.activeElement);
        return;
      }
      await open(ref,false,false,true);
      if(source.value!==ref)return;
      mode.value=publishedMap(ref)?'detail':'answer';
      folded.value=detail.value||narrow.value;
    }
    // Keep the map projection mounted for questions and view replay without changing the layout.
    let bindingHistory;
    async function bindHistory(id,ref,manual=false){
      if(session.value!==id||ref.startsWith('html:')||!ready())return false;
      if(!manual&&(source.value||mode.value!=='chat'))return false;
      const binding={id,ref};
      bindingHistory=binding;
      try{
        if(!await change({sourceRef:ref,proposal:null,editorState:null,selectionSummary:null,analysisFocus:null}))return false;
        await nextTick();
        return session.value===id&&source.value===ref;
      }finally{if(bindingHistory===binding)bindingHistory=null}
    }
    function answerMap(items){
      const maps=items.filter(item=>item.ref.startsWith(session.value+'.'));
      if(!maps.length)return null;
      const latest=maps.filter(item=>item.turn===maps[0].turn);
      const cited=latest.filter(item=>item.answer);
      if(cited.length===1)return cited[0];
      const unique=choiceRows(latest,null);
      return unique.length===1&&items.length===latest.length?unique[0]:null;
    }
    async function followAnswer(id,items,results,previous){
      if(mode.value!=='chat'||source.value!==previous||historyGate.value||analysisBlocked.value||
         closedMap.value||switching||choosingMap.value||editTask||activeDesign||!cleanEditor(data.value.editorState))return;
      const target=answerMap(items.filter(item=>results.includes(item.ref)));
      if(target&&target.ref!==previous&&target.ref.startsWith(id+'.')&&await bindHistory(id,target.ref,true))prioritizeView(id,target.ref);
    }
    async function restoreEdit(id,refreshOnly=false,results=[],previous=source.value){
      await nextTick();
      const read=historyReader.value;
      if(!id||session.value!==id||standalone.value||!read||(!refreshOnly&&(source.value||mode.value!=='chat')))return;
      lookup?.abort();
      lookup=new AbortController();
      const {signal}=lookup,agent=data.value.agentId;
      indexing.value=true;
      recoveryIssue.value='';
      try{
        const [binding,history]=await Promise.allSettled([
          readEditLink(applicationFiles,id,agent),read(id,agent,mapPaths,signal,refreshOnly?undefined:takeHistory(id,agent))
        ]);
        if(history.status==='rejected')throw history.reason;
        const saved=binding.value,result=history.value;
        if(signal.aborted||session.value!==id||data.value.agentId!==agent||(!refreshOnly&&(source.value||mode.value!=='chat')))return;
        restored.value=saved?.link??null;
        const items=[...result.items];
        if(saved&&!items.some(x=>x.ref===saved.link.ref))items.unshift({...saved.link,kind:'编辑来源'});
        recovered.value=items;
        const snapshots=items.filter(x=>x.ref.startsWith(id+'.')).map(x=>x.ref);
        if(snapshots.length)fastReader.value?.indexApplications?.(id,agent,snapshots,signal)
          .catch(()=>{if(!signal.aborted)recoveryIssue.value='应用来源暂未同步。'});
        if(binding.status==='rejected')recoveryIssue.value='未能核实编辑来源，请重新打开会话重试。';
        else if(result.partial)recoveryIssue.value='部分轮次未加载，请重试。';
        else if(result.unavailable)recoveryIssue.value='部分原图已不可用或当前账号无权访问。';
        if(binding.status==='rejected'||result.partial)return;
        if(refreshOnly){
          if(results.length&&!result.unavailable)await followAnswer(id,items,results,previous);
          return;
        }
        if(!data.value.draft){
          let savedView;
          try{savedView=await loadView(id,agent)}
          catch{if(!signal.aborted&&session.value===id)notice.value='无法读取上次地图视图，请重新打开会话核对。'}
          if(signal.aborted||session.value!==id||data.value.agentId!==agent||source.value)return;
          const view=sessionViews.get(id)??savedView;
          const unique=choiceRows(items,null);
          const target=items.find(item=>item.ref===view?.ref)??(!result.unavailable?(unique.length===1?unique[0]:answerMap(items)):null);
          if(!target||target.ref.startsWith('html:')||!await verifyChoice(id,target.ref))return;
          if(signal.aborted||session.value!==id||source.value||data.value.draft)return;
          // ADR-178: even legacy frames isolate current rows. A saved view must not exit replay.
          const replay=view?.ref===target.ref&&!frames.value.some(f=>f.ref===target.ref);
          if(replay){
            sessionViews.set(id,view);
            preferCurrent=!publishedMap(view.ref);
          }
          if(await bindHistory(id,target.ref)&&replay)await restoreView(id,view,signal);
        }
      }catch{
        if(!signal.aborted&&session.value===id)recoveryIssue.value='对话已保留，地图来源读取失败。';
      }finally{if(!signal.aborted)indexing.value=false}
    }
    provide('chora-map-editor-assistant',async (request,ref,id,batch=false)=>{
      const local=batch&&request.startsWith('【布局优化');
      const agent=chat.value?.component;
      if(activeDesign||editTask||!local&&(!agent?.send||data.value.chatBusy||agent.busy||data.value.draft))
        throw Error('请先结束当前回答或清空问答输入框。');
      const state=JSON.parse(data.value.editorState||'{}');
      if(!ref||source.value!==ref||state.selected?.id!==id||!state.version)
        throw Error('选择已变化，请重新选中要修改的对象。');
      if(standalone.value)throw Error('请从地图应用进入编辑。');
      if(!canvasDesignRequest(request)){folded.value=false;wide.value=false}
      await nextTick();
      if(source.value!==ref||JSON.parse(data.value.editorState||'{}').version!==state.version)
        throw Error('地图已更新，请重新提交。');
      if(local){
        const current=JSON.parse(data.value.editorState||'{}');
        if(panelClosed||closedMap.value||analysisBlocked.value||!current.editing||current.selected?.id!==id||current.selected.kind!=='地图')
          throw Error('画布已变化，请重新生成布局。');
        const text=localLayout(request);
        designProblem.value='';
        const proposal={version:state.version,run:crypto.randomUUID(),text,request,batch:true,selectedOnly:id};
        if(!await change({proposal:JSON.stringify(proposal)}))throw Error('未能打开布局预览，请重新生成。');
        return;
      }
      const labels=[...(state.mapNames||[]),...(state.charts||[]).map((v,i)=>v.name||'组件'+(i+1)),...(state.layers||[]).map((v,i)=>v.name||'图层'+(i+1))];
      const list=labels.map(v=>String(v).replace(/[（）\r\n]/g,'').slice(0,50)).slice(0,40).join('、');
      if(batch&&state.selected.kind==='地图'&&canvasDesignRequest(request)){
        await sendDesign({ref,id,request,version:state.version,title:state.title,revision:state.revision,target:state.selected.name||id});
        return;
      }
      const question=editorQuestion(request,state.selected.kind,batch,list);
      const task={question,request,batch,ref,id,title:state.title,revision:state.revision,target:state.selected.name||id,version:state.version,started:Date.now()};
      editTask=task;
      try{
        task.sid=await agent.send(question);
        if(!task.sid)throw Error('消息未能送达，请在问答中查看。');
      }catch(error){if(editTask===task)editTask=null;throw error}
    });
    function checkDesign(task){
      const state=JSON.parse(data.value.editorState||'{}');
      const changed=task.matching?targets.value!==task.matching:
        state.selected?.id!==task.id||!state.editing;
      if(panelClosed||closedMap.value||analysisBlocked.value||source.value!==task.ref||
         state.version!==task.version||changed||data.value.agentId!==task.agent||
         session.value!==(task.temporary?task.origin:task.sid))throw Error('画布、编辑选择或会话已变化，未应用方案。请回到地图编辑器重新生成。');
      if(performance.now()>=task.deadline)throw Error(designTimeoutText);
    }
    async function openDesignSession(task){
      const sid=await createChat(task.agent);
      if(typeof sid!=='string'||!sid)throw Error('未能创建方案会话，请检查会话后重新生成。');
      if(task.temporary){
        if(sid===task.origin||sid===session.value)throw Error('未能隔离布局请求，已停止。');
        task.sid=sid;
        task.until=Date.now()+designDeadlineMs;
        await layoutMarker(applicationFiles,task,task.until);
        return;
      }
      checkDesign(task);
      if(!await change({sessionId:sid,sessionTarget:{className:'platform:AgentSession',primaryKey:sid}}))
        throw Error('未能打开方案会话，请从地图编辑器重新生成。');
      task.sid=sid;
      if(task.matching)task.matching.sid=sid;
    }
    async function layoutHistory(sid,agent){
      const member=await instance.memberContext('chat');
      const reply=await member.data.read('history',{}, {sessionTarget:{className:'platform:AgentSession',primaryKey:sid}});
      const h=reply.value;
      if(reply.status!=='ready'||h?.session?.id!==sid||h.session.agentId!==agent||!Array.isArray(h.messages)||!Array.isArray(h.runs))
        throw Error('无法核实会话。');
      return h;
    }
    async function inspectHistory(row,agent,firstPages){
      const id=row.primaryKey,h=await layoutHistory(id,agent);
      const empty=!row.fields.running&&layoutHistorySafe(h,{sid:id,agent})&&!h.messages.length;
      if(empty){
        const saved=await readFirst(applicationFiles,id,agent,firstPages);
        return saved?{label:saved.record.question}:{empty:true};
      }
      const text=h.messages.find(m=>m.message.role==='user')?.message.content;
      const question=Array.isArray(text)?text.find(x=>x.type==='text')?.text:text;
      return {label:typeof question==='string'?question.split('\n')[0].slice(0,80):''};
    }
    const checkedLayouts=new Set();
    async function recoverLayouts(agent,signal){
      if(!applicationFiles||activeDesign)return;
      for(const task of await pendingLayouts(applicationFiles,agent,signal,Date.now())){
        if(signal.aborted||activeDesign)return;
        if(!task.expired||checkedLayouts.has(task.sid)||task.sid===session.value)continue;
        const h=await layoutHistory(task.sid,agent);
        if(h.runs.some(r=>r.status!=='stopped'))continue;
        if(!layoutHistorySafe(h,task))continue;
        await clearLayoutChat(task);
      }
    }
    async function clearLayoutChat(task){
      const {sid,agent,origin}=task;
      if(!sid||task.cleanupStarted)return;
      task.cleanupStarted=true;
      try{
        if(sid===origin||sid===session.value||agent!==data.value.agentId||panelClosed)throw Error();
        const h=await layoutHistory(sid,agent);
        if(!layoutHistorySafe(h,task)||sid===session.value||panelClosed||agent!==data.value.agentId)throw Error();
        checkedLayouts.add(sid);
        const result=await instance.writeOperation(instance.operationIdOf('history','remove'),{
          call:{target:{kind:'object',objectType:'platform:AgentSession',primaryKey:sid},input:{}}
        });
        const outcome=result?.response?.outcome;
        if(result?.decision!=='confirm'||result.response?.kind!=='dispatched'||outcome?.kind!=='success'||outcome.data?.sessionId!==sid)throw Error();
        directory.forget(sid);
        await dropLayout(applicationFiles,task);
      }catch{
        if(!panelClosed)notice.value='布局临时会话未确认删除，请在智能体会话中核对。';
      }
    }
    async function sendDesign(plan){
      if(activeDesign||editTask)throw Error('请先完成当前地图编辑请求。');
      const task={...plan,batch:true,agent:data.value.agentId,temporary:!plan.matching,origin:session.value,sid:plan.matching?session.value:null,deadline:performance.now()+designDeadlineMs,early:[]};
      activeDesign=task;
      designProblem.value='';designStatus.value=task.matching?'正在识别地图对象…':'正在为当前画布生成方案…';
      const timeout=setTimeout(()=>{if(!panelClosed){designStatus.value='';designProblem.value=designTimeoutText}},designDeadlineMs);
      try{
        if(!task.sid)await openDesignSession(task);
        checkDesign(task);
        if(data.value.chatBusy||chat.value?.component?.busy||data.value.draft&&(!task.matching||data.value.draft.trim()!==task.matching.question))
          throw Error('会话正在处理其他消息，请稍后从地图编辑器重新生成方案。');
        const question=designQuestion(task.request);
        task.question=question;
        task.dispatching=true;
        const result=await instance.writeOperation(instance.operationIdOf('chat','send'),{
          call:{target:{kind:'object',objectType:'platform:AgentSession',primaryKey:task.sid},input:{message:question}}
        }).catch(()=>{throw Error('方案请求发送结果未确认，请检查当前会话后重试或使用本地预览。')});
        if(result?.decision==='cancel')task.question=null;
        const accepted=acceptedDesign(result,task.sid);
        if(!accepted)throw Error('无法确认请求是否送达，未应用方案。请检查会话后重试。');
        const {runId,messageId}=accepted;
        if(task.temporary){
          task.receipt=accepted;
          await layoutMarker(applicationFiles,task,task.until);
        }
        else designRuns.value=new Set([...designRuns.value,task.sid+':'+runId]);
        task.dispatching=false;
        task.early.splice(0).forEach(complete);
        const member=await instance.memberContext('chat');
        const history=await waitDesignHistory(member,task,runId);
        const answer=editingReply(history,{sessionId:task.sid,runId,ok:true},task.agent,question,true,messageId);
        if(!answer)throw Error('方案回答未通过本轮消息核对，未应用。请重新生成或使用本地预览。');
        if(task.matching){
          const run=history.runs.find(r=>r.id===runId);
          if(!history.messages.some(m=>m.runId===runId&&m.id===run.answerMessageId&&m.message.role==='assistant'))
            throw Error('无法确认对象建议所属轮次。');
          if(applicationFiles)await recordOperation(task.sid,task.agent,runId,task.ref);
          checkDesign(task);
          return answer;
        }
        // 先结束平台的删除确认，再打开编辑器原生模态预览，避免两个弹窗互相遮挡。
        designStatus.value='布局已生成，正在清理本次临时会话…';
        await clearLayoutChat(task);
        await applyEdit(task,{sessionId:task.sid,runId},answer);
      }catch(error){
        if(task.matching)throw error;
        designProblem.value=questionIssue(error,'无法确认生成结果，请从地图编辑器重新生成。');
        throw Error(designProblem.value);
      }finally{
        clearTimeout(timeout);
        if(task.temporary&&!task.cleanupStarted)await clearLayoutChat(task);
        activeDesign=null;
        designStatus.value='';
        task.early.splice(0).forEach(complete);
      }
    }
    async function waitDesignHistory(member,task,runId){
      for(;;){
        checkDesign(task);
        const reply=await member.data.read('history',{}, {sessionTarget:{className:'platform:AgentSession',primaryKey:task.sid}});
        checkDesign(task);
        if(reply.status==='error')throw Error('无法读取生成结果，请检查会话权限或使用本地预览。');
        if(reply.status==='ready'&&reply.value.runs?.some(run=>run.id===runId&&run.status==='stopped'))return reply.value;
        await new Promise(resolve=>setTimeout(resolve,designPollMs));
      }
    }
    async function receiveEdit(event,task){
      if(!event.ok||Date.now()-task.started>120000)throw Error('助手修改已停止或过期，当前地图未改动。');
      const member=await instance.memberContext('chat');
      const reply=await member.data.read('history',{});
      const text=reply.status==='ready'&&editingReply(reply.value,event,data.value.agentId,task.question,task.batch);
      const state=JSON.parse(data.value.editorState||'{}');
      if(!text||source.value!==task.ref||state.version!==task.version||state.selected?.id!==task.id||
          !state.editing||session.value!==event.sessionId||task.sid&&task.sid!==event.sessionId)
        throw Error('不能确认本次修改与当前选择一致，未应用。');
      await applyEdit(task,event,text);
    }
    async function applyEdit(task,event,text){
      const link=task.temporary?null:await bindEditLink(applicationFiles,{session:event.sessionId,agent:data.value.agentId,run:event.runId,
        ref:task.ref,title:task.title,revision:task.revision,target:task.target});
      if(task.deadline)checkDesign(task);
      if((task.temporary?task.sid:session.value)!==event.sessionId||source.value!==task.ref||JSON.parse(data.value.editorState||'{}').version!==task.version)
        throw Error('编辑对象已变化，未应用。');
      if(link)restored.value=link;
      if(!await change({proposal:JSON.stringify({version:task.version,run:event.runId,text,request:task.request,batch:task.batch,selectedOnly:task.id})}))
        throw Error('方案已收到，编辑器未能打开预览。请重新生成或使用本地预览。');
    }
    const reviewLinkage='live-0e1ccd17de11078778adee3da3fd60bc';
    const reviewRefs=new Set(['board-0e1ccd17de11078778adee3da3fd60bc','live-a05cef86dc40185eb1d5b4f011a6f116',reviewLinkage]);
    const reviewSharedComparison=computed(()=>source.value===reviewLinkage);
    const direct=standaloneMap(location.hash, interruptedRef);
    const standalone=computed(()=>!!direct&&(direct===source.value||direct===closedMap.value||
      reviewRefs.has(direct)&&(reviewRefs.has(source.value)||reviewRefs.has(closedMap.value))));
    const selected=computed(()=>selectedLayers(data.value.selectionSummary,source.value));
    const scope=computed(()=>mapContext(data.value.selectionSummary,source.value));
    const compare=computed(()=>scope.value?.metrics?.some(m=>m.values.length===2));
    const questions=computed(()=>compare.value?[
      '当前两个方案各有什么优势？请结合指标给出建议。',
      '逐项比较左右方案，列出差值和单位。',
      '当前两个方案的成本和覆盖效果如何权衡？'
    ]:scope.value?.metrics?.length?['解读当前地图的指标和统计口径。','哪些筛选条件影响了当前结果？']:
      ['当前地图有哪些可见图层，各有多少条记录？','当前地图用了哪些筛选条件？']);
    const hasArea=computed(()=>scope.value?.drawn===true);
    const canvas=ref(null);
    watch(canvas,layoutLabels,{flush:'post'});
    let askedVersion;
    watch(()=>data.value.draft,(text,old)=>{
      if(old&&!text)askedVersion=scope.value?.version;
    });
    const warming=ref(false);
    watch(()=>data.value.chatBusy||chat.value?.component?.busy,busy=>{
      if(busy&&!source.value&&mode.value==='chat')warming.value=true;
      if(busy)askedVersion=scope.value?.version;
    });
    watch(()=>data.value.analysisFocus,async value=>{
      if(!value)return;
      await nextTick();
      if(gridFocus.value){
        canvas.value?.querySelector('.mx-stage')?.scrollIntoView({block:'nearest'});
      }else canvas.value?.scrollTo({top:0});
    });
    const session=computed(()=>data.value.sessionId);
    const dialog=ref(null),previewMember=ref(null),activeMap=shallowRef(null);
    const recentRun=shallowRef(null);
    const thumbnails=conversationThumbnails();
    const eagerThumbnails=new AbortController();
    let opener=null,activeReads=0;
    const queue=[];
    async function pickAnswer(message,name){
      if(!session.value||session.value!==message.sessionId||historyGate.value||data.value.chatBusy||chat.value?.component?.busy||
         !clarificationRows(message.text).some(r=>r.name===name)){
        notice.value='请等当前回答完成后，在原对话里选择。';return;
      }
      if(data.value.draft?.trim()){notice.value='输入框已有内容，请先处理当前草稿。';return}
      if(await change({draft:'我选择“'+name+'”，请按前面的要求预览地图。'}))
        dialogue.value?.querySelector('textarea')?.focus();
    }
    function candidate(message){
      if(blockedTurn(message.runId))return null;
      const explicit=messageMapCandidate(message,session.value,mapPaths);
      if(explicit?.suffix&&message.sessionId===session.value){
        const prefix='html:'+session.value+'.'+message.runId+'.'+explicit.suffix+'.';
        const originals=recovered.value.filter(item=>item.ref.startsWith(prefix));
        if(originals.length===1)return {ref:originals[0].ref};
      }
      if(explicit)return explicit;
      if(message.sessionId===session.value&&message.runId===recentRun.value?.runId&&recentRun.value.results.length===1)
        return {ref:recentRun.value.results[0],fallback:true};
      return message.sessionId===session.value&&session.value&&safeId.test(message.runId??'')?{discover:true}:null;
    }
    function processQueue(){
      const viewer=previewMember.value?.component;
      if(!viewer?.thumbnail){
        const job=queue[0];
        if(!job||activeReads||!fastReader.value?.entryCard||mountMaps.value)return;
        if(job.candidate.ref){warmMaps();return}
        queue.shift();activeReads++;
        discoverPreview(job).then(ref=>{
          if(ref&&!job.signal.aborted){
            queue.unshift({...job,candidate:{...job.candidate,ref}});
            warmMaps();
          }else job.resolve(null);
        },job.reject).finally(()=>{activeReads--;processQueue()});
        return;
      }
      // Retain the loaded preview's package lease between analyses until panel disposal.
      previewFallback.value=true;
      while(activeReads===0&&queue.length){
        const job=queue.shift();
        if(job.signal.aborted){job.resolve(null);continue}
        activeReads++;
        loadPreview(viewer,job).then(job.resolve,job.reject).finally(()=>{activeReads--;processQueue()});
      }
    }
    watch(()=>previewMember.value?.component,processQueue);
    function cachedPreview(message,candidate){
      return message.sessionId===session.value?thumbnails.get(message,candidate):null;
    }
    async function savedPreview(message,candidate){
      if(message.sessionId!==session.value||(!candidate.ref&&!candidate.suffix))return null;
      const result=await previewMember.value?.component?.savedThumbnail?.(message.sessionId,message.runId,candidate);
      if(message.sessionId!==session.value)return null;
      thumbnails.put(message,candidate,result);
      return result;
    }
    function enqueuePreview(message,candidate,signal,eager=false){
      const cached=cachedPreview(message,candidate);
      if(cached)return Promise.resolve(cached);
      return new Promise((resolve,reject)=>{
        queue.push({message,candidate,signal,eager,resolve,reject});
        processQueue();
      });
    }
    async function discoverPreview({message,candidate,signal}){
      if(signal.aborted||message.sessionId!==session.value)return null;
      const member=await instance.memberContext('chat');
      const files=await member.data.read('runArtifacts',{runId:message.runId});
      if(signal.aborted||message.sessionId!==session.value||files.status!=='ready')return null;
      const event={...message,ok:true,artifacts:files.value};
      recordExplore(event);
      const results=mapResults(event,session.value)
        .filter(value=>!candidate.suffix||value.split('.')[2]===candidate.suffix);
      return results.length===1?results[0]:null;
    }
    async function loadPreview(viewer,{message,candidate,signal,eager}){
      if(!eager&&message.sessionId!==session.value)return null;
      const cached=cachedPreview(message,candidate);
      if(cached)return cached;
      const ref=candidate.ref||await discoverPreview({message,candidate,signal});
      if(!ref)return null;
      const saved=await viewer.savedThumbnail?.(message.sessionId,message.runId,{ref});
      if(signal.aborted||!eager&&message.sessionId!==session.value)return null;
      const result=saved??await viewer.thumbnail(ref,signal);
      if(!signal.aborted&&message.sessionId===session.value)thumbnails.put(message,candidate,result);
      return result;
    }
    function showDialog(result,button){
      const viewer=previewMember.value?.component;
      if(!viewer?.show||!result.ref.startsWith(session.value+'.')&&!recovered.value.some(item=>item.ref===result.ref&&item.ref.startsWith('html:')))return;
      opener=button;activeMap.value=result;folded.value=false;
      viewer.show(result.ref);
      if(result.ref.startsWith(session.value+'.')&&
         analyzable.value.some(row=>row.ref===result.ref)&&!analysisBlocked.value&&!historyGate.value){
        void selectMap(result.ref).then(()=>{
          if(activeMap.value===result&&source.value!==result.ref)notice.value=choiceError.value||'仅预览，追问仍沿用原地图。';
        });
      }
    }
    function closeDialog(){
      if(dialog.value?.open)return;
      previewMember.value?.component?.show(null);
      activeMap.value=null;
      if(opener?.isConnected)opener.focus({preventScroll:true});
      opener=null;
    }
    function editDialog(){
      const item=activeMap.value;
      if(!item||item.ref.startsWith('html:')||!ready())return;
      closeDialog();
      void reveal(item.ref);
    }
    function roundAction(cmd){
      const item=activeMap.value;
      if(!item?.round)return;
      const list=commands.value.filter(r=>r.source===item.ref);
      const step=typeof cmd==='number'?list[item.stepIndex+cmd]:list.find(r=>r.id===item.stepId);
      if(!step)return;
      if(cmd==='follow'){closeDialog();void playCommand(step,item.before,true);return}
      void playCommand(step,cmd==='before'?!item.before:false,false);
    }
    const deletedSessionNotice='该会话已在平台删除。';
    watch(session,id=>{
      if(id&&notice.value===deletedSessionNotice)notice.value='';
      lookup?.abort();indexing.value=false;recovered.value=[];recoveryIssue.value='';
      expandedTasks.value=false;restored.value=null;legacyEdit.value=false;recentRun.value=null;
      if(activeMap.value)closeDialog();
    });
    onBeforeUnmount(()=>{
      lookup?.abort();
      eagerThumbnails.abort();
      thumbnails.clear();
      queue.splice(0).forEach(job=>job.resolve(null));
    });

    const content=ref(null),visited=ref(mode.value==='library');
    watch([content,visited,mode],([el,seen,page],_,cleanup)=>{
      const root=seen&&page==='library'&&el?.querySelector?.('.chora-directory');
      if(root)cleanup(guardMapDirectory(root,applicationFiles));
    },{flush:'post'});
    const compact=ref(false),narrow=ref(false),wide=ref(false),available=ref(1000),preferred=ref(380);
    const browserFull=ref(false),screenBusy=ref(false);
    const screenLabel=computed(()=>(standalone.value?browserFull.value:wide.value)?'退出全屏':'地图全屏');
    let screenControl;
    watch(standalone,(enabled,_,cleanup)=>{
      if(!enabled)return;
      screenControl=mapFullscreen(document,(active,busy)=>{
        browserFull.value=active;
        screenBusy.value=busy;
      });
      cleanup(()=>{
        screenControl.dispose().catch(()=>{if(!panelClosed)notice.value='请按 Esc 退出浏览器全屏。'});
        screenControl=null;
        browserFull.value=screenBusy.value=false;
      });
    },{immediate:true});
    async function toggleScreen(){
      if(!standalone.value){wide.value=!wide.value;return}
      try{await screenControl.toggle()}
      catch{
        if(!panelClosed)notice.value=browserFull.value?'退出全屏失败，请按 Esc。':'无法进入全屏，请检查浏览器全屏权限后重试。';
      }
    }
    const minWidth=300,maxWidth=computed(()=>chatSize(Infinity,available.value));
    const width=computed(()=>chatSize(preferred.value,available.value));
    const detail=computed(()=>mode.value==='detail');
    const visible=computed(()=>detail.value||mode.value==='answer');
    const previewVisible=computed(()=>Boolean(activeMap.value));
    watch(previewVisible,open=>{if(!open&&!visible.value)wide.value=false});
    const paneOpen=computed(()=>visible.value||previewVisible.value);
    const split=computed(()=>paneOpen.value&&!folded.value&&!wide.value&&(!detail.value||!analysisBlocked.value&&scope.value?.analysis!==false));
    const editing=computed(()=>{
      try{return JSON.parse(data.value.editorState||'{}').editing===true}catch{return false}
    });
    let beforeEditing;
    watch(editing,active=>{
      if(active){
        beforeEditing={rail:rail.value,folded:folded.value};
        folded.value=narrow.value;rail.value=false;
      }else if(beforeEditing){
        rail.value=beforeEditing.rail&&!compact.value;
        folded.value=beforeEditing.folded;beforeEditing=null;
      }
    });
    const heading=computed(()=>detail.value?scope.value?.title||'地图详情':mode.value==='answer'?'智能分析':mode.value==='library'?'我的地图':'地理问答');
    function startDrag(e){
      if(e.button!==0)return;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    function moveDrag(e){
      if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
      const rect=content.value.getBoundingClientRect();
      preferred.value=chatSize(e.clientX-rect.left,rect.width);
    }
    function resizeKey(e){
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();
      const delta=e.key==='ArrowLeft'?-20:20;
      preferred.value=e.key==='Home'?minWidth:e.key==='End'?maxWidth.value:chatSize(width.value+delta,available.value);
    }
    function dismiss(){
      if(compact.value)rail.value=false;
      wide.value=false;
    }
    // The directory hides the mounted map. Only replacing its source needs ready().
    const hasEditor=()=>source.value&&!closedMap.value&&!source.value.startsWith('apps');
    const editGuard=computed(()=>!!hasEditor()&&!cleanEditor(data.value.editorState));
    const editHint='当前有未保存的地图修改，可返回继续编辑或放弃修改。';
    const pendingSwitch=ref(null);
    watch(editGuard,blocked=>{
      if(blocked)return;
      pendingSwitch.value=null;
      for(const item of [notice,choiceError])if(item.value===editHint)item.value='';
    });
    const pausedEditor=computed(()=>mode.value==='library'
      ? hasEditor()&&(editing.value||editGuard.value)
      : mode.value==='chat'&&!historyGate.value&&!analysisBlocked.value&&editGuard.value);
    function browse(){
      if(standalone.value)return;
      if(activeMap.value)closeDialog();
      remember();
      dismiss();visited.value=true;mode.value='library';notice.value='';
    }
    function revealLinkedMap(){
      if(mode.value==='chat'&&attachedMap.value&&!historyGate.value&&!analysisBlocked.value)resume();
    }
    function resume(){
      if(activeMap.value)closeDialog();
      pendingSwitch.value=null;
      if(pausedEditor.value)notice.value='';
      dismiss();mode.value=initialView(source.value);folded.value=false;
    }
    const problem=error=>notify({kind:'error',text:questionIssue(error,'操作未完成，请检查当前会话后重试。')});
    async function change(patch){
      try{
        const next=Object.hasOwn(patch,'sourceRef')?{closedSourceRef:null,...patch}:patch;
        const result=await instance.requestStateChange(next,{source:'human'});
        if(!result.ok)notice.value='页面保留了当前内容，请检查未完成的操作。';
        return result.ok;
      }catch(error){problem(error);return false}
    }
    function ready(){
      if(!editGuard.value)return true;
      notice.value=editHint;
      return false;
    }
    const conversations=new Map();
    const sessionViews=new Map();
    // Mutable user view, separate from immutable question evidence and map definitions.
    const viewFiles=new Map();
    const viewPath=id=>'chora-session-view-v1/'+analysisPath(id).split('/').pop();
    async function readViewFile(id,agent){
      const path=viewPath(id);
      try{
        const {metadata,data:blob}=await applicationFiles.readFile(path);
        if(metadata.mime!=='application/json'||!metadata.revision)throw Error('无法核对视图版本');
        const text=await blob.text(),record=JSON.parse(text);
        if(record.session!==id||record.agent!==agent||record.view?.schema!==1||
          typeof record.view.ref!=='string'||!Array.isArray(record.view.maps)||!Array.isArray(record.view.filters))
          throw Error('会话视图不匹配');
        return {revision:metadata.revision,text,view:record.view};
      }catch(error){
        if(error.status===404)return {};
        throw error;
      }
    }
    async function loadView(id,agent){
      if(!applicationFiles?.readFile)return;
      const prior=viewFiles.get(id);
      if(prior?.pending)await prior.pending;
      const saved=await hasSessionFile(applicationFiles,viewPath(id))?await readViewFile(id,agent):{};
      const state={...saved,agent,loaded:true};
      viewFiles.set(id,state);
      return saved.view;
    }
    let pendingChoice;
    function prioritizeView(id,ref){
      pendingChoice={id,ref,at:Date.now()};
      queueView();
    }
    async function drainView(id,state){
      const path=viewPath(id);
      while(state.next&&viewFiles.get(id)===state){
        const job=state.next;
        state.next=null;
        if(!state.loaded||job.pick){
          const saved=await readViewFile(id,state.agent);
          Object.assign(state,{revision:null,text:null,loaded:true},saved);
          if(job.pick)state.stale=false;
        }
        const prior=state.text&&JSON.parse(state.text);
        if(job.pick&&prior?.chosen>job.pick.at){state.stale=true;continue}
        if(!job.pick&&(state.stale||prior&&prior.view.ref!==job.view.ref))continue;
        const chosen=job.pick?.at||prior?.chosen||0;
        const text=JSON.stringify({session:id,agent:state.agent,view:job.view,chosen});
        if(text===state.text)continue;
        for(let attempt=0;attempt<3;attempt++){
          if(viewFiles.get(id)!==state||state.next?.pick)break;
          const options=state.revision?{ifMatch:state.revision}:{ifNoneMatch:'*'};
          try{await applicationFiles.writeFile(path,text,options)}
          catch(e){if(e.status!==412)throw e}
          const saved=await readViewFile(id,state.agent);
          if(!saved.text)throw Error('无法核实视图');
          Object.assign(state,saved);
          if(saved.text===text)break;
          // Never replay a passive save over a newer selection.
          if(!job.pick||JSON.parse(saved.text).chosen>=chosen){state.stale=true;break}
          if(attempt===2)throw Error('地图选择冲突');
        }
      }
    }
    function saveView(id,view){
      const agent=data.value.agentId;
      if(!applicationFiles?.writeFile||!agent)return;
      let state=viewFiles.get(id);
      if(!state){state={agent};viewFiles.set(id,state)}
      if(agent!==state.agent)return;
      const pick=pendingChoice?.id===id&&pendingChoice.ref===view.ref?pendingChoice:null;
      if(pick)pendingChoice=null;
      state.next={view,pick:pick||(state.next?.view.ref===view.ref&&state.next.pick)};
      if(state.pending)return;
      state.pending=drainView(id,state).catch(()=>{
        state.loaded=false;
        if(session.value===id)notice.value='地图视图未保存，请重新打开会话核对后重试。';
      }).finally(()=>{state.pending=null});
    }
    let viewTimer,settleTimer;
    function queueView(){
      if(!source.value||!session.value||standalone.value||indexing.value)return;
      clearTimeout(viewTimer);clearTimeout(settleTimer);
      const id=session.value,map=source.value;
      const save=()=>{
        if(session.value!==id||source.value!==map||indexing.value||replayBusy.value)return;
        rememberView(false);
      };
      viewTimer=setTimeout(save,250);
      settleTimer=setTimeout(save,1100);
    }
    watch(()=>scope.value?.version,queueView);
    const viewEvents=['pointerup','wheel','change','keyup','touchend'];
    onMounted(()=>{
      if(!standalone.value)for(const name of viewEvents)window.addEventListener(name,queueView,true);
    });
    onBeforeUnmount(()=>{
      clearTimeout(viewTimer);clearTimeout(settleTimer);
      for(const name of viewEvents)window.removeEventListener(name,queueView,true);
    });
    function rememberView(leaving=true){
      const id=session.value,ref=source.value;
      if(leaving&&pendingFrames.has(id)){sessionViews.delete(id);return}
      if(!id||!ref||historyGate.value||analysisBlocked.value||closedMap.value||indexing.value)return;
      let view;
      try{view=mapMember.value?.component?.captureView?.(ref)}
      catch{if(leaving)notice.value='未完成的圈选无法保存。';return}
      if(view?.ref!==ref)return;
      const {schema,revision,maps,filters}=view;
      const snapshot={schema,ref,revision,maps,filters};
      if(leaving)sessionViews.set(id,snapshot);
      if(!standalone.value)saveView(id,snapshot);
    }
    async function restoreView(id,view,signal){
      const valid=()=>!signal.aborted&&session.value===id&&source.value===view.ref&&
        !analysisBlocked.value&&!closedMap.value&&sessionViews.get(id)===view;
      try{
        for(let attempt=0;attempt<150&&valid();attempt++){
          const member=mapMember.value?.component;
          if(!historyGate.value&&availableFrames.value.length){
            sessionViews.delete(id);
            return;
          }
          if(!historyGate.value&&member?.replayView?.(view)){
            sessionViews.delete(id);
            return;
          }
          await new Promise(resolve=>setTimeout(resolve,200));
        }
      }catch{
        if(!valid())return;
      }
      if(valid()){
        sessionViews.delete(id);
        notice.value='地图已关联，原筛选或视角无法恢复，请重新核对。';
      }
    }
    function remember(){
      if(detail.value && source.value && session.value)conversations.set(source.value,{sessionId:session.value,sessionTarget:data.value.sessionTarget});
    }
    async function open(ref,fromLibrary=false,edit=false,restoring=false,force=false){
      if(standalone.value)return;
      if(initialView(ref)==='library'||!ref){browse();return}
      if(ref===source.value&&pausedEditor.value){resume();return}
      const intent=fromLibrary&&/^draft-[a-f0-9]{32}$/.test(ref)?JSON.stringify({screen:edit?'edit':'preview',ref,request:crypto.randomUUID()}):null;
      if(ref!==source.value){
        const sameHistory=restoring&&!source.value&&session.value&&recovered.value.some(item=>item.ref===ref);
        if(!sameHistory&&(data.value.chatBusy||chat.value?.component?.busy||data.value.draft)){notice.value='请先结束当前对话任务或清空输入框。';return}
        remember();
        const target=fromLibrary?(conversations.get(ref)??{sessionId:null,sessionTarget:null}):{};
        if(!force&&!ready()){pendingSwitch.value={kind:'open',ref,fromLibrary,edit};return}
        if(!await change({...target,sourceRef:ref,proposal:null,editorState:null,selectionSummary:null,analysisFocus:intent}))return;
      }else if(intent&&((!force&&!ready())||!await change({analysisFocus:intent})))return;
      pendingSwitch.value=null;
      dismiss();
      mode.value=fromLibrary||publishedMap(ref)?'detail':'answer';
      folded.value=narrow.value||(detail.value&&!intent);
      dismissPending(ref);
      notice.value='';
    }
    let switching=false;
    async function choose(row,automatic=false,force=false){
      if(row&&row.className!=='platform:AgentSession')return;
      const id=row?.primaryKey||null;
      if(switching||choosingMap.value)return;
      if(id&&id===session.value&&(mode.value==='chat'||attachedMap.value)){directory.selectHistory(id);showMainChat();return}
      if(!force&&!ready()){pendingSwitch.value={kind:'session',row};return}
      if(editTask||activeDesign||firstStarting.value||firstWizard.value){
        notice.value='请先完成或关闭当前地图编辑任务。';return;
      }
      if(sending.value||(!session.value&&chat.value?.component?.busy)){
        notice.value='正在提交问题，请在发送完成后切换。';return;
      }
      if(data.value.draft){notice.value='请先发送或清空输入框，再切换分析。';return}
      if(automatic!==true)preparing=undefined;
      pendingSwitch.value=null;
      rememberView();
      remember();
      switching=true;
      try{
        if(!await change({sessionTarget:row||null,sessionId:id,sourceRef:null,editorState:null,
          selectionSummary:null,analysisFocus:null,proposal:null,draft:''}))return;
        // 从地图目录新建时，前后会话编号都可能为空，不能只依赖会话监听器。
        if(!id){
          closedMap.value='';accessNotice.value='';warming.value=false;
          historyGate.value='';analysisBlocked.value=false;
        }
        directory.selectHistory(id);
        pending.value=[];notice.value='';designProblem.value='';showMainChat();
      }finally{switching=false}
      await restoreEdit(id);
    }
    async function discardAndContinue(){
      const next=pendingSwitch.value;
      pendingSwitch.value=null;
      notice.value='';
      if(next?.kind==='open'){await open(next.ref,next.fromLibrary,next.edit,false,true);return}
      if(next?.kind==='session'){await choose(next.row,false,true);return}
      await change({editorState:'{"dirty":false}'});
    }
    const expandedTasks=ref(false);
    const recording=new Map();
    function recordOperation(id,agent,run,ref){
      const saving=saveDraftAnalysis(applicationFiles,id,agent,run,ref)
        .catch(()=>{if(session.value===id)notice.value='未能保存地图操作关联，请在当前会话查看。'})
        .finally(()=>{recording.delete(id);directory.invalidate(id)});
      recording.set(id,saving);
      return saving;
    }
    const historyMember=ref(null),accountChanged=ref(false);
    const fastReader=computed(()=>historyMember.value?.component);
    const directory=sessionDirectory({
      async deletionInfo(id,agent){
        const signal=AbortSignal.timeout(10000);
        const [index,view]=await Promise.all([draftIndex(applicationFiles,agent,signal),readViewFile(id,agent)]);
        const runs=await index(id);
        signal.throwIfAborted();
        return runs.length||view.view?'检测到地图视图或草稿分析关联，删除会话会丢失关联记录。':
          '未查到已登记的地图视图或草稿分析关联。请先核对是否有需要保留的地图。';
      },
      // Avoid mounting an empty composer during automatic restore. Keep
      // the existing deadline. Explicit sessions and map links still start immediately.
      positionStore:()=>fastReader.value?.accountHistory?.(mapPaths[0],data.value.agentId,()=>{accountChanged.value=true}),
      previewReady:restoring=>{if(!restoring)chatReady.value=true},
      enablePreview:()=>{previewFallback.value=true},
      prepareSelection,checkingHistory:()=>historyGate.value==='checking',
      restoreSelection:row=>{
        if(!session.value&&!source.value&&!closedMap.value&&!data.value.draft&&!data.value.chatBusy&&
            mode.value==='chat'&&!panelClosed&&!standalone.value&&!switching&&!picking.value)return choose(row,true);
      },
      readDraftIndex:(agent,signal)=>draftIndex(applicationFiles,agent,signal),
      reader:computed(()=>fastReader.value?.sessionPurpose??previewMember.value?.component?.sessionPurpose),instance,data,session,change,standalone,notify,displayLabel:editRequest,inspectHistory,
      canDelete(id){
        return !recording.has(id)&&(id!==session.value||(!activeDesign&&!editTask&&!data.value.draft&&!data.value.chatBusy&&!chat.value?.component?.busy&&ready()));
      },
      removed:id=>detachSession(id,false)
    });
    const historyBox=ref(null),mapHistory=shallowRef([]),historyIssue=ref(''),historyLoading=ref(false);
    const canSeeHistory=computed(()=>!standalone.value&&!wide.value&&attachedMap.value&&!analysisBlocked.value&&
      !historyGate.value&&scope.value?.analysis!==false&&!!scope.value);
    let historyLookup;
    function stopMapHistory(){
      historyLookup?.abort();historyLookup=null;
      mapHistory.value=[];historyLoading.value=false;historyIssue.value='';
    }
    onBeforeUnmount(stopMapHistory);
    const analysisHistory=ref(false);
    const smart=shallowRef(null),checkingSmart=ref(false);
    const smartOpen=computed(()=>detail.value&&split.value&&!standalone.value);
    watch([smartOpen,source],async([active,ref],_,cleanup)=>{
      checkingSmart.value=false;
      if(smart.value?.ref!==ref)smart.value=null;
      if(!active||!publishedMap(ref))return;
      const stop=new AbortController(),agent=data.value.agentId;
      cleanup(()=>stop.abort());
      checkingSmart.value=true;
      try{
        const reader=fastReader.value;
        const origin=await reader.applicationOrigin(ref,agent,stop.signal);
        if(stop.signal.aborted)return;
        if(!origin){smart.value=null;return}
        const sid=await reader.analysisThread(origin,agent,stop.signal);
        if(stop.signal.aborted||data.value.agentId!==agent)return;
        if(session.value!==sid){
          if(data.value.draft||sending.value||chat.value?.component?.busy||!ready())throw Error();
          if(!await change({sessionId:sid,sessionTarget:sid?{className:'platform:AgentSession',primaryKey:sid}:null}))throw Error();
        }
        smart.value={ref,origin};
      }catch{
        if(!stop.signal.aborted){folded.value=true;notice.value='未能核实智能分析记录，请稍后重新打开。'}
      }finally{if(!stop.signal.aborted)checkingSmart.value=false}
    },{flush:'sync'});
    async function createSmart(origin,agent,create){
      const member=await instance.memberContext('chat');
      const release=await reserveQuestion(applicationFiles,origin,agent,crypto.randomUUID(),Date.now,async()=>{
        const reply=await member.data.read('history',{}, {sessionTarget:{className:'platform:AgentSession',primaryKey:origin}});
        if(reply.status!=='ready')throw Error();
        return reply.value;
      });
      if(!release)throw Error(occupied);
      try{
        let fresh=false;
        const target=await fastReader.value.analysisThread(origin,agent,syncLife.signal,()=>{
          fresh=true;
          return create();
        });
        if(!fresh)throw Error('已有其他窗口开启分析，请重新打开。');
        return target;
      }finally{await release()}
    }
    async function newMapChat(){
      if(!canSeeHistory.value||switching||!session.value||!ready())return;
      if(data.value.draft||data.value.chatBusy||chat.value?.component?.busy||activeDesign||editTask||sending.value||firstWizard.value||firstStarting.value){
        notice.value='请先完成当前任务或清空输入框。';return;
      }
      const ref=source.value;
      switching=true;
      try{
        rememberView();
        if(!await change({sessionId:null,sessionTarget:null,draft:''}))return;
        conversations.delete(ref);
        resetReplay();pending.value=[];folded.value=false;
      }finally{switching=false}
    }
    async function showMapHistory(analysis=false){
      if(!canSeeHistory.value)return;
      stopMapHistory();
      analysisHistory.value=analysis===true;
      const ref=source.value,agent=data.value.agentId;
      historyLookup=new AbortController();
      const {signal}=historyLookup;
      historyLoading.value=true;
      if(!historyBox.value.open)historyBox.value.showModal();
      try{
        await Promise.all([...recording.values()]);
        const check=await operationIndex(applicationFiles,agent,ref,signal);
        const seen=new Set();
        let cursor='';
        const shared=analysisHistory.value&&smart.value;
        const remaining=new Set(shared?(session.value?[session.value]:[]):check.ids);
        if(!remaining.size)return;
        do{
          signal.throwIfAborted();
          if(seen.has(cursor))throw Error('会话分页异常');
          seen.add(cursor);
          const page=await directory.readDirectory(cursor);
          const candidates=page.rows.filter(row=>remaining.delete(row.primaryKey));
          for(let i=0;i<candidates.length;i+=4){
            signal.throwIfAborted();
            const results=await Promise.all(candidates.slice(i,i+4).map(row=>linkedOperation(row,shared?async()=>[]:check,agent,signal)));
            signal.throwIfAborted();
            mapHistory.value=[...mapHistory.value,...results.filter(Boolean)];
          }
          cursor=page.cursor;
        }while(cursor&&remaining.size);
      }catch{if(!signal.aborted)historyIssue.value='未能读取全部地图记录。'}
      finally{if(!signal.aborted)historyLoading.value=false}
    }
    async function linkedOperation(row,check,agent,signal){
      try{
        const runs=await check(row.primaryKey);
        if(!runs)return null;
        signal.throwIfAborted();
        const purpose=await previewMember.value.component.sessionPurpose(row.primaryKey,agent,signal,runs);
        const date=new Date(row.fields.updatedAt);
        const time=Number.isFinite(date.getTime())?date.toLocaleString('zh-CN'):'时间未知';
        if(!['main','edit','analysis'].includes(purpose.group))throw Error('无法核对记录类型');
        if(analysisHistory.value?purpose.group==='edit':purpose.group!=='edit')return null;
        const type=purpose.group==='main'?'关联对话':purpose.group==='edit'?'地图编辑':'智能分析';
        return {...row,type,time,independent:purpose.group!=='main'};
      }catch{
        signal.throwIfAborted();
        historyIssue.value='部分关联记录暂不可读。';
        return null;
      }
    }
    async function selectOperation(row,remove=false){
      if(!canSeeHistory.value||!mapHistory.value.includes(row)||switching||directory.writing.value)return;
      historyBox.value.close();
      if(remove&&row.independent){
        directory.current.value=row;
        await directory.beginAction('remove');
        return;
      }
      if(!ready())return;
      if(data.value.draft||data.value.chatBusy||chat.value?.component?.busy||activeDesign||editTask||sending.value||firstWizard.value||firstStarting.value){
        notice.value='请先处理当前任务和输入框内容。';return;
      }
      switching=true;
      try{
        if(session.value!==row.primaryKey){
          rememberView();
          if(!await change({sessionId:row.primaryKey,sessionTarget:directory.identity(row)}))return;
          await nextTick();
        }
        expandedTasks.value=!analysisHistory.value;folded.value=false;dismiss();
      }finally{switching=false}
    }
    async function detachSession(id,external){
      if(external)directory.forget(id);
      designRuns.value=new Set([...designRuns.value].filter(key=>!key.startsWith(id+':')));
      boundMaps.delete(id);
      recentRunBindings.delete(id);
      sessionViews.delete(id);
      pendingFrames.delete(id);
      const saving=viewFiles.get(id)?.pending;
      viewFiles.delete(id);
      if(saving)await saving;
      if(applicationFiles)await forgetCommands(id);
      thumbnails.clearSession(id);
      for(const [key,item] of conversations)if(item.sessionId===id)conversations.delete(key);
      if(session.value===id){
        lookup?.abort();indexing.value=false;
        const keepEditor=external&&!cleanEditor(data.value.editorState);
        const patch=keepEditor?{}:{sourceRef:null,editorState:null,selectionSummary:null,analysisFocus:null,proposal:null};
        const changed=await change({...patch,sessionTarget:null,sessionId:null});
        if(changed){
          pending.value=[];notice.value=external&&!session.value?deletedSessionNotice:'';
          if(!keepEditor){mode.value='chat';folded.value=false;dismiss()}
        }else if(external)maskResult('error');
      }
      if(!external&&applicationFiles){
        try{await removeRounds(applicationFiles,id,data.value.agentId)}
        catch{scanLinks=true;notice.value='会话已删除，历史数据清理将在下次同步重试。'}
      }
      if(!external&&applicationFiles)for(const path of [editLinkPath(id),analysisPath(id),firstPath(id),viewPath(id),draftAnalysisRoot+id+'.json']){
        try{if(await hasSessionFile(applicationFiles,path))await applicationFiles.remove(path)}
        catch(e){if(e.status!==404){scanLinks=true;notice.value='会话已删除，关联清理将在下次同步重试。'}}
      }
      await previewMember.value?.component?.clearThumbnails?.(id);
    }
    const syncIssue=ref('');
    const syncInterval=15000;
    let syncTimer,scanLinks=true,syncing=false;
    const syncLife=new AbortController();
    async function syncHistory(){
      if(offline.value)return;
      const signal=syncLife.signal;
      if(standalone.value||signal.aborted||syncing||document.hidden||directory.writing.value)return;
      if(data.value.chatBusy||chat.value?.component?.busy){
        if(directory.loading.value)return;
        syncing=true;
        try{await directory.readDirectory()}
        catch{if(!signal.aborted)syncIssue.value='会话状态暂时无法同步，稍后重试。'}
        finally{syncing=false}
        return;
      }
      const read=fastReader.value?.analysisSources??mapMember.value?.component?.analysisSources??historyReader.value;
      if(!read||directory.loading.value)return;
      const scan=scanLinks,agent=data.value.agentId;
      scanLinks=false;syncing=true;
      try{
        await reconcileSessions({agent,files:applicationFiles,signal,scan,
          candidates:[session.value,...directory.listed(),...boundMaps.keys()],
          readPage:directory.readDirectory,readSession:(id,stop)=>read(id,agent,mapPaths,stop),
          removed:async id=>{if(applicationFiles)await removeRounds(applicationFiles,id,agent);await detachSession(id,true)}});
        await recoverLayouts(agent,signal);
        syncIssue.value='';
      }catch{
        scanLinks=true;
        if(!signal.aborted)syncIssue.value='会话同步未完成，稍后将自动重试。';
      }finally{syncing=false}
    }
    function syncOnReturn(){
      scanLinks=true;
      void syncHistory();
    }
    let initialScan,idleScan;
    function clearInitialScan(){
      clearTimeout(initialScan);
      if(idleScan!=null)window.cancelIdleCallback(idleScan);
      idleScan=undefined;
    }
    function scanWhenIdle(){
      if(!scanLinks||syncLife.signal.aborted)return;
      if(!window.requestIdleCallback||!window.cancelIdleCallback)return void syncHistory();
      idleScan=window.requestIdleCallback(()=>{
        idleScan=undefined;
        if(scanLinks&&!syncLife.signal.aborted)void syncHistory();
      },{timeout:syncInterval});
    }
    watch(directory.loading,busy=>{
      if(busy||!scanLinks||standalone.value)return;
      clearInitialScan();
      initialScan=setTimeout(scanWhenIdle,1000);
    },{flush:'post'});
    onMounted(()=>{
      if(standalone.value)return;
      window.addEventListener('focus',syncOnReturn);
      document.addEventListener('visibilitychange',syncOnReturn);
      syncTimer=setInterval(syncHistory,syncInterval);
    });
    onBeforeUnmount(()=>{
      clearInitialScan();syncLife.abort();clearInterval(syncTimer);
      window.removeEventListener('focus',syncOnReturn);
      document.removeEventListener('visibilitychange',syncOnReturn);
    });
    function ask(){
      if(smart.value&&source.value===smart.value.ref&&session.value!==smart.value.origin){
        if(data.value.draft||chat.value?.component?.busy||sending.value){notice.value='请先完成当前分析。';return}
        return choose({className:'platform:AgentSession',primaryKey:smart.value.origin});
      }
      // Without a verified parent, never show the map's private thread as the main chat.
      if(!switching&&session.value&&source.value&&(detail.value||mode.value==='library'&&conversations.get(source.value)?.sessionId===session.value)){
        if(chat.value?.component?.busy||data.value.chatBusy){notice.value='请先完成当前分析。';return}
        return choose(null);
      }
      showMainChat();
    }
    function showMainChat(){
      mode.value='chat';folded.value=false;dismiss();
    }
    async function reopen(title=''){
      if(typeof title!=='string')title='';
      const sessionId=session.value;
      if(!sessionId||reading.value||!ready())return;
      reading.value=true;
      try{
        const member=await instance.memberContext('chat');
        const history=await member.data.read('history',{});
        if(sessionId!==session.value)return;
        if(history.status!=='ready')throw Error('无法读取会话，请核对权限后重试。');
        const visibleHistory=analysisHistoryView(history.value);
        const requested=title&&cardReference(visibleHistory,sessionId,data.value.agentId,mapPaths,title);
        if(title&&!requested)throw Error('无法唯一确认这张地图，请从最近的回答或“我的地图”打开。');
        const runId=requested?requested.split('.')[1]:historyRun(visibleHistory,sessionId,data.value.agentId);
        if(!runId)throw Error('当前会话没有已完成的地理回答。');
        const files=await member.data.read('runArtifacts',{runId});
        if(sessionId!==session.value)return;
        if(files.status!=='ready')throw Error('无法读取这轮附件，请稍后重试。');
        const results=mapResults({sessionId,runId,ok:true,artifacts:files.value},sessionId);
        if(requested){
          if(!results.includes(requested))throw Error('地图附件与这条回答不匹配，请核对会话。');
          await reveal(requested);
          return;
        }
        if(!results.length){
          const frame=frames.value.find(item=>item.run===runId);
          const grant=mapGrants.value.get(frame?.ref);
          if(!frame||!grant?.view||!grant.analysis||blockedTurn(runId)||analysisBlocked.value)
            throw Error('这条回答没有可打开的地图。请在“我的地图”查看已保存的内容。');
          await open(frame.ref);
          if(session.value===sessionId&&source.value===frame.ref){
            mode.value='detail';folded.value=narrow.value;
          }
          return;
        }
        if(standalone.value){notice.value='当前页面仅展示已发布地图。';return}
        if(results.length===1){await open(results[0]);return}
        if(indexing.value||historyGate.value)throw Error('正在核对地图，请稍后再试。');
        if(!results.every(ref=>recovered.value.some(item=>item.ref===ref))){
          await restoreEdit(sessionId,true);
          if(session.value!==sessionId)return;
        }
        const choices=mapChoices.value.filter(row=>row.versions.some(ref=>results.includes(ref)));
        if(!choices.length||historyGate.value)throw Error('未能核对这轮地图，请从原回答打开。');
        const primary=answerMap(recovered.value.filter(item=>results.includes(item.ref)));
        if(primary||choices.length===1){await open(primary?.ref??choices[0].ref);return}
        await nextTick();
        if(session.value===sessionId)showMapPicker();
      }catch(error){if(sessionId===session.value)problem(error)}
      finally{reading.value=false}
    }
    const historyGate=ref(session.value?'checking':'');
    // Start the editor on demand. A missing history reader still needs the preview fallback.
    const previewFallback=ref(false);
    // Only start the registered projection here. History, covers and rows retain their own gates.
    const preloadWorkspace=session.value&&globalThis.document?.hidden===false&&!globalThis.navigator?.connection?.saveData;
    const waitingForShot=ref(!preloadWorkspace&&!standalone.value&&!source.value&&!closedMap.value&&!data.value.draft);
    const warmMaps=stage=>{clearTimeout(warmTimer);if(stage!=='reader')waitingForShot.value=false};
    const mountMaps=computed(()=>!waitingForShot.value||!!source.value||
      !!closedMap.value||previewFallback.value||mode.value!=='chat'||needsAccess.value);
    const entryCard=computed(()=>fastReader.value?.entryCard??previewMember.value?.component?.exploreCard);
    watch(historyGate,gate=>{
      if(!gate&&!fastReader.value?.entryCard)warmMaps();
    });
    const previewWaitMs=1200; // Backstop for missing cards or legacy history readers.
    let warmTimer;
    // The card cannot mount before history authorization. Only budget time after that gate.
    function schedulePreviewFallback(){
      clearTimeout(warmTimer);
      if(waitingForShot.value&&!historyGate.value)warmTimer=setTimeout(warmMaps,previewWaitMs);
    }
    watch(historyGate,schedulePreviewFallback);
    onMounted(schedulePreviewFallback);
    onBeforeUnmount(()=>clearTimeout(warmTimer));
    // Yield the initial request slot to the history projection. Never remount a live composer.
    const chatReady=ref(!!(session.value||source.value||data.value.draft||standalone.value));
    watch([previewFallback,session,source],values=>{
      if(values.some(Boolean))chatReady.value=true;
    });
    const editorReady=computed(()=>!historyGate.value||!fastReader.value?.checkHistoryMap||!!source.value||!!closedMap.value);
    let previewTimer;
    onMounted(()=>{
      // Allow a blank composer at the list deadline without starting the map bundle.
      const listTargetMs=1000;
      previewTimer=setTimeout(()=>{chatReady.value=true},listTargetMs);
    });
    onBeforeUnmount(()=>clearTimeout(previewTimer));
    const frames=shallowRef([]),replayRun=ref(''),replayBusy=ref(false);
    const availableFrames=computed(()=>frames.value.filter(f=>f.ref===source.value&&
      (!publishedMap(f.ref)||mapGrants.value.get(f.ref)?.analysis!==false)));
    const comparison=shallowRef(null),baseline=ref(''),destination=ref(''),side=ref(0);
    const category=ref(''),marked=ref(''),compareIssue=ref(''),comparing=ref(false);
    const labels=computed(()=>({added:'新增',removed:'减少',kept:'保留',moved:'位置变化',...(comparison.value?.modern?{changed:'数值变化'}:{})}));
    const differences=computed(()=>comparison.value?.sets[side.value]);
    const metricSide=computed(()=>comparison.value?.sides[side.value]);
    const comparisonNames=computed(()=>{
      const names=new Map();
      if(changeMode.value||side.value===2)return names;
      for(const run of [baseline.value,destination.value]){
        const frame=availableFrames.value.find(f=>f.run===run);
        const rows=frame?.objects?.sides?.[side.value];
        const label=frame?.maps?.length===1?'地图':side.value?'右图':'左图';
        const details=pointAnswer(run)?.find(s=>s.side===label);
        for(const r of details?.groups.flat()??[]){
          const id=rows?.[r.index-1]?.[0];
          if(id&&(!r.point||r.point[0]===id))names.set(id,r.name);
        }
      }
      return names;
    });
    const differenceText=computed(()=>{
      const d=differences.value;
      if(!d)return '';
      const changes=['added','removed','moved','changed'].filter(k=>d[k]?.length).map(k=>(k==='removed'?'范围内少了':k==='added'?'范围内多了':labels.value[k])+' '+d[k].length+' 个点');
      const metrics=metricSide.value?.rows.slice(1).filter(r=>r[1]!==r[2])??[];
      if(metrics.length)changes.push(metrics.length+' 项统计值不同');
      if(metricSide.value?.areaChanged)changes.push('圈选范围变化');
      if(!isLatest.value&&!changeMode.value&&side.value!==2){
        const label=comparison.value.sides.length===1?'地图':side.value?'右图':'左图';
        const [a,b]=[baseline.value,destination.value].map(run=>pointAnswer(run)?.find(s=>s.side===label));
        if(a&&b&&!a.listed&&!b.listed&&a.layer===b.layer&&a.rule===b.rule&&a.counts[0]!==b.counts[0])changes.unshift('符合条件的点从 '+a.counts[0]+' 个变为 '+b.counts[0]+' 个');
      }
      return changes.length?'，'+changes.join('，')+'。':'，'+d.before+' 个对象的名单、位置和已记录数值未见变化。';
    });
    let compareTicket=0,compareRequest;
    const isLatest=computed(()=>destination.value==='@latest');
    const changeMode=computed(()=>baseline.value==='@before');
    let changePair;
    async function openChange(pair){
      if(!pair||historyGate.value||analysisBlocked.value)return;
      const member=mapMember.value?.component;
      if(!member||pair[0].ref!==source.value)return;
      closeComparison();
      const ticket=compareTicket;
      try{
        const access=await member.mapAccess(pair[0].ref,AbortSignal.timeout(10000));
        if(ticket!==compareTicket||!access.view||!access.analysis||analysisBlocked.value||historyGate.value)return;
        const diff=member.compareTurns(...pair);
        if(!diff)throw Error('当前地图不可比较');
        changePair=pair;
        evidenceRun.value='';baseline.value='@before';destination.value='@latest';side.value=0;
        overlayOn.value=true;folded.value=false;
        comparison.value={...diff,readAt:pair[1].readAt};
      }catch(e){if(ticket===compareTicket)notice.value=questionIssue(e,'无法显示变化，请重新对比。')}
    }
    const overlayOn=ref(true);
    const intervalSeconds=ref(0),refreshBusy=ref(false),lastRead=ref(''),updateMessage=ref('');
    const refreshedPair=shallowRef(null);
    const refreshable=computed(()=>detail.value&&/^(live|board)-[a-f0-9]{32}$/.test(source.value)&&!!scope.value?.revision);
    let timer,refreshJob;
    const clockText=()=>new Date().toLocaleTimeString('zh-CN',{hour12:false});
    function resetRefresh(){
      refreshJob?.abort();refreshJob=null;refreshBusy.value=false;
      intervalSeconds.value=0;refreshedPair.value=null;updateMessage.value='';lastRead.value='';
    }
    watch(source,resetRefresh,{flush:'sync'});
    watch(()=>scope.value?.version,v=>{if(v&&!lastRead.value)lastRead.value=clockText()},{immediate:true});
    watch(analysisBlocked,v=>{if(v)refreshedPair.value=null},{flush:'sync'});
    const publishedSeconds=computed(()=>[0,10,30,60,300].includes(scope.value?.refreshSeconds)?scope.value.refreshSeconds:30);
    let frequencyState;
    watch([source,refreshable,publishedSeconds],async([ref,enabled,period])=>{
      const state=frequencyState={path:'chora-refresh-v1/'+ref+'.json',ready:false};
      intervalSeconds.value=enabled?period:0;
      if(!enabled||!applicationFiles)return;
      try{
        if(applicationFiles.listFiles){
          const page=await applicationFiles.listFiles({prefix:'chora-refresh-v1/',limit:100});
          if(!page.nextCursor&&!page.entries.some(entry=>entry.path===state.path)){
            state.ready=true;
            return;
          }
        }
        const {metadata,data}=await applicationFiles.readFile(state.path);
        const {seconds}=JSON.parse(await data.text());
        if(!metadata.revision||![-1,0,10,30,60,300].includes(seconds))throw Error('刷新设置无效');
        state.revision=metadata.revision;
        if(frequencyState===state&&!state.changed)intervalSeconds.value=seconds===-1?publishedSeconds.value:seconds;
      }catch(error){
        if(error.status!==404){
          if(frequencyState===state)notice.value='无法读取刷新设置，请重新打开地图。';
          return;
        }
      }
      state.ready=true;
    },{immediate:true});
    async function chooseFrequency(seconds){
      const state=frequencyState;
      if(!refreshable.value||![-1,0,10,30,60,300].includes(seconds))return;
      state.changed=true;
      intervalSeconds.value=seconds===-1?publishedSeconds.value:seconds;
      if(!state.ready){notice.value='刷新设置仅本次有效，请稍后重选。';return}
      state.ready=false;
      try{
        const opts=state.revision?{ifMatch:state.revision}:{ifNoneMatch:'*'};
        await applicationFiles.writeFile(state.path,JSON.stringify({seconds}),opts);
        const {metadata,data}=await applicationFiles.readFile(state.path);
        if(!metadata.revision||JSON.parse(await data.text()).seconds!==seconds)throw Error('刷新设置冲突');
        state.revision=metadata.revision;
      }catch{
        if(frequencyState===state)notice.value='刷新设置仅本次有效，请重新打开地图后重试。';
      }finally{state.ready=true}
    }
    watch([intervalSeconds,refreshable],([seconds,enabled])=>{
      clearInterval(timer);
      if(seconds&&enabled)timer=setInterval(()=>void refreshNow(true),seconds*1000);
    });
    onBeforeUnmount(()=>{clearInterval(timer);refreshJob?.abort()});
    async function refreshNow(auto=false){
      if(offline.value)return;
      if(replayRun.value){if(!auto)notice.value='请先返回最新地图再刷新。';return}
      const member=mapMember.value?.component;
      if(!refreshable.value||!member?.refreshRows||refreshBusy.value||historyGate.value||replayBusy.value)return;
      if(auto&&(document.hidden||replayRun.value||comparison.value||sending.value||data.value.chatBusy))return;
      const job=refreshJob=new AbortController();
      refreshBusy.value=true;
      try{
        const result=await member.refreshRows(source.value,scope.value.revision,job.signal);
        if(job!==refreshJob)return;
        lastRead.value=clockText();
        if(result.changed){
          if(result.pair)result.pair[1].readAt=new Date().toLocaleString();
          refreshedPair.value=!analysisBlocked.value?result.pair:null;
          updateMessage.value='数据已更新';
          closeComparison();
        }else updateMessage.value='无新变化';
      }catch(e){
        if(job===refreshJob)updateMessage.value=questionIssue(e,'刷新失败，请重试。');
      }finally{if(job===refreshJob){refreshBusy.value=false;refreshJob=null}}
    }
    provide('chora-live-refresh',()=>refreshNow(false));

    function refreshOverlay(){
      if(!comparison.value||category.value||historyGate.value||analysisBlocked.value)return;
      const sets=side.value===2?differences.value:null;
      mapMember.value?.component?.overlayTurns?.(overlayOn.value&&!category.value,sets);
    }
    watch([overlayOn,side,category,comparison],refreshOverlay,{flush:'post'});
    function clearMarks(){
      if(category.value)mapMember.value?.component?.markTurn?.([],side.value);
      category.value='';marked.value='';
    }
    function closeComparison(){
      clearPin();
      compareRequest?.abort();compareTicket++;clearMarks();changePair=null;
      if(comparison.value)mapMember.value?.component?.forgetTurns?.();
      comparison.value=null;compareIssue.value='';comparing.value=false;
    }
    watch(source,closeComparison,{flush:'sync'});
    async function compareNow(){
      closeComparison();evidenceRun.value='';followRun.value='';
      const a=availableFrames.value.find(f=>f.run===baseline.value);
      const latest=isLatest.value;
      let b=latest&&a?.objects?{...a,run:'@latest'}:availableFrames.value.find(f=>f.run===destination.value);
      if(latest&&!a?.objects){compareIssue.value='该轮没有对象快照，无法与最新数据对比。';return}
      if(!a||!b||a.run===b.run){compareIssue.value='请选择两个不同轮次。';return}
      if(historyGate.value||analysisBlocked.value)return;
      const ticket=compareTicket,member=mapMember.value.component;
      comparing.value=true;
      try{
        const access=await member.mapAccess(a.ref,AbortSignal.timeout(10000));
        if(ticket!==compareTicket||historyGate.value||analysisBlocked.value)return;
        if(!access.analysis||!access.view)throw Error('没有地图分析权限。');
        if(latest){
          compareRequest=new AbortController();
          const objects=await member.latestObjects(a,compareRequest.signal);
          if(ticket!==compareTicket||historyGate.value||analysisBlocked.value)return;
          b={...b,objects};
        }
        const diff=member.compareTurns(a,b);
        if(!diff)throw Error('地图未就绪，请稍后重试。');
        comparison.value={...diff,readAt:latest?new Date().toLocaleString():''};
      }catch(error){
        if(ticket===compareTicket)compareIssue.value=questionIssue(error,'对比失败，请检查数据权限。');
      }finally{if(ticket===compareTicket)comparing.value=false}
    }
    function startCompare(run){
      const list=availableFrames.value;
      const index=list.findIndex(f=>f.run===run);
      if(list.length<2||index<0)return;
      baseline.value=list[Math.max(0,index-1)].run;
      destination.value=list[Math.max(1,index)].run;
      side.value=0;overlayOn.value=true;
      void compareNow();
    }
    async function highlightTurn(key,id){
      const set=differences.value?.[key];
      if(!set?.length||id&&!set.includes(id)||replayBusy.value)return;
      revealLinkedMap();
      if(changeMode.value&&changePair){
        const pair=changePair,member=mapMember.value.component;
        const access=await member.mapAccess(pair[0].ref,AbortSignal.timeout(10000));
        if(pair!==changePair||!access.analysis||!access.view||historyGate.value||analysisBlocked.value)return;
        const ids=id?[id]:set;
        if(member.markChange(pair[key==='removed'?0:1],ids,side.value)===ids.length){
          category.value=key;marked.value=id||'';
        }
        return;
      }
      const run=key==='removed'||isLatest.value?baseline.value:destination.value;
      const ticket=compareTicket;
      if(!await playFrame(run,true))return;
      await nextTick();
      if(ticket!==compareTicket||historyGate.value||analysisBlocked.value||replayRun.value!==run)return;
      const ids=id?[id]:set;
      const count=mapMember.value?.component?.markTurn(ids,side.value,isLatest.value&&key!=='removed');
      if(count!==ids.length){notice.value='当前可见对象与对比结果不一致，请重新对比。';clearMarks();return}
      category.value=key;marked.value=id||'';
      canvas.value?.querySelector('[data-map]')?.scrollIntoView({block:'nearest'});
    }
    const evidenceRun=ref(''),followRun=ref(''),savedRows=shallowRef(new Map());
    const frozenRound=computed(()=>!!availableFrames.value.find(f=>f.run===replayRun.value)?.dataset);
    const showingObjects=computed(()=>!!availableFrames.value.find(f=>f.run===replayRun.value)?.objects);
    const frameNumber=run=>availableFrames.value.findIndex(f=>f.run===run)+1;
    function pointAnswer(run){
      if(historyGate.value||analysisBlocked.value)return;
      const proof=frames.value.find(f=>f.run===run)?.proof;
      return Array.isArray(proof)&&proof.length&&proof.every(s=>typeof s?.rule==='string'&&
        Array.isArray(s.fields)&&Array.isArray(s.counts)&&Array.isArray(s.groups)&&s.groups.length===3&&
        s.groups.every(group=>Array.isArray(group)&&group.every(row=>typeof row?.name==='string'&&
          Array.isArray(row.values)&&row.values.length===s.fields.length)))?proof:null;
    }
    function turnFor(message){
      if(blockedTurn(message.runId)||analysisBlocked.value||message.sessionId!==session.value)return null;
      const number=frameNumber(message.runId);
      if(!number)return null;
      return {number,pin:pin.value?.run===message.runId?pin.value:null,basis:evidenceFor(message.runId),hasChange:!!availableFrames.value[number-1].changeFrom,hasSnapshot:!!availableFrames.value[number-1].objects,canCompare:!!availableFrames.value[number-1].objects&&!!availableFrames.value[number===1?1:number-2]?.objects,active:message.runId===replayRun.value,busy:replayBusy.value||sending.value||!!data.value.chatBusy};
    }
    function evidenceFor(run){
      const frame=availableFrames.value.find(f=>f.run===run);
      if(!frame||historyGate.value||analysisBlocked.value)return null;
      const rows=savedRows.value.get(frame.run)??checkedTurns.value.get(frame.run)?.answer?.rows??[];
      const modes={global:'只看选区',targets:'只更新统计',view:'自由圈选',highlight:'突出选区',custom:'自定义'};
      return {number:frameNumber(frame.run),areas:frame.maps.map(m=>m.drawing?(m.drawing.kind==='rectangle'?'矩形圈选':'多边形圈选'):frame.filters.some(([k])=>k===m.id+':view')?'按视野筛选':'').filter(Boolean),rules:pointAnswer(run)?.map(s=>[s.title&&s.side+' · '+s.title+' '+s.counts.reduce((a,b)=>a+b,0)+' 条',s.rule].filter(Boolean).join(' · ')),revision:frame.revision,rows,
        objects:frame.objects?.sides?.map(rows=>rows.length),binding:frame.objects?.key,objectLabel:frame.objects?.label||'需求网格',
        readings:frame.objects?.schema===2?frame.objects.metrics.map(m=>[metricTitle(m.name),m.value==null?'—':m.value.toLocaleString('zh-CN',{maximumFractionDigits:2})]):[],
        maps:frame.maps.map((m,i)=>[frame.maps.length===2?(i?'右图':'左图'):'地图',
          modes[m.mode],m.drawing?(m.drawing.kind==='rectangle'?'矩形':'多边形'):'未圈选',
          '俯仰 '+Number(m.camera.pitch.toFixed(2))+'°','缩放 '+m.camera.zoom.toFixed(2),
          frame.filters.some(([k])=>k===m.id+':view')?'按视野筛选':'未按视野筛选'].join(' · ')),
        filters:frame.filters.filter(([,f])=>f.kind!=='view').map(([,f])=>f.label)};
    }
    const evidence=computed(()=>evidenceFor(evidenceRun.value));
    const pin=shallowRef(null);
    function clearPin(){
      if(pin.value)mapMember.value?.component?.forgetTurns?.();
      pin.value=null;
    }
    watch([source,session,historyGate,analysisBlocked],clearPin,{flush:'sync'});
    async function locateAnswer(run,kind){
      const {part,group,index}=kind;
      const frame=availableFrames.value.find(f=>f.run===run);
      const proof=pointAnswer(run)?.[part],row=proof?.groups?.[group]?.[index];
      if(!frame||!row||!await playFrame(run))return;
      revealLinkedMap();
      await nextTick();
      if(replayRun.value!==run||historyGate.value||analysisBlocked.value||source.value!==frame.ref)return;
      try{
        if(!mapMember.value?.component?.locateProof?.(frame,part,group,index))throw Error('missing');
        pin.value={run,part,group,index,label:[proof.side==='地图'?'':proof.side,proof.title,row.name,row.time].filter(Boolean).join(' · ')};
      }catch{notice.value='无法定位此点，请检查地图版本或重新提问。'}
    }
    async function turnAction(message,kind){
      const turn=turnFor(message);
      if(!turn||turn.busy)return;
      const run=message.runId;
      if(kind?.type==='point')return locateAnswer(run,kind);
      if(kind==='changes'){
        const f=availableFrames.value[turn.number-1];
        if(f.changeFrom)await openChange([f.changeFrom,{...(f.changeTo??f),run:'@latest'}]);
        return;
      }
      if(kind==='latest'&&turn.hasSnapshot){
        baseline.value=run;destination.value='@latest';side.value=0;overlayOn.value=true;
        void compareNow();return;
      }
      if(kind==='compare'){startCompare(run);return}
      if(kind==='basis'){
        closeComparison();
        evidenceRun.value=evidenceRun.value===run?'':run;
        return;
      }
      if(!await playFrame(run,false,true))return;
      if(kind==='follow'){
        followRun.value=run;
        folded.value=false;wide.value=false;
        await nextTick();
        const input=dialogue.value?.querySelector('form.composer textarea');
        input?.focus();
      }
    }
    const pendingFrames=new Map();
    let playback=0,appending=false;
    let roundPagesCache=new Map();
    const temporaryFrames=new Map(),temporaryRuns=shallowRef(new Set());
    let preferCurrent=false;
    function resetReplay(){
      temporaryFrames.clear();temporaryRuns.value=new Set();
      roundPagesCache=new Map();
      preferCurrent=false;
      savedRows.value=new Map();
      closeComparison();
      evidenceRun.value='';followRun.value='';
      playback++;replayRun.value='';frames.value=[];replayBusy.value=false;
    }
    watch(session,(_,previous)=>{
      // A completion observed after returning belongs to server history, not the live composer.
      pendingFrames.delete(previous);
      askedVersion=undefined;
      resetReplay();
    },{flush:'sync'});
    onBeforeUnmount(()=>{resetReplay();pendingFrames.clear()});
    const replayFailure='未能回放，请核对发布版本、数据和权限。历史核算表仍按提问时显示。';
    async function playFrame(run,keepComparison=false,announce=false){
      clearPin();
      if(!keepComparison)closeComparison();
      const frame=availableFrames.value.find(f=>f.run===run);
      const member=mapMember.value?.component;
      if(!frame||historyGate.value||analysisBlocked.value||!member)return;
      if(announce)revealLinkedMap();
      evidenceRun.value='';followRun.value='';
      refreshJob?.abort();refreshJob=null;refreshBusy.value=false;
      const ticket=++playback;
      replayBusy.value=true;
      try{
        const grant=await member.mapAccess(frame.ref,AbortSignal.timeout(10000));
        if(!grant.analysis||!grant.view)throw Error('无法核实地图分析权限。');
        if(ticket!==playback||historyGate.value||source.value!==frame.ref||analysisBlocked.value)return;
        const hydrated=await replayRound(applicationFiles,session.value,data.value.agentId,frame);
        const resume=interruptedView;
        const display=!announce&&resume?.run===run&&resume.ref===frame.ref&&resume.revision===hydrated.revision
          ?{...hydrated,maps:resume.maps,filters:resume.filters}:hydrated;
        for(let i=0;i<150;i++){
          if(ticket!==playback||historyGate.value||source.value!==frame.ref||analysisBlocked.value)return;
          const before=announce?member.captureView?.(frame.ref):null;
          if(member.replayView(display)){
            interruptedView=undefined;
            preferCurrent=false;replayRun.value=run;
            if(notice.value===replayFailure)notice.value='';
            if(announce){
              const same=before&&['maps','filters'].every(key=>JSON.stringify(before[key])===JSON.stringify(frame[key]));
              clearReplayHint();
              replayHint.value=same?'切换前的视角、筛选和选区已与本轮一致。':'已恢复第 '+frameNumber(run)+' 轮的视角、筛选和选区。';
              replayTimer=setTimeout(clearReplayHint,6000);
            }
            return true;
          }
          await new Promise(resolve=>setTimeout(resolve,200));
        }
        throw Error('地图未就绪。');
      }catch{
        if(ticket===playback){
          replayRun.value='';
          notice.value=replayFailure;
          await member.latestView?.();
        }
      }finally{if(ticket===playback)replayBusy.value=false}
    }
    const refreshLabels={0:'手动刷新',10:'每 10 秒',30:'每 30 秒',60:'每分钟',300:'每 5 分钟'};
    const replayHint=ref('');
    let replayTimer;
    function clearReplayHint(){clearTimeout(replayTimer);replayHint.value=''}
    watch(replayRun,clearReplayHint,{flush:'sync'});
    onBeforeUnmount(clearReplayHint);
    function chooseReplay(run){
      if(!replayBusy.value)void playFrame(run==='@reset'?replayRun.value:run,false,true);
    }
    async function latestView(){
      preferCurrent=true;
      closeComparison();
      evidenceRun.value='';followRun.value='';
      playback++;replayBusy.value=false;replayRun.value='';
      await mapMember.value?.component?.latestView?.();
    }
    watch([availableFrames,historyGate,()=>mapMember.value?.component],([items,gate,member])=>{
      if(!member||replayBusy.value)return;
      if(preferCurrent||appending||pendingFrames.has(session.value)||gate||!items.length||items.some(f=>f.run===replayRun.value))return;
      const latest=items.find(f=>f.run===interruptedView?.run&&f.ref===interruptedView.ref)??items.at(-1);
      if(!readingPosition&&latest.request&&!narrow.value&&!standalone.value)folded.value=false;
      void playFrame(latest.run);
    },{flush:'post'});
    async function presentFrame(event,member,ref){
      const id=event.sessionId,agent=data.value.agentId,task=pendingFrames.get(id);
      pendingFrames.delete(id);
      let frame,rows;
      if(task?.view?.ref===ref&&(!task.session||task.session===id)){
        // Read the conversation receipt for immediate display. The server already has the snapshot.
        const chatMember=await instance.memberContext('chat');
        const reply=await chatMember.data.read('history',{});
        const history=reply.value;
        if(history?.session?.id===id&&history.session.agentId===agent){
          rows=historicalPairs(history,id,agent).get(event.runId)?.answer.rows;
          const body=history.messages.find(m=>m.runId===event.runId&&m.message.role==='user')?.message.content;
          const text=Array.isArray(body)?body.filter(p=>p.type==='text').map(p=>p.text).join(''):body;
          if(typeof text==='string'&&(text===task.text||text.startsWith(task.text+'\n\n')))frame={...task.view,question:task.question,run:event.runId};
        }
      }
      if(!task)await member.rememberAnalysis(id,agent,ref);
      if(frame&&session.value===id&&source.value===ref&&replayRun.value!==frame.run&&!historyGate.value&&!analysisBlocked.value){
        preferCurrent=true;followRun.value='';
        if(rows)savedRows.value=new Map(savedRows.value).set(frame.run,rows);
        closeComparison();
        // Adding a just-saved turn must not move a map adjusted while the answer streamed.
        if(replayRun.value===task?.originRun&&replayRun.value)replayRun.value=frame.run;
        if(!frames.value.some(f=>f.run===frame.run)){
          appending=true;frames.value=[...frames.value,frame];
          await nextTick();appending=false;
        }
      }
      if(frame?.changeFrom&&session.value===id&&source.value===ref)
        await openChange([frame.changeFrom,{...(frame.changeTo??frame),run:'@latest'}]);
      if(task&&!frame&&session.value===id)retryAccess.value++;
    }
    const checkedTurns=shallowRef(new Map());
    const savingAnswers=ref(new Set());
    watch(session,()=>{checkedTurns.value=new Map()});
    function gridCorrection(message){
      if(blockedTurn(message.runId)||!message.sessionId||message.sessionId!==session.value)return '';
      const proof=pointAnswer(message.runId);
      if(proof){
        const selected=proof.some(s=>s.answerIndices?.length||s.groups.some(rows=>rows.some(r=>r.mention)));
        const frame=frames.value.find(f=>f.run===message.runId);
        const stats=layerStatistics(proof,frame?.question??checkedTurns.value.get(message.runId)?.question,message.text);
        return {proof,selected,stats,difference:pointMeanDifference(frame),expand:!!frame?.expandPoints};
      }
      const turn=checkedTurns.value.get(message.runId);
      if(turn?.answer)return turn.answer;
      if(turn?.question){
        if(savingAnswers.value.has(message.runId))return '';
        return {restore:()=>{
          if(message.sessionId===session.value&&!blockedTurn(message.runId))prompt(turn.question);
        }};
      }
      return turn?gridAnswerCheck(turn.report,turn.tab,message.text):'';
    }
    async function linkAnswer(event,version){
      if(!version||!hasArea.value||scope.value.version!==version)return;
      const member=await instance.memberContext('chat');
      const reply=await member.data.read('history',{});
      if(event.sessionId!==session.value||scope.value?.version!==version)return;
      if(reply.status!=='ready'){notice.value='未能核对本轮问题，请从地图选择结果分类。';return}
      const pair=pairReceipt(reply.value,event,data.value.agentId,scope.value);
      if(pair){
        checkedTurns.value=new Map(checkedTurns.value).set(event.runId,{answer:pair});
        return;
      }
      const tab=questionTab(reply.value,event.sessionId,data.value.agentId,event.runId);
      if(Object.hasOwn(gridTabs,tab)&&(!gridReport.value||gridReport.value.issue))return;
      if(reply.value.session?.id!==event.sessionId||reply.value.session.agentId!==data.value.agentId)return;
      const zone=gridBasis.value&&zoneQuestion(reply.value,event.runId,gridReport.value,tab);
      if(gridBasis.value&&(zone||Object.hasOwn(gridTabs,tab))){
        const turns=new Map(checkedTurns.value);
        turns.set(event.runId,{report:gridReport.value,tab,answer:zone?.answer});
        checkedTurns.value=turns;
      }
      if(zone){
        if(zone.highlight)await focusGrid(zone.tab,null,zone.zone);
        return;
      }
      if(tab)await change({analysisFocus:JSON.stringify({version,tab,run:event.runId})});
    }
    let lastInterruption='';
    function interruptionNotice(message){
      lastInterruption=message;
      notice.value=message;
    }
    async function explainInterruption(event,task){
      const ref=source.value;
      const current=()=>session.value===event.sessionId&&source.value===ref&&!closedMap.value&&!analysisBlocked.value&&
        !historyGate.value&&!pendingFrames.has(event.sessionId)&&!sending.value;
      const fallback='本次分析未完成，原地图已保留。请查看对话后重试。';
      interruptionNotice(fallback);
      try{
        const member=await instance.memberContext('chat');
        const reply=await member.data.read('history',{});
        if(!current()||notice.value!==fallback||reply.status!=='ready'||reply.value.session?.id!==event.sessionId)return;
        const run=reply.value.runs?.find(r=>r.id===event.runId);
        if(!run||run.status!=='stopped')return;
        const message=interruptionText(run);
        if(!message)return;
        const restore=task?.view?.ref===ref&&task.question&&!data.value.draft;
        if(restore)await change({draft:task.question});
        if(current()&&notice.value===fallback)interruptionNotice(message+'原地图已保留。'+(restore&&data.value.draft===task.question?'问题已放回输入框。':''));
      }catch{
        if(current()&&notice.value===fallback)interruptionNotice('本次分析未完成，暂时无法读取结束原因。请重开会话查看。');
      }
    }
    let draftQuestion;
    watch(source,()=>{draftQuestion=null});
    function complete(event){
      void releaseQuestion(event?.sessionId);
      if(stopping&&event?.sessionId===stopping.id)dismissStop();
      directory.refreshHistory();
      if(hiddenVerificationTurn(event?.sessionId,event?.runId)||designRuns.value.has(event?.sessionId+':'+event?.runId))return;
      if(activeDesign?.dispatching&&event?.sessionId===activeDesign.sid){activeDesign.early.push(event);return}
      if(event?.sessionId!==session.value||closedMap.value||analysisBlocked.value)return;
      const draft=draftQuestion;
      draftQuestion=null;
      if(draft&&draft.ref===source.value&&(!draft.session||draft.session===event.sessionId)&&draft.agent===data.value.agentId){
        const id=event.sessionId;
        void recordOperation(id,draft.agent,event.runId,draft.ref);
      }
      const interrupted=pendingFrames.get(event.sessionId);
      if(!event.ok)pendingFrames.delete(event.sessionId);
      if(event.ok&&/^(live|board)-/.test(source.value)){
        const id=event.sessionId,ref=source.value;
        if(!boundMaps.has(id))boundMaps.set(id,new Set());
        boundMaps.get(id).add(ref);
        if(!recentRunBindings.has(id))recentRunBindings.set(id,new Map());
        recentRunBindings.get(id).set(event.runId,ref);
        retryAccess.value++;

        savingAnswers.value.add(event.runId);
        presentFrame(event,mapMember.value.component,ref)
          .finally(()=>savingAnswers.value.delete(event.runId))
          .catch(()=>{if(session.value===id)notice.value='分析来源未能保存，请重新核实会话关联。'});
      }
      instance.refreshObjects().catch(problem);
      if(editTask&&(!editTask.sid||editTask.sid===event.sessionId)){
        const task=editTask;editTask=null;
        void receiveEdit(event,task).catch(problem);
        return;
      }
      if(event.ok&&event.sessionId===session.value&&!standalone.value&&event.artifacts?.some(f=>
         f.sessionId===event.sessionId&&f.runId===event.runId&&/^outputs\/chora-tiles-[a-f0-9-]{36}\.json$/.test(f.path))){
        const viewer=previewMember.value?.component;
        notice.value='正在复核私有瓦片和地图权限…';
        if(viewer?.saveChatTiles){
          viewer.saveChatTiles(event,data.value.agentId).then(message=>{
            if(session.value===event.sessionId)notice.value=message||'未确认本轮状态，未保存瓦片。';
          }).catch(()=>{if(session.value===event.sessionId)notice.value='请核对会话和私有文件权限，重试瓦片请求。'});
        }else notice.value='请刷新工作区后重试瓦片请求。';
      }
      if(event.ok)generatedHere.add(event.sessionId+':'+event.runId);
      recordExplore(event);
      const results=mapResults(event,session.value);
      if(event.ok&&event.sessionId&&!standalone.value&&(!indexing.value||results.length)&&(!publishedMap(source.value)||results.length)){
        retryAccess.value++;
        void restoreEdit(event.sessionId,true,results);
      }
      if(!results.length){
        if(event.ok===false)void explainInterruption(event,interrupted);
        if(event.ok===true)void linkAnswer(event,askedVersion).catch(problem);
        return;
      }
      if(standalone.value){notice.value='当前页面仅展示已发布地图。';return}
      recentRun.value={runId:event.runId,results};
      for(const ref of new Set(results))
        void enqueuePreview({...event,messageId:ref},{ref},eagerThumbnails.signal,true)
          .catch(error=>{if(!eagerThumbnails.signal.aborted&&event.sessionId===session.value)problem(error)});
      if(mode.value==='chat'){pending.value=[];return}
      pending.value=results;
      if(detail.value){notice.value='分析已生成新地图，点击标题查看。';return}
      if(mode.value==='library'){notice.value='新地图已生成，可在下方打开。';return}
    }
    const pickedMap=ref(''),cardRefs=shallowRef([]);
    watch([session,source],()=>{pickedMap.value=''}, {flush:'sync'});
    const selectedMap=computed(()=>!!source.value&&pickedMap.value===source.value);
    const hasMapCard=computed(()=>cardRefs.value.includes(source.value));
    const dialogue=ref(null);
    const focusMaps=ref(false);
    watch([source,editing,visible],()=>{focusMaps.value=false});
    const scrollPane=()=>dialogue.value?.querySelector?.('.sdk-agent-chat .scroller');
    function saveWorkspace(){
      const position=readPosition();
      if(position)directory.saveWorkspace(session.value,position);
    }
    function readPosition(){
      if(offline.value)return;
      if(accountChanged.value||historyGate.value||standalone.value||editing.value||mode.value==='library')return;
      const pane=scrollPane();
      if(!pane)return;
      const turns=[...pane.querySelectorAll('.user-turn')],top=pane.getBoundingClientRect().top;
      const bottom=Math.max(0,pane.scrollHeight-pane.clientHeight-pane.scrollTop);
      const anchor=bottom<pane.clientHeight?turns.length:turns.findLastIndex(n=>n.getBoundingClientRect().top<=top);
      const distance=anchor===turns.length?bottom:anchor<0?0:top-turns[anchor].getBoundingClientRect().top;
      return {id:session.value,open:visible.value,fold:folded.value,width:width.value,
        scroll:Math.max(0,pane.scrollTop),turns:turns.length,anchor,distance};
    }
    let readingPosition;
    watch(directory.workspace,w=>{
      if(!w||w.id!==session.value||standalone.value||editing.value||location.hash.includes('sourceRef=')&&performance.getEntriesByType('navigation')[0]?.type!=='reload')return;
      preferred.value=w.width;
      if(source.value){
        mode.value=w.open?initialView(source.value):'chat';
        folded.value=w.fold;
      }
      readingPosition=w;
      nextTick(restoreReading);
    },{flush:'post'});
    let resumeTimer;
    watch([historyGate,frames,directory.workspace,replayBusy,replayRun,visible,folded,offline,scope],()=>{
      clearTimeout(resumeTimer);
      if(!readingPosition||historyGate.value)return;
      nextTick(restoreReading);
      resumeTimer=setTimeout(restoreReading,450);
    },{flush:'post'});
    onBeforeUnmount(()=>{
      clearTimeout(resumeTimer);
    });
    function restoreReading(){
      const w=readingPosition,pane=scrollPane();
      if(!w||w.id!==session.value||offline.value||historyGate.value||!pane?.clientHeight||
        pane.querySelectorAll('.user-turn').length!==w.turns)return;
      const node=pane.querySelectorAll('.user-turn')[w.anchor];
      pane.scrollTop=w.anchor===w.turns?pane.scrollHeight-pane.clientHeight-w.distance:
        node?pane.scrollTop+node.getBoundingClientRect().top-pane.getBoundingClientRect().top+w.distance:w.scroll;
    }
    onMounted(()=>window.addEventListener('pagehide',saveWorkspace));
    onBeforeUnmount(()=>window.removeEventListener('pagehide',saveWorkspace));
    watch(session,()=>{readingPosition=null},{flush:'sync'});
    let observer,sizing;
    // 跟随本次提交，历史会话加载、后台回复和用户主动翻阅不触发定位。
    let turnFollow,turnSize;
    function stopFollowing(){
      turnSize?.disconnect();
      turnFollow=null;
    }
    function followSubmission(){
      const pane=dialogue.value;
      if(!pane?.querySelectorAll)return;
      stopFollowing();
      turnFollow={count:pane.querySelectorAll('.sdk-agent-chat .user-turn').length};
    }
    function alignQuestion(){
      const pane=dialogue.value;
      if(!turnFollow||!pane||historyGate.value)return;
      if(pane.querySelector('.send-error,.load-error'))return stopFollowing();
      const scroller=pane.querySelector('.sdk-agent-chat .scroller');
      const thread=scroller?.querySelector('.thread');
      if(!thread||!scroller.clientHeight)return;
      const turns=thread.querySelectorAll('.user-turn');
      if(turns.length<=turnFollow.count)return;
      const last=turns[turns.length-1];
      const pending=last.querySelector('.user-bubble.pending');
      // 仅合并本次提交后同时出现的回执与待发气泡，保留历史中的同文追问。
      const receipt=pending&&turns.length>turnFollow.count+1?turns[turns.length-2]:null;
      const duplicate=!!receipt&&receipt.querySelector('.user-bubble:not(.pending)')?.textContent===pending.textContent;
      last.toggleAttribute('data-chora-pending-copy',duplicate);
      const target=duplicate?receipt:last;
      if(turnFollow.thread!==thread){
        turnFollow.thread=thread;
        turnSize?.disconnect();
        turnSize??=new ResizeObserver(alignQuestion);
        turnSize.observe(thread);
        turnSize.observe(scroller);
      }
      // 只滚动消息列表。沿用会话组件的顶部留白，短回答也给新问题留足定位空间。
      const gap=parseFloat(getComputedStyle(thread).paddingTop)||0;
      const top=target.getBoundingClientRect().top;
      const tail=thread.getBoundingClientRect().bottom-top;
      const room=Math.max(0,scroller.clientHeight-gap-tail)+'px';
      if(scroller.style.getPropertyValue('--chora-turn-room')!==room)
        scroller.style.setProperty('--chora-turn-room',room);
      if(turnFollow.reading)return;
      const delta=top-scroller.getBoundingClientRect().top-gap;
      if(Math.abs(delta)>=1)scroller.scrollTop+=delta;
    }
    let restoredAnswer=false;
    function resumeAnswer(){
      if(restoredAnswer||turnFollow||readingPosition||historyGate.value)return;
      const pane=scrollPane();
      const turns=pane?.querySelectorAll('.thread > .user-turn');
      if(!turns||turns.length<2)return;
      const last=turns[turns.length-1];
      const choice=pane.querySelector('.chora-answer-options');
      const card=Array.from(pane.querySelectorAll('.chora-map-card')).at(-1);
      if(!choice||!card||!(choice.compareDocumentPosition(last)&4)||!(last.compareDocumentPosition(card)&4))return;
      restoredAnswer=true;
      pane.scrollTop+=last.getBoundingClientRect().top-pane.getBoundingClientRect().top;
    }
    function readerScroll(event){
      readingPosition=null;
      if(event.type==='keydown'&&!['PageUp','PageDown','Home','End','ArrowUp','ArrowDown',' '].includes(event.key))return;
      restoredAnswer=true;
      if(turnFollow&&event.target.closest?.('.scroller,.to-bottom'))turnFollow.reading=true;
    }
    watch(session,()=>{restoredAnswer=false},{flush:'sync'});
    const analysisOnly=ref(false);
    watch(session,()=>{analysisOnly.value=false},{flush:'sync'});
    function markCards(){
      // A session reset can remove the chat subtree before this queued callback.
      if(!dialogue.value)return;
      resumeAnswer();
      if(readingPosition)restoreReading();
      const refs=Array.from(dialogue.value.querySelectorAll('.chora-map-card[data-chora-ref]'),el=>el.dataset.choraRef);
      if(refs.length!==cardRefs.value.length||refs.some((item,i)=>item!==cardRefs.value[i]))cardRefs.value=refs;
      if(submitView.value&&!historyGate.value&&dialogue.value.querySelector(
        '.sdk-agent-chat .user-bubble:not(.pending),.sdk-agent-chat .send-error,.sdk-agent-chat .load-error'
      ))submitView.value=null;
      for(const node of dialogue.value.querySelectorAll('.user-bubble')){
        const prompt=historyPrompt(node.textContent);
        if(prompt){
          if(['mapQuestion','pointFacts','comparison','changeFacts'].includes(prompt.kind))
            node.closest('.user-turn')?.setAttribute('data-chora-analysis','');
          if(prompt.kind==='comparison'||prompt.kind==='pointFacts'&&node.textContent.includes('以下统计基于当前范围全部记录'))
            node.closest('.user-turn')?.setAttribute('data-chora-calculated','');
          node.textContent=prompt.label;
          if(['design','edit','stats','cards'].includes(prompt.kind))
            node.closest('.user-turn')?.setAttribute('data-chora-design-request','');
          if(prompt.kind==='edit')legacyEdit.value=true;
        }
      }
      // SDK notifications can sit between the user turn and its response.
      for(const turn of dialogue.value.querySelectorAll('.user-turn[data-chora-analysis]')){
        let next=turn.nextElementSibling;
        while(next?.classList.contains('agent-notification'))next=next.nextElementSibling;
        if(next?.classList.contains('response'))next.setAttribute('data-chora-analysis','');
      }
      const turns=dialogue.value.querySelectorAll('.thread > .user-turn');
      analysisOnly.value=turns.length>0&&Array.from(turns).every(turn=>turn.hasAttribute('data-chora-analysis'));
      alignQuestion();
      for(const node of dialogue.value.querySelectorAll('.response-text p > span:only-child')){
        if(!node.dataset.choraMapHref&&/^打开地图\s*↗?$/.test(node.textContent.trim())){
          node.setAttribute('role','button');
          node.tabIndex=0;
          node.classList.add('chora-open-map');
        }
      }
    }
    watch([historyReader,session],([available])=>{
      if(!available||switching||closedMap.value||!session.value||indexing.value||recovered.value.length)return;
      // Deep links already have a selected map. Load the choices without rebinding it.
      void restoreEdit(session.value,!!source.value);
    },{flush:'post'});
    onMounted(()=>{
      const root=content.value.closest('.chora-home');
      const recover=workspaceReturn(mapPaths[0]);
      function measure(){
        const shown=root.getClientRects().length>0;
        if(recover(location.hash,shown,root.isConnected,standalone.value)){
          // An explicit empty query opens the default view instead of restoring the previous map.
          const clean=ready();
          location.replace('#'+mapPaths[0]+(clean?'?':''));
          if(clean)ask();
        }
        if(!shown)return;
        const small=root.clientWidth<=760;
        if(compact.value!==small)rail.value=!small;
        if(editing.value&&root.clientWidth<1140)rail.value=false;
        compact.value=small;
        available.value=content.value.clientWidth;
        if(available.value<800&&!narrow.value&&visible.value)folded.value=true;
        narrow.value=available.value<800;
      }
      measure();
      sizing=new ResizeObserver(measure);
      sizing.observe(root);sizing.observe(content.value);
      for(const type of ['wheel','touchstart','pointerdown','keydown'])
        dialogue.value.addEventListener(type,readerScroll,{capture:true,passive:true});
      observer=new MutationObserver(markCards);
      observer.observe(dialogue.value,{childList:true,subtree:true,characterData:true});
      markCards();
    });
    onBeforeUnmount(()=>{
      stopFollowing();
      for(const type of ['wheel','touchstart','pointerdown','keydown'])
        dialogue.value?.removeEventListener(type,readerScroll,true);
      observer?.disconnect();sizing?.disconnect();
    });
    function keyCard(event){
      if(historyBox.value?.open||stopBox.value?.open||dialog.value?.open||plansBox.value?.open||event.target.closest?.('.chora-point-choice,.chora-point-pages select'))return;
      if(event.key==='Escape'){
        if(browserFull.value)return;
        if(picking.value){event.stopPropagation();cancel();return}
        if(wide.value)wide.value=false;
        else if(compact.value&&rail.value)rail.value=false;
        else if(split.value&&(detail.value||narrow.value))folded.value=true;
      }
      if((event.key==='Enter'||event.key===' ')&&event.target.closest?.('.chora-open-map, [data-chora-map-href]'))follow(event);
    }
    async function reveal(value){
      const current=source.value===value&&visible.value;
      await open(value);
      if(source.value!==value)return;
      await nextTick();
      canvas.value?.scrollTo({top:0});
      canvas.value?.focus({preventScroll:true});
      if(current)notice.value='这张地图已在右侧打开，已保留当前筛选和选区。';
    }
    function follow(event){
      if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
      if(standalone.value)return;
      const restored=event.target.closest?.('[data-chora-map-href]');
      const card=event.target.closest?.('.chora-open-map');
      if(card&&!restored){
        event.preventDefault();
        event.stopPropagation();
        const title=card.closest('.node-slot')?.previousElementSibling?.textContent.trim();
        if(title)void reopen(title);
        else notice.value='无法确认地图标题，请从原回答或“我的地图”打开。';
        return;
      }
      const href=restored?.dataset.choraMapHref??event.target.closest?.('a')?.getAttribute('href');
      const address=workspaceHref(href,mapPaths,session.value)??(href?.startsWith('/applications/')?'#'+href:href);
      const grant=address&&mapGrants.value.get(linkedRef(address));
      if(grant&&!grant.view){
        event.preventDefault();event.stopPropagation();
        notice.value='本地图已下架、无查看权限或暂不可核实。';return;
      }
      if(restored&&address.startsWith('#'+mapPaths[0]+'?sourceRef=')&&standaloneMap(address)){
        event.preventDefault();
        event.stopPropagation();
        window.open(address,'_blank','noopener');
        return;
      }
      if(address==='#'+mapPaths[1]||address==='#'+mapPaths[0]){
        event.preventDefault();
        event.stopPropagation();
        browse();
        return;
      }
      const link=event.target.closest('a');
      if(link?.target==='_blank'&&!mapPaths.some(path=>address?.startsWith('#'+path+'?sourceRef=')))return;
      const value=mapLink(address,mapPaths[0],session.value)||mapLink(address,mapPaths[1],session.value);
      if(!value)return;
      event.preventDefault();
      event.stopPropagation();
      if(event.target.closest('.chora-dialogue'))void reveal(value);
      else void open(value,true,link?.dataset.choraEdit==='true');
    }
    const exampleBox=ref(null),example=ref('');
    function prompt(text){
      if(!data.value.draft)return void change({draft:text});
      example.value=text;
      exampleBox.value.showModal();
    }
    function applyExample(append){
      const draft=append&&data.value.draft?data.value.draft+'\n'+example.value:example.value;
      exampleBox.value.close();
      void change({draft});
    }
    function historyLabel(row){
      if(row.label && row.label!=='未命名会话')return row.label;
      const stamp=Date.parse(row.fields.updatedAt);
      return Number.isFinite(stamp)?'会话 · '+new Date(stamp).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'未命名会话';
    }
    const gridTabs={leftOnly:'左侧独有',common:'两侧共有',rightOnly:'右侧独有'};
    const gridReport=computed(()=>scope.value?.gridComparison);
    const gridBasis=computed(()=>gridFormula(gridReport.value));
    const gridFocus=computed(()=>{
      let action;
      try{action=JSON.parse(data.value.analysisFocus||'null')}catch{return null}
      return action&&action.version===scope.value?.version&&(action.tab==='all'||Object.hasOwn(gridTabs,action.tab))?action:null;
    });
    const direction=computed(()=>gridReport.value?.evidence?.direction);
    const zoneTab=computed(()=>gridFocus.value?.tab||'all');
    const zones=computed(()=>zoneRows(direction.value,zoneTab.value));
    const gridIds=computed(()=>gridFocus.value?.zone?
      zones.value.find(g=>g.name===gridFocus.value.zone)?.ids??[]:gridReport.value?.[zoneTab.value]??[]);
    const lon=ref(''),lat=ref(''),radius=ref(0),parts=ref(8),ruleForm=ref(false),ruleError=ref('');
    const options=shallowRef([]),storeMessage=ref(''),picking=ref(false),showGuide=ref(true),origin=ref('');
    const appliedOrigin=ref('');
    const cancel=()=>{picking.value=false};
    const pick=(point,label='地图取点')=>{
      [lon.value,lat.value]=point;origin.value=label;cancel();ruleError.value='';showGuide.value=true;
    };
    function chooseSite(e){
      const option=options.value[e.target.value];
      if(option)pick([option.x,option.y],option.kind+' · '+option.name);
      e.target.value='';
    }
    function startPick(){
      picking.value=!picking.value;
      if(picking.value)canvas.value?.querySelector('.maplibregl-canvas')?.scrollIntoView({block:'center'});
    }
    const guideOpen=computed(()=>split.value&&ruleForm.value&&!!gridBasis.value);
    watch(guideOpen,open=>{if(!open)cancel()});
    const preview=computed(()=>{
      if(!visible.value||!gridBasis.value)return null;
      const d=direction.value;
      const draft=guideOpen.value;
      const rule=draft?{center:[lon.value,lat.value],radius:radius.value,parts:parts.value}:d?.method==='bearing'?d:null;
      const valid=rule&&rule.center.every(Number.isFinite)&&Math.abs(rule.center[0])<=180&&Math.abs(rule.center[1])<90&&
        Number.isFinite(rule.radius)&&rule.radius>=0;
      const taking=draft&&picking.value;
      return taking||valid&&showGuide.value?{rule:valid&&showGuide.value?rule:null,picking:taking,pick,cancel}:null;
    });
    provide('chora-direction-guide',{open:guideOpen,source,version:computed(()=>scope.value?.version),options,message:storeMessage,preview});
    watch(source,()=>{origin.value='';appliedOrigin.value='';showGuide.value=true;ruleForm.value=false;lon.value='';lat.value='';radius.value=0;parts.value=8;ruleError.value=''});
    async function setRule(field){
      const center=[lon.value,lat.value];
      if(!field&&(!center.every(Number.isFinite)||Math.abs(center[0])>180||Math.abs(center[1])>=90||
        !Number.isFinite(radius.value)||radius.value<0)){
        ruleError.value='经度范围为 ±180°，纬度须在两极之间，半径不能为负。';return;
      }
      const rule=field?null:{center,radius:radius.value,parts:parts.value};
      if(!scope.value||!gridBasis.value)return;
      const action={tab:'directionRule',rule,version:scope.value.version,request:crypto.randomUUID()};
      if(await change({analysisFocus:JSON.stringify(action)})){appliedOrigin.value=field?'':origin.value;ruleForm.value=false;ruleError.value=''}
    }
    function focusGrid(tab,grid,zone){
      if(!gridReport.value||gridReport.value.issue||!scope.value)return;
      revealLinkedMap();
      return change({analysisFocus:JSON.stringify({tab,grid,zone,version:scope.value.version,request:crypto.randomUUID()})});
    }
    const instant=ref(null),fast=ref(true);
    watch([session,source,()=>scope.value?.version],()=>{instant.value=null;cancel()});
    const facts=computed(()=>/^live-[a-f0-9]{32}$/.test(source.value)?pairFacts(scope.value):null);
    const canReplay=computed(()=>/^(?:live|board)-[a-f0-9]{32}$/.test(source.value)&&scope.value?.analysis!==false&&
      !!scope.value?.version&&!scope.value.issue&&!!mapMember.value?.component?.captureView);
    const sending=ref(false);
    async function stageQuestion(view,id,agentId,valid){
      let sid=id;
      if(!sid){
        const create=()=>{
          if(!valid(id))throw Error();
          return createChat(agentId);
        };
        sid=smart.value?await createSmart(smart.value.origin,agentId,create):await create();
        if(typeof sid!=='string'||!sid)throw Error('未能创建会话');
      }
      if(!valid(id))return;
      const request=crypto.randomUUID();
      let temporary=false;
      try{
        await mapMember.value.component.rememberAnalysis(sid,agentId,view.ref);
        if(!valid(id))return;
        await saveRound(applicationFiles,sid,agentId,view,request);
      }catch(error){
        if(error.status!==413&&error.code!=='FILE_QUOTA_EXCEEDED')throw error;
        temporary=true;
      }
      if(!valid(id))return;
      if(!id){
        if(!await change({sessionId:sid,sessionTarget:{className:'platform:AgentSession',primaryKey:sid}}))return;
        await nextTick();
      }
      return {sid,request,temporary};
    }
    async function sendComparison(question,input){
      let id=session.value;
      const current=facts.value,version=scope.value?.version,ref=source.value,agent=chat.value?.component;
      const agentId=data.value.agentId,submitted=input.value;
      const valid=sid=>!!dialogue.value&&source.value===ref&&session.value===sid&&data.value.agentId===agentId&&
        !analysisBlocked.value&&mapChat.value&&input.value===submitted&&agent===chat.value?.component&&!agent.busy;
      sending.value=true;
      try{
        const access=await mapMember.value.component.mapAccess(ref,AbortSignal.timeout(10000));
        if(!access.view||!access.analysis||analysisBlocked.value||historyGate.value){
          notice.value='无法确认地图分析权限，问题未发送。';return;
        }
        if(source.value!==ref||session.value!==id||!mapChat.value||version!==scope.value?.version||current?.text!==facts.value?.text||
          input.value.trim()!==question||agent!==chat.value?.component||agent.busy||data.value.chatBusy){
          notice.value='地图或问题已变化，请核对后重新发送。';return;
        }
        const listPoints=/占比|百分之几|比例|记录数|数量|点位数|均值|平均|合计|总和|总数|中位数|多少|第\s*\d|超过|高于|低于|大于|小于|不少于|不超过|排名|排行|最少|最多|点位|站点|观测记录|列表|清单|逐条|名单|各层|每层|每个图层|各图层|分别列|哪些点|列出|有哪些可见图层|哪个|哪家|哪座|哪所|哪处|排名|最[高低大小远近]|前[一二三四五六七八九十0-9]/.test(question);
        const wantsList=/逐一|各自|逐项|列出|清单|名单|列表|逐条|逐个|哪些点|有哪些|按图层|每个图层|各图层|所有站点/.test(question);
        const explain=(!current?.text||listPoints)&&!/变化|变动|新增|减少|移位|移动了|位置变|数值变/.test(question)&&
          (listPoints||/哪[些几]|哪一|分别|其他|其它|其余|剩下|逐[个点条一]|为什么|为何|原因|依据|条件|标准|符合|满足|达标|不合格|没通过|名单|列出|具体|理由|怎么判|这[几两三四五个]|标红|红[色点]|高亮|选中|入选|判定|没选|达不到|不够/.test(question));
        if(replayRun.value&&!frozenRound.value){notice.value='这轮未保存完整数据，请返回最新地图后再提问。';return}
        const view=mapMember.value.component.captureView?.(ref,explain||!current?.text,true);
        if(view&&!view.dataset){notice.value='请刷新页面以启用完整地图快照。';return}
        if(!view){notice.value='地图尚未就绪，请等待地图加载完成并结束圈选后发送。';return}
        if(view.proof)view.proof=pointUnits(view.proof,view.objects,scope.value.metrics);
        const named=mentionedPoints(view.proof,question);
        if(named)view.proof=named;
        if(!explain&&!named)delete view.proof;
        if(view.proof)for(const s of view.proof){
          const {selected,totals,rankingInfo,answers}=pointReport(s,question);
          if(answers?.length)s.answers=answers;
          if(rankingInfo)s.rankingInfo=rankingInfo;
          if(totals?.length)s.computedTotals=totals;
          if(selected.length)s.answerIndices=selected.map(r=>r.index);
        }
        const currentFacts=()=>pointFacts(scope.value,{...view,pointQuestion:question});
        let details=(named||listPoints)&&view.proof?.length?currentFacts():current?.text||currentFacts();
        if(!details)delete view.proof;
        if(view.proof)view.expandPoints=wantsList;
        if(/变化|变动|新增|减少|移位|移动了|位置变|数值变/.test(question)){
          delete view.proof;
          const member=mapMember.value.component;
          let pair=changePair??refreshedPair.value;
          const previous=availableFrames.value.find(f=>f.run===replayRun.value)??availableFrames.value.at(-1);
          if(!pair&&previous?.objects){
            const objects=await member.latestObjects(previous,AbortSignal.timeout(30000));
            pair=[previous,{...previous,objects,run:'@latest',readAt:new Date().toLocaleString()}];
          }
          if(!pair){notice.value='暂无可比较的对象快照，请先记录一轮分析或刷新数据。';return}
          if(source.value!==ref||session.value!==id||scope.value?.version!==version||analysisBlocked.value||historyGate.value)return;
          const [a,b]=pair;
          const clean=f=>({schema:f.schema,ref:f.ref,revision:f.revision,maps:f.maps,filters:f.filters,objects:f.objects});
          const from={...clean(a),run:'@before'};
          details=changeFacts(member.compareTurns(from,b));
          if(!details){notice.value='当前图层缺少可核验的变化依据。';return}
          Object.assign(view,{changeFrom:from,changeTo:clean(b),readAt:b.readAt});
        }
        let staged;
        try{staged=await stageQuestion(view,id,agentId,valid)}
        catch{notice.value='地图快照未能保存，问题尚未发送。请检查网络和会话权限。';return}
        if(!staged||!valid(staged.sid)){
          notice.value='会话、地图或问题已经改变，未发送原问题。';return;
        }
        id=staged.sid;
        let prompt=question;
        if(smart.value){
          const {title,layers,filters,selection}=captureQuestionView(ref,scope.value);
          prompt=viewMessage(question,{title,layers,filters,selection});
        }
        const text=frameMessage(details?prompt+'\n\n'+details:prompt,staged.request,staged.temporary);
        if(staged.temporary){
          temporaryFrames.set(staged.request,{...view,run:staged.request,request:staged.request});
          notice.value='存储空间不足，仍按本轮地图回答。离开会话后将无法查看本轮分析。';
        }
        const task={view,text,question,session:id,originRun:replayRun.value};
        if(lastInterruption&&notice.value===lastInterruption)notice.value='';
        lastInterruption='';
        showAnalysisAnswer();
        pendingFrames.set(id,task);
        const delivered=await agent.send(text);
        if(!delivered||agent.sendError){temporaryFrames.delete(staged.request);pendingFrames.delete(id);notice.value='问题未送达，请检查会话后重试。';return}
        if(id!==delivered&&pendingFrames.get(id)===task){
          pendingFrames.delete(id);
          task.session=delivered;
          pendingFrames.set(delivered,task);
        }
        // The SDK only clears drafts equal to the full message, including map statistics.
        if(source.value===ref&&session.value===delivered&&agent===chat.value?.component&&
          submitted.trim()===question&&input.value===submitted&&data.value.draft===submitted)
          await change({draft:''});
      }catch{pendingFrames.delete(id);notice.value='地图分析发送未确认，请检查权限和会话后重试。'}
      finally{sending.value=false}
    }
    const firstWizard=shallowRef(null),firstState=shallowRef(null);
    const firstStarting=ref(false);
    const firstCard=computed(()=>firstState.value&&firstState.value.record.session===session.value?firstState.value.record:null);
    watch(session,async (id,_,cleanup)=>{
      if(firstState.value?.record.session===id)return;
      firstState.value=null;firstWizard.value=null;
      let cancelled=false;
      cleanup(()=>{cancelled=true});
      try{
        const saved=await readFirst(applicationFiles,id,data.value.agentId);
        if(!cancelled&&session.value===id)firstState.value=saved;
      }catch(error){if(!cancelled)problem(error)}
    },{immediate:true});
    async function createChat(agent){
      const result=await instance.writeOperation(instance.operationIdOf('chat','createSession'),{
        call:{target:{kind:'object',objectType:'platform:AgentDefinition',primaryKey:agent},input:{}}
      });
      const outcome=result.decision==='confirm'&&result.response?.outcome;
      return outcome?.kind==='success'&&outcome.data.sessionId;
    }
    async function createFirst(question){
      const agent=data.value.agentId;
      const id=await createChat(agent);
      if(typeof id!=='string')throw Error('未能创建搭建会话，请检查会话列表。');
      firstState.value=await writeFirst(applicationFiles,{version:1,session:id,agent,question,
        root:null,choices:[],current:null,previous:null,draft:null});
      if(!await change({sessionId:id,sessionTarget:{className:'platform:AgentSession',primaryKey:id},draft:''}))
        throw Error('搭建记录已保存，请在会话列表重新打开。');
      return firstState.value.record;
    }
    async function startFirst(question,resuming=false){
      if(firstStarting.value||firstWizard.value||!applicationFiles)return;
      firstStarting.value=true;warming.value=true;
      const starting=Date.now();
      const close=()=>{firstWizard.value=null;warming.value=false};
      try{
        const record=resuming?firstCard.value:await createFirst(question);
        if(!record)return;
        const id=record.session;
        while(!mapMember.value?.component?.firstDesign&&Date.now()-starting<10000&&session.value===id&&!source.value)
          await new Promise(resolve=>setTimeout(resolve,100));
        if(session.value!==id||source.value||mode.value!=='chat'){close();return}
        const start=mapMember.value?.component?.firstDesign;
        if(!start)throw Error('指标暂时无法加载，请重新打开地图方案。');
        const checkpoint=({scheme,draft,...patch})=>updateFirst(id,current=>{
          const next={...current,...patch};
          return scheme?rememberFirstScheme(next,scheme):draft?attachFirstDraft(next,draft):next;
        });
        firstWizard.value=start(question,async address=>{
          const ref=new URLSearchParams(address.split('?')[1]).get('sourceRef');
          if(!/^draft-[a-f0-9]{32}$/.test(ref??''))throw Error('草稿已保存，请在我的地图打开。');
          await checkpoint({draft:ref});
          close();await open(ref);
        },close,async()=>{
          close();
          if(session.value===id&&!await chat.value?.component?.send(question))notice.value='问题未送达，请重试。';
        },record,checkpoint);
      }catch(error){close();problem(error)}
      finally{firstStarting.value=false}
    }
    async function startMap(kind){
      if(firstStarting.value||firstWizard.value||source.value)return;
      const id=session.value;
      firstStarting.value=true;warming.value=true;notice.value='';
      const current=()=>session.value===id&&!source.value&&mode.value==='chat';
      const close=()=>{firstWizard.value=null;warming.value=false};
      try{
        for(let i=0;i<100&&current()&&!mapMember.value?.component?.startMap;i++)
          await new Promise(resolve=>setTimeout(resolve,100));
        if(!current()){warming.value=false;return}
        const done=async address=>{
          const ref=new URLSearchParams(address.split('?')[1]).get('sourceRef');
          close();
          if(!current())return;
          if(data.value.draft||!/^draft-[a-f0-9]{32}$/.test(ref??'')){
            notice.value='草稿已保存，可在「我的地图」中打开。';return;
          }
          await open(ref);
        };
        firstWizard.value=mapMember.value?.component?.startMap?.(kind,done,close);
        if(!firstWizard.value){close();notice.value='地图工具暂未就绪，请刷新页面后重试。'}
      }catch(error){close();problem(error)}
      finally{firstStarting.value=false}
    }
    const resumeFirst=()=>firstCard.value&&startFirst(firstCard.value.question,true);
    async function updateFirst(id,update){
      const current=firstState.value;
      if(session.value!==id||current?.record.session!==id)throw Error('会话已切换。');
      const saved=await writeFirst(applicationFiles,update(current.record),current.revision);
      if(session.value===id)firstState.value=saved;
    }
    const plansBox=ref(null);
    const showPlans=computed(()=>Boolean(firstCard.value && !historyGate.value && !analysisBlocked.value &&
      !wide.value && (mode.value==='chat'||split.value)));
    const canReopen=computed(()=>mode.value==='chat' && session.value && !historyGate.value &&
      !indexing.value && !recoveryIssue.value && !recovered.value.length && (!source.value || source.value.startsWith('apps')) &&
      (frames.value.some(frame=>mapGrants.value.get(frame.ref)?.analysis && mapGrants.value.get(frame.ref)?.view) || Boolean(recentRun.value?.results.length)));
    const firstSelected=ref(''),firstBaseline=ref('');
    watch(session,()=>{firstSelected.value='';firstBaseline.value=''});
    const firstSchemes=computed(()=>firstCard.value?.schemes??[]);
    const firstCompared=computed(()=>[firstBaseline.value,firstSelected.value||firstCard.value?.activeScheme||firstSchemes.value.at(-1)?.id]
      .filter((id,i,ids)=>id&&ids.indexOf(id)===i).flatMap(id=>{
        const index=firstSchemes.value.findIndex(s=>s.id===id);
        return index<0?[]:[{...firstSchemes.value[index],number:index+1}];
      }));
    const firstVisual=shallowRef(null);
    watch([session,source],()=>{firstVisual.value=null});
    function compareFirst(){
      const launch=mapMember.value?.component?.firstCompare;
      const record=firstCard.value,items=firstCompared.value;
      if(source.value||!record||items.length!==2)return;
      if(!launch){notice.value='暂时无法预览方案，请重新打开会话。';return}
      const close=()=>{firstVisual.value=null};
      firstVisual.value=launch(record.question,items,scheme=>{close();void resumeFirstScheme(scheme)},close,async address=>{
        if(session.value!==record.session)throw Error('会话已切换，请在我的地图查看新草稿。');
        const ref=new URLSearchParams(address.split('?')[1]).get('sourceRef');
        if(!/^draft-[a-f0-9]{32}$/.test(ref??''))throw Error('无法核对新草稿，请在我的地图查看。');
        await open(ref);
      });
    }
    async function resumeFirstScheme(scheme){
      if(source.value||firstStarting.value||firstWizard.value)return;
      try{
        firstStarting.value=true;
        await updateFirst(session.value,r=>selectFirstScheme(r,scheme.id));
      }catch(error){problem(error);return}
      finally{firstStarting.value=false}
      await resumeFirst();
    }
    async function openFirstScheme(draft,published=false){
      const id=session.value;
      if(!firstSchemes.value.some(s=>s.drafts.includes(draft))&&!firstCard.value?.legacyDrafts?.includes(draft))return;
      if(!published)return open(draft);
      const ref=draft.replace(/^draft-/,'live-');
      try{
        const access=await mapMember.value?.component?.mapAccess?.(ref,AbortSignal.timeout(10000));
        if(session.value!==id)return;
        if(!access?.view){notice.value='这份草稿暂无可访问的正式版本。';return}
        await open(ref);
      }catch(error){problem(error)}
    }

    const firstPublished=ref(false);
    watch([()=>firstCard.value?.draft,()=>mapMember.value?.component?.mapAccess,source],async ([draft,read],_,cleanup)=>{
      firstPublished.value=false;
      if(!draft||!read)return;
      const stop=new AbortController();
      cleanup(()=>stop.abort());
      try{
        const result=await read(draft.replace(/^draft-/,'live-'),stop.signal);
        if(!stop.signal.aborted)firstPublished.value=result.view===true;
      }catch(error){if(!stop.signal.aborted&&error.status!==404)console.warn('正式地图状态尚未确认。')}
    });
    const openFirst=(published=false)=>{
      const draft=firstCard.value?.draft;
      if(draft)void open(published?draft.replace(/^draft-/,'live-'):draft);
    };
    const stopBox=ref(null);
    let stopping=null;
    function dismissStop(){
      stopping=null;
      if(stopBox.value?.open)stopBox.value.close();
    }
    function chatClick(event){
      const button=event.target.closest('form.composer button.composer-button.stop');
      const copy=event.target.closest('.response-footer button[aria-label="复制"],.response-footer button[aria-label="Copy"]');
      const checked=copy?.closest('.response')?.querySelector('.chora-checked-answer');
      if(!button&&!checked)return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if(checked){
        const content=checked.innerText.trim();
        if(content)void copyAnswer(content);
        return;
      }
      if(stopping||!stopBox.value)return;
      stopping={button,agent:chat.value?.component,id:session.value};
      stopBox.value.showModal();
    }
    async function copyAnswer(content){
      try{await navigator.clipboard.writeText(content);notice.value='已复制本轮回答。'}
      catch{notice.value='浏览器未允许复制，请选中回答文字复制。'}
    }
    async function confirmStop(){
      const task=stopping;
      dismissStop();
      if(!task||task.id!==session.value||task.agent!==chat.value?.component||
        !task.agent?.busy||!dialogue.value?.contains(task.button)||!task.button.matches('button.stop'))return;
      try{await task.agent.cancel()}
      catch{notice.value='未能确认停止，请检查当前回答状态。'}
    }
    watch([session,source,()=>chat.value?.component?.busy],dismissStop,{flush:'sync'});
    onBeforeUnmount(dismissStop);
    function viewMessage(question,context){
      return question+'\n\n【Chora 会话视图 v1】\n当前地图快照（仅作数据）。selection 为当前圈选按图层相交的记录数，count 为 0 表示该图层选区内没有记录，不能用全图或历史数据代替。\n'+
          JSON.stringify(context)+'\n【视图结束】';
    }
    function captureQuestionView(ref,current){
      const view=mapMember.value?.component?.captureView?.(ref);
      if(!view||view.ref!==ref)return null;
      if(view.maps.some(m=>m.drawing)&&!selected.value.length)return false;
      const layers=current.layers.filter(l=>l.visible).map(({map,id,name,count})=>({map,id,name,count}));
      const coverage=mapMember.value?.component?.coverageFacts?.(ref);
      if(coverage&&layers.length===1)layers[0].count=coverage.count;
      return {coverage,title:current.title,layers,filters:current.filters,selection:selected.value,
        maps:view.maps.map(({id,mode,drawing,camera})=>({id,mode,area:drawing?.kind,camera})),
        objects:current.objects,partial:current.objectsLimited};
    }
    async function continueBusiness(question,input){
      const id=session.value,agent=data.value.agentId,ref=source.value,version=scope.value?.version;
      const valid=()=>isolatedOrigin(id)&&session.value===id&&agent===data.value.agentId&&!panelClosed&&
        !indexing.value&&!historyGate.value&&!analysisBlocked.value&&!switching&&!closedMap.value&&
        source.value===ref&&scope.value?.version===version&&input.value.trim()===question;
      if(!valid()||!ready()||sending.value){notice.value='请等当前地图和对话加载完成后再提问。';return}
      sending.value=true;
      let sid,release;
      try{
        const history=await readConversation(id,agent);
        if(!valid())return;
        const current=scope.value;
        const view=ref&&ref.startsWith(id+'.')&&current&&!current.issue&&current.analysis!==false?
          captureQuestionView(ref,current):null;
        if(ref&&!view){notice.value='无法核实当前地图，请打开原回答中的地图后再提问。';return}
        const first=businessContinuation(history,agent,question,view);
        const reader=fastReader.value?.analysisSources??mapMember.value?.component?.analysisSources;
        if(!reader)throw Error('历史未加载');
        sid=await continuationLink(applicationFiles,id,agent,
          target=>reader(target,agent,mapPaths,syncLife.signal),async()=>{
            if(!valid())throw Error('会话已变化');
            return createChat(agent);
          });
        if(!valid())return;
        let text=first;
        release=await reserveQuestion(applicationFiles,sid,agent,crypto.randomUUID(),Date.now,async()=>{
          const member=await instance.memberContext('chat');
          const reply=await member.data.read('history',{}, {sessionTarget:{className:'platform:AgentSession',primaryKey:sid}});
          if(reply.status!=='ready')throw Error('续问不可用');
          if(reply.value.messages.length){
            text=view?viewMessage(question,view):question;
          }
          return reply.value;
        });
        if(!release){notice.value=occupied;return}
        if(!valid())return;
        const result=await instance.writeOperation(instance.operationIdOf('chat','send'),{
          call:{target:{kind:'object',objectType:'platform:AgentSession',primaryKey:sid},input:{message:text}}
        });
        if(!acceptedDesign(result,sid))throw Error('发送未确认');
        directory.refreshHistory();
        if(!valid())return;
        if(!await change({sessionId:sid,sessionTarget:{className:'platform:AgentSession',primaryKey:sid},draft:''}))return;
        directory.selectHistory(sid);
        notice.value='';
      }catch{
        if(session.value===id)notice.value=sid?'续问未确认，请先检查已有记录。':'未能核实原问答或新建记录，问题未发送。';
      }finally{
        sending.value=false;
        try{await release?.()}catch{notice.value='续问占用未释放，请稍后再试。'}
      }
    }
    // Keep the same session while showing the answer beside its map.
    function showAnalysisAnswer(){
      if(mode.value!=='chat'||!attachedMap.value)return;
      dismiss();mode.value='answer';folded.value=false;
    }
    async function sendSessionView(question,input){
      const id=session.value,ref=source.value,current=scope.value,agent=chat.value?.component;
      if(!id||!current||current.issue||current.analysis===false||analysisBlocked.value||historyGate.value||indexing.value){
        notice.value='请等待当前地图和选区加载完成后再提问。';return;
      }
      sending.value=true;
      try{
        const context=captureQuestionView(ref,current);
        if(!context){notice.value=context===false?'选区尚未就绪，请完成圈选后重试。':'地图视图尚未就绪，请等待加载完成后重试。';return}
        const text=viewMessage(question,context);
        showAnalysisAnswer();
        const delivered=await agent.send(text);
        if(session.value!==id||source.value!==ref)return;
        if(!delivered||agent.sendError){notice.value='问题未送达，请检查会话后重试。';return}
        if(input.value.trim()===question&&data.value.draft===input.value)await change({draft:''});
      }catch{if(session.value===id)notice.value='地图追问未确认，请核对选区和会话后重试。'}
      finally{sending.value=false}
    }
    const attachedMap=computed(()=>!!source.value&&!closedMap.value&&mode.value!=='library'&&
      !source.value.startsWith('apps')&&!standalone.value);
    watch([source,canSeeHistory],()=>{if(historyBox.value?.open)historyBox.value.close()});
    const mapChat=computed(()=>split.value||(mode.value==='chat'&&attachedMap.value));
    const editorInfo=computed(()=>{
      try{return JSON.parse(data.value.editorState||'{}')||{}}catch{return {}}
    });
    const attachedTitle=computed(()=>{
      const row=mapChoices.value.find(item=>item.ref===source.value);
      const live=scope.value?.title||editorInfo.value.title;
      return row?.described?row.label:live||row?.label||'查看地图';
    });
    const appliedNotice='已应用修改，可撤销，尚未保存。';
    watch(notice,(value,previous,cleanup)=>{
      if(value!==appliedNotice)return;
      const timer=setTimeout(()=>{if(notice.value===value)notice.value=''},3500);
      cleanup(()=>clearTimeout(timer));
    });
    watch(()=>editorInfo.value.dirty,dirty=>{
      if(!dirty&&notice.value===appliedNotice)notice.value='';
    });
    const editDraft=ref('');
    watch([source,session,()=>data.value.draft],()=>{editDraft.value=''});
    async function detachMap(){
      if(!ready())return;
      if(sending.value||editTask||activeDesign||data.value.chatBusy||chat.value?.component?.busy){
        notice.value='请等待当前任务结束后再解除关联。';return;
      }
      rememberView();
      if(!await change({sourceRef:null,editorState:null,selectionSummary:null,analysisFocus:null,proposal:null}))return;
      resetReplay();notice.value='已取消使用地图，对话记录已保留。';ask();
    }
    const draftPreview=shallowRef(null);
    const draftWaitMs=10000;
    async function openChatDraft(){
      const draft=editDraft.value,id=session.value,text=data.value.draft;
      if(!draft||!text||!ready()||historyGate.value||analysisBlocked.value||sending.value||data.value.chatBusy)return;
      rememberView();
      if(!await change({sourceRef:draft,editorState:null,selectionSummary:null,analysisFocus:null,proposal:null}))return;
      if(session.value!==id||source.value!==draft||data.value.draft!==text)return;
      notice.value='正在打开对应草稿，准备修改预览…';
      draftPreview.value={draft,id,text};
    }
    watch([draftPreview,editorInfo,source,session,()=>data.value.draft],([task,editor,ref,id,text],_,cleanup)=>{
      if(!task)return;
      if(ref!==task.draft||id!==task.id||text!==task.text||data.value.chatBusy){
        draftPreview.value=null;notice.value='已停止准备预览，请核对地图和输入内容。';return;
      }
      if(!editor.version){
        const timer=setTimeout(()=>{
          draftPreview.value=null;notice.value='草稿尚未就绪，请核对访问权限，加载完成后重试。';
        },draftWaitMs);
        cleanup(()=>clearTimeout(timer));return;
      }
      draftPreview.value=null;
      resume();
      const input=dialogue.value?.querySelector('form.composer textarea');
      if(input?.value!==text){notice.value='输入内容已变化，请核对后重新发送。';return}
      previewEdit(text.trim(),input);
    },{flush:'post'});
    const targets=ref(null),targetBox=ref(null);
    function targetLabel(v){
      return [v.label,v.type,v.operation,v.source,...v.fields,v.position,v.id].filter(Boolean).join(' · ');
    }
    function closeTargets(){
      targets.value=null;
      targetBox.value?.close();
    }
    function openTargets(question,choices){
      targets.value={question,choices,version:editorInfo.value.version,ref:source.value,sid:session.value,
        picks:Object.fromEntries(choices.map(r=>[r.index,''])),suggestions:[],waiting:false,asked:false,
        status:'无法唯一确定对象。请按名称、类型和字段选择，确认前不会改图。'};
      targetBox.value.showModal();
      if(choices.some(r=>r.unknown))void suggestTargets();
    }
    async function suggestTargets(){
      const t=targets.value;
      if(!t||t.asked)return;
      t.waiting=t.asked=true;
      t.status='助手正在对照当前地图的对象和字段…';
      try{
        const request=targetQuestion(t.choices);
        const answer=await sendDesign({request,ref:t.ref,version:t.version,matching:t});
        if(targets.value!==t)return;
        const ids=targetReply(answer,t.choices);
        if(!ids)throw Error('未能核对助手建议，请手动选择。');
        if(t.choices.every((r,i)=>r.context===t.question&&r.unknown&&ids[i]&&!t.picks[r.index])&&
           new Set(ids).size===ids.length){
          t.picks=Object.fromEntries(t.choices.map((r,i)=>[r.index,ids[i]]));
          t.waiting=false;
          confirmTargets();
          return;
        }
        t.suggestions=ids.map((id,i)=>id?targetLabel(t.choices[i].options.find(o=>o.id===id)):'');
        t.status=ids.some(Boolean)?'助手建议仅供参考，请逐项选择对象。':'没有确定的匹配，请手动选择。';
      }catch{
        t.status='未取得有效的助手建议，请手动选择。原图未改变。';
      }finally{t.waiting=false}
    }
    function confirmTargets(){
      const t=targets.value;
      if(!t||t.waiting||t.choices.some(r=>!r.options.some(o=>o.id===t.picks[r.index])))return;
      closeTargets();
      const input=dialogue.value?.querySelector('form.composer textarea');
      if(t.ref!==source.value||t.version!==editorInfo.value.version||t.sid!==session.value||
         !input||input.value.trim()&&input.value.trim()!==t.question){
        notice.value='地图、会话或输入已变化，请重新发送。';return;
      }
      previewEdit(t.question,input,t.picks);
    }
    const {commands,roundIssue,savingRound,recordCommand,playCommand:playRound,forgetCommands}=commandHistory({
      ref,watch,session,data,source,files:applicationFiles,member:mapMember,open,notice,
      focus:()=>nextTick(()=>dialogue.value?.querySelector('form.composer textarea')?.focus()),
      blocked:()=>historyGate.value||analysisBlocked.value||scope.value?.analysis===false||switching
    });
    // A read-only round can belong to an earlier map in the same conversation.
    async function playCommand(item,before=false,follow=false){
      const id=session.value,previous=source.value,view=mode.value,collapsed=folded.value;
      if(choosingMap.value||editTask||activeDesign||sending.value)return;
      const viewer=previewMember.value?.component;
      if(!follow&&id&&item.source.startsWith(id+'.')&&viewer?.showRound){
        const step=commands.value.find(r=>r.id===item.id&&r.source===item.source);
        if(!step||switching||historyGate.value||analysisBlocked.value||scope.value?.analysis===false)return;
        const list=commands.value.filter(r=>r.source===step.source);
        const stepIndex=list.findIndex(r=>r.id===step.id);
        opener=document.activeElement;
        folded.value=false;
        activeMap.value={
          ref:step.source,round:true,stepId:step.id,before:!!before,
          stepIndex,stepCount:list.length,latest:!before&&stepIndex===list.length-1,
          title:(before?'修改前 · ':'第 '+(stepIndex+1)+'/'+list.length+' 轮 · ')+step.text
        };
        viewer.showRound(step.source,before?step.before:step.after,step.digest);
        return;
      }
      await playRound(item,before,follow);
      if(follow)return;
      async function restore(){
        if(session.value!==id||source.value!==item.source||switching||historyGate.value||analysisBlocked.value)return;
        if(previous&&previous!==item.source&&!await bindHistory(id,previous,true))return;
        mode.value=view;
        folded.value=collapsed;
      }
      const modal=canvas.value?.querySelector('dialog.chora-round-dialog[open]');
      if(modal)modal.addEventListener('close',restore,{once:true});
      else await restore();
    }
    function previewEdit(question,input,picks){
      const member=mapMember.value?.component,ref=source.value,id=session.value;
      if(historyGate.value||analysisBlocked.value||scope.value?.analysis===false){
        notice.value='暂时无法确认地图操作权限，请检查访问权限。';return;
      }
      if(draftPreview.value||replayRun.value||comparison.value||editTask||sending.value||switching){
        notice.value='请先结束回放、对比或正在进行的操作，再修改地图。';return;
      }
      if(!member?.previewChatEdit){notice.value='地图编辑入口尚未就绪，请加载完成后重试。';return}
      try{
        const outcome=member.previewChatEdit(ref,editorInfo.value.version,mapMember.value?.component?.currentMapCommand?.(question)??question,(applied,frame)=>{
          if(applied&&frame&&id)recordCommand(id,ref,question,frame);
          if(source.value===ref&&session.value===id){
            notice.value=applied?appliedNotice:'已取消修改，保留原图。';
            if(!applied)void nextTick(()=>{if(source.value===ref&&session.value===id){folded.value=false;input.focus()}});
            if(applied&&input.value.trim()===question&&data.value.draft===input.value)void change({draft:''});
          }
        },picks);
        if(outcome?.review){notice.value='';resume();void change({draft:''});return}
        if(outcome?.choices){openTargets(question,outcome.choices);return}
        editDraft.value=outcome||'';
        if(editDraft.value){notice.value='当前为展示版本。对应草稿可能与展示内容不同，请在预览中核对。';return}
        notice.value='';resume();
      }catch(error){notice.value=questionIssue(error,'无法预览，请核对对象名称、修改要求和锁定状态。')}
    }
    function isDisplayEdit(original){
      const text=original.replace(/([，,；;])[^，,；;]+(?:别改|不要改|不要动|保持不变)(?=[，,；;。！]|$)/g,'$1');
      if(/[?？]|为什么|能否|是否|可以吗|吗[。！]?$|新建|生成|创建|绘制|另做|保存|发布|删除|撤销|不要|别改|取消|不改/.test(text))return false;
      if(/如果|假如|能不能|可不可以|请问|解释|建议|会怎样|会有什么|什么区别/.test(text))return false;
      const placement=displayPlacement(text);
      if(placement===null)return false;
      const target=/地图|底图|图层|图表|组件|指标卡|柱子|半径|颜色|透明度|线宽|字号|标题|配色|描边|宽度|高度|尺寸|缩放|像素/.test(text)||
        [...(editorInfo.value.charts||[]),...(editorInfo.value.layers||[]),...(scope.value?.layers||[])].some(v=>v.name&&text.includes(v.name));
      const hide=/^(?:请)?(?:帮我)?(?:隐藏|显示)(.+?)[。！]?$/.exec(text);
      if(hide&&[...(editorInfo.value.layers||[]),...(scope.value?.layers||[])].some(l=>l.name===hide[1]))return true;
      return placement||!text.includes('多少')&&target&&/(?:改成|改为|调到|调整为|设为|设置为|调成|换成|切换到|改名为|重命名为)|(?:显示|隐藏)(?:道路名|路名|地名|建筑|标签)|(?:隐藏|显示|置顶|置底|上移|下移)(?:[，。！]|$)/.test(text);
    }
    let reserving=false,approvedForm;
    const reservations=new Map();
    const occupied='当前会话正在回答，问题已保留，请等回答结束后再发送。';
    const availableNotice='上一条回答已完成，可以继续发送。';
    let probeTimer,probeVersion=0;
    function cancelProbe(){clearTimeout(probeTimer);probeVersion++}
    onBeforeUnmount(cancelProbe);
    watch(session,cancelProbe);
    async function questionHistory(){
      const member=await instance.memberContext('chat');
      const reply=await member.data.read('history',{});
      if(reply.status!=='ready')throw Error('历史未就绪');
      return reply.value;
    }
    function waitForAnswer(id,agent){
      cancelProbe();
      notice.value=occupied;
      const version=probeVersion;
      const current=()=>version===probeVersion&&!panelClosed&&session.value===id&&data.value.agentId===agent&&notice.value===occupied;
      let remaining=60;
      async function check(){
        if(!current())return;
        try{
          const ready=await reserveQuestion(applicationFiles,id,agent,null,Date.now,questionHistory,true);
          if(!current())return;
          if(ready){notice.value=availableNotice;return}
          if(--remaining){probeTimer=setTimeout(check,3000);return}
        }catch{if(!current())return}
        notice.value='暂时无法确认回答是否结束，问题已保留，请重新发送以检查状态。';
      }
      probeTimer=setTimeout(check,3000);
    }
    async function releaseQuestion(id,key){
      const held=reservations.get(id);
      if(!held||key&&key!==held)return;
      reservations.delete(id);
      clearTimeout(held.timer);
      try{await held.release()}
      catch{if(session.value===id)notice.value='发送状态未能释放，请稍后重试。'}
    }
    async function submitOnce(form,input,id){
      if(reserving||sending.value)return;
      if(reservations.has(id)){notice.value=occupied;return}
      reserving=true;
      const ref=source.value,agent=data.value.agentId,text=input.value;
      try{
        cancelProbe();
        const release=await reserveQuestion(applicationFiles,id,agent,crypto.randomUUID(),Date.now,questionHistory);
        if(!release){if(session.value===id&&!panelClosed)waitForAnswer(id,agent);return}
        const held={release};
        reservations.set(id,held);
        if(panelClosed||session.value!==id||agent!==data.value.agentId||ref!==source.value||
           !form.isConnected||input.value!==text||historyGate.value||analysisBlocked.value||
           choosingMap.value||chat.value?.component?.busy||data.value.chatBusy){
          if(session.value===id)notice.value='会话或地图状态已变化，请核对后重新发送。';
          await releaseQuestion(id,held);return;
        }
        if(notice.value===occupied||notice.value===availableNotice)notice.value='';
        approvedForm=form;
        form.requestSubmit();
        // Validation may stop the submit without starting a run.
        const check=()=>{
          if(!panelClosed&&session.value===id&&(sending.value||chat.value?.component?.busy||data.value.chatBusy)){
            held.timer=setTimeout(check,2000);return;
          }
          void releaseQuestion(id,held);
        };
        held.timer=setTimeout(check,4000);
      }catch{
        if(session.value===id)notice.value='无法核实会话发送状态，问题已保留，请稍后重试。';
        await releaseQuestion(id);
      }finally{approvedForm=null;reserving=false}
    }
    function intercept(e){
      if(e.type==='keydown'&&(e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229))return;
      const form=e.target.closest('form.composer');
      if(!form||form.querySelector('button[type=submit]:disabled'))return;
      const input=form.querySelector('textarea');
      if(!input||e.type==='keydown'&&input!==e.target)return;
      const question=input.value.trim();
      if(!question)return;
      if(session.value&&(data.value.chatBusy||chat.value?.component?.busy)){
        e.preventDefault();e.stopPropagation();waitForAnswer(session.value,data.value.agentId);return;
      }
      if(choosingMap.value){
        e.preventDefault();e.stopPropagation();return;
      }
      const board=mode.value==='chat'&&content.value?.querySelector(':scope > .xp-board.xp-custom');
      if(board&&!historyGate.value&&!analysisBlocked.value&&!form.querySelector('.composer-attachments')){
        const detail={text:question};
        if(!board.dispatchEvent(new CustomEvent('chora-turn',{cancelable:true,detail}))){
          e.preventDefault();e.stopPropagation();notice.value=detail.notice||'';
          if(!detail.notice)void change({draft:''});
          return;
        }
      }
      const aboutMap=/(?:当前|这张|该|此)(?:工作台)?(?:已?关联的)?(?:地图|图中|图上)|各图层|当前选区|可见图层|这张图|图上有|图中有|提问所依据的地图/.test(question);
      if(!source.value&&aboutMap&&indexing.value){
        e.preventDefault();e.stopPropagation();notice.value='正在读取对话中的地图，请稍后再发送。';return;
      }
      if(!source.value&&analyzable.value.length>1&&aboutMap){
        e.preventDefault();e.stopPropagation();showMapPicker();return;
      }
      if(canvasDesignRequest(question)||activeDesign){
        e.preventDefault();e.stopPropagation();
        designProblem.value=canvasDesignRequest(question)?'这是画布方案请求。请从地图编辑器的「助手搭建」重新生成。':'正在处理画布方案，请等预览打开或停止等待后再发送问答。';
        return;
      }
      if(!isolatedOrigin(session.value)&&!form.querySelector('.composer-attachments')&&attachedMap.value&&(mapMember.value?.component?.currentMapCommand?.(question)||!requestsNewMap(question)&&isDisplayEdit(question))){
        e.preventDefault();e.stopPropagation();
        previewEdit(question,input);return;
      }
      if(checkingSmart.value||smart.value&&(!smartOpen.value||!canReplay.value||form.querySelector('.composer-attachments'))){
        e.preventDefault();e.stopPropagation();notice.value='请在地图就绪后发送文字问题。';return;
      }
      if(session.value&&applicationFiles&&form!==approvedForm){
        e.preventDefault();e.stopPropagation();
        void submitOnce(form,input,session.value);return;
      }
      draftQuestion=null;
      if(isolatedOrigin(session.value)){
        e.preventDefault();e.stopPropagation();
        if(form.querySelector('.composer-attachments')){notice.value='请移除附件后继续原分析，或新建分析上传附件。';return}
        if(!sending.value)void continueBusiness(question,input);
        return;
      }
      if(form.querySelector('.composer-attachments'))return;
      if(!smart.value&&attachedMap.value&&requestsNewMap(question))return;
      const first=!!applicationFiles&&question.length<=160&&!session.value&&!source.value&&mode.value==='chat'&&/地图|点位图/.test(question)&&/排名|图表|榜单/.test(question)&&
        (question.match(/高于|低于|超过|大于|小于|至少|至多|[<>≤≥]/g)?.length??0)>=2&&!/保存|发布|删除|不要|不用|权限/.test(question);
      if(first){
        e.preventDefault();e.stopPropagation();
        if(!firstStarting.value&&!firstWizard.value)void startFirst(question);
        return;
      }
      const attachment=session.value&&source.value?.startsWith(session.value+'.');
      if(!mapChat.value){followSubmission();return}
      if(mapChoices.value.length&&publishedMap(source.value)&&(!canReplay.value||historyGate.value||analysisBlocked.value||replayBusy.value)){
        e.preventDefault();e.stopPropagation();
        notice.value=analysisBlocked.value?'当前地图仅可查看，请选择可分析的地图。':'请等待地图和权限加载完成后再提问。';return;
      }
      const answer=fast.value&&gridBasis.value&&quickGridAnswer(question,gridReport.value);
      if(!answer){
        if(!sending.value)followSubmission();
        instant.value=null;
        // An open session map is an analysis surface even without selections or other maps.
        if(attachment&&(mode.value==='answer'||aboutMap||mapChoices.value.length>1||selected.value.length||scope.value?.filters?.length||indexing.value||scope.value?.drawn)){
          e.preventDefault();e.stopPropagation();
          if(!sending.value)void sendSessionView(question,input);
          return;
        }
        if(!canReplay.value&&!sending.value){
          if(/^draft-[a-f0-9]{32}$/.test(source.value)&&applicationFiles)
            draftQuestion={ref:source.value,session:session.value,agent:data.value.agentId};
          return;
        }
        e.preventDefault();e.stopPropagation();
        if(!sending.value)void sendComparison(question,input);
        return;
      }
      e.preventDefault();e.stopPropagation();
      instant.value={question,...answer};
      const patch={draft:''};
      if(answer.highlight){
        revealLinkedMap();
        patch.analysisFocus=JSON.stringify({tab:answer.tab,zone:answer.zone,version:scope.value.version,request:crypto.randomUUID()});
      }
      void change(patch);
    }
    function quoteSelection(){
      if(!contextAllowed.value||!selected.value.length||data.value.draft)return;
      const snapshot=selected.value.map(r=>r.map+'/'+r.layer+' '+r.count+' 条').join('，');
      folded.value=false;
      prompt('请解读这次圈选的统计快照（当前筛选下各图层相交的来源记录数，不能跨图层相加）。'+snapshot+'。');
    }
    watch(source,value=>{
      warming.value=false;
      if(value&&bindingHistory?.ref===value&&bindingHistory.id===session.value){
        if(replayRun.value&&!availableFrames.value.some(frame=>frame.run===replayRun.value)){
          playback++;replayRun.value='';replayBusy.value=false;
          evidenceRun.value='';followRun.value='';
        }
        return;
      }
      mode.value=initialView(value);
      if(mode.value==='library')visited.value=true;
      folded.value=narrow.value||(detail.value&&!/^draft-/.test(value));
      wide.value=false;
    });
    const accessInterval=5000;
    let priorAnalysisOpen=false,collapsedSession=null;
    async function closeSharedMap(ref,reason){
      if(source.value!==ref)return;
      lookup?.abort();indexing.value=false;
      if(closedMap.value===ref)return;
      collapsedSession=mode.value==='chat'?session.value:null;
      priorAnalysisOpen=!!session.value&&!folded.value;
      resetReplay();
      closedMap.value=ref;accessNotice.value=reason;
      conversations.delete(ref);
      if(activeMap.value)closeDialog();
      activeMap.value=null;instant.value=null;recentRun.value=null;
      checkedTurns.value=new Map();askedVersion=undefined;
      pending.value=[];recovered.value=[];restored.value=null;
      ruleForm.value=false;wide.value=false;warming.value=false;
      visited.value=false;
      if(mode.value==='library')mode.value='chat';
      if(!await change({sourceRef:null,closedSourceRef:ref,editorState:null,selectionSummary:null,analysisFocus:null,proposal:null})){
        notice.value='地图已关闭，页面状态未同步，请刷新。';
      }
    }
    watch([source,()=>mapMember.value?.component?.mapAccess],([ref,read],_,cleanup)=>{
      if(!read||!/^(live|board)-[a-f0-9]{32}$/.test(ref))return;
      const controller=new AbortController();
      const {signal}=controller;
      let timer,busy=false;
      async function verify(){
        if(offline.value||signal.aborted||busy||source.value!==ref)return;
        clearTimeout(timer);busy=true;
        try{
          const status=await read(ref,signal);
          if(signal.aborted||source.value!==ref)return;
          if(!status.view){
            await closeSharedMap(ref,'地图不可用或缺少查看权限，请联系地图所有者核对。');
            return;
          }
          const wasDenied=analysisBlocked.value;
          analysisBlocked.value=!status.analysis;
          if(!status.analysis&&!wasDenied){resetReplay();retryAccess.value++}
          if(!status.owner)timer=setTimeout(verify,accessInterval);
        }catch(error){
          if(!signal.aborted)await closeSharedMap(ref,!navigator.onLine?'网络已断开，联网后会重新检查地图。':
            error?.name==='TimeoutError'?'检查地图访问权限超时，地图已关闭。请重试。':'地图服务暂时不可用，正在重试。原地图未删除。');
        }finally{busy=false}
      }
      function resumeCheck(){if(!document.hidden)void verify()}
      document.addEventListener('visibilitychange',resumeCheck);
      window.addEventListener('focus',resumeCheck);
      cleanup(()=>{
        clearTimeout(timer);controller.abort();
        document.removeEventListener('visibilitychange',resumeCheck);
        window.removeEventListener('focus',resumeCheck);
      });
      void verify();
    },{flush:'post'});
    watch(source,value=>{
      analysisBlocked.value=false;
      if(value){closedMap.value='';accessNotice.value='';if(!session.value)historyGate.value=''}
    },{flush:'sync'});
    watch(session,()=>{if(!source.value&&!data.value.closedSourceRef){closedMap.value='';accessNotice.value=''}});
    const mapGrants=shallowRef(new Map()),runMapsAccess=shallowRef(new Map());
    const checkedRuns=shallowRef(new Set()),unscopedMaps=shallowRef([]);
    const publishedMap=ref=>/^(live|board)-[a-f0-9]{32}$/.test(ref);
    const linkedRef=url=>url.split('?sourceRef=')[1]?.split('&')[0];
    const mapPicker=ref(null),choosingMap=ref(false),choiceError=ref('');
    const analysisLabel='可分析',viewLabel='仅查看',previewLabel='仅预览';
    function choiceAccess(ref){
      if(ref.startsWith('html:'))return previewLabel;
      if(!publishedMap(ref))return /^draft-[a-f0-9]{32}$/.test(ref)||ref.startsWith(session.value+'.')?analysisLabel:'暂不可用';
      const grant=mapGrants.value.get(ref);
      if(!grant?.view)return '暂不可用';
      return grant.analysis?analysisLabel:viewLabel;
    }
    function choiceRows(items,current){
      const groups=new Map();
      for(const item of items){
        const key=item.group&&item.ref.startsWith(session.value+'.')?item.group:item.ref;
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(item);
      }
      const rows=[];
      for(const versions of groups.values()){
        const row=versions.find(v=>v.ref===current)??versions.find(v=>v.answer)??versions[0];
        const access=choiceAccess(row.ref),known=access!=='暂不可用';
        const title=row.title||row.kind||'地图';
        const label=known?title+(row.length?' · '+row.length:''):'未核实地图';
        const answer=versions.some(v=>v.answer);
        const extra=!answer&&row.extra&&row.ref!==current;
        const origin=[row.turn?'第 '+row.turn+' 轮':'来自本次对话',answer?'回答中的地图':'',
          versions.length>1?versions.length+' 个版本':''].filter(Boolean).join(' · ');
        rows.push({ref:row.ref,label,origin,access,extra,described:known&&!!row.title,detail:known&&
          (row.descriptionMissing?'未能读取地图说明':row.detail),versions:versions.map(v=>v.ref)});
      }
      const count=new Map(),seen=new Map();
      for(const row of rows)count.set(row.label,(count.get(row.label)??0)+1);
      for(const row of rows)if(count.get(row.label)>1){
        const n=(seen.get(row.label)??0)+1;
        seen.set(row.label,n);
        row.label+='（'+n+'）';
      }
      return rows;
    }
    const mapChoices=computed(()=>choiceRows(recovered.value,source.value));
    const showMoreMaps=ref(false),pickerImages=shallowRef(new Map());
    const extraCount=computed(()=>mapChoices.value.filter(row=>row.extra).length);
    const visibleChoices=computed(()=>mapChoices.value.filter(row=>!row.extra||showMoreMaps.value)
      .sort((a,b)=>Number(!!a.extra)-Number(!!b.extra)));
    function dismissPending(ref){
      const versions=mapChoices.value.find(row=>row.versions.includes(ref))?.versions??[ref];
      pending.value=pending.value.filter(item=>!versions.includes(item));
    }
    const pendingChoices=computed(()=>mapChoices.value.filter(row=>row.versions.some(r=>pending.value.includes(r))));
    let pickerRequest=0;
    function clearPicker(){
      pickerRequest++;pickerImages.value=new Map();showMoreMaps.value=false;
    }
    watch(session,clearPicker);
    async function pickerPreviews(){
      const request=++pickerRequest;
      for(const row of visibleChoices.value){
        const [sessionId,runId]=row.ref.split('.');
        if(sessionId!==session.value||row.access!==analysisLabel||pickerImages.value.has(row.ref))continue;
        const message={sessionId,runId,messageId:row.ref},candidate={ref:row.ref};
        try{
          const preview=cachedPreview(message,candidate)??await savedPreview(message,candidate);
          if(request!==pickerRequest)return;
          if(preview?.ref===row.ref&&preview.image)pickerImages.value=new Map(pickerImages.value).set(row.ref,preview.image);
        }catch{
          if(request!==pickerRequest)return;
          choiceError.value='部分缩略图读取失败，可按图名选择。';
        }
      }
    }
    function toggleMoreMaps(){
      showMoreMaps.value=!showMoreMaps.value;
      void pickerPreviews();
    }
    const analyzable=computed(()=>mapChoices.value.filter(item=>item.access===analysisLabel));
    const choicePrompt=computed(()=>{
      const count=analyzable.value.length;
      if(!count)return '本次对话暂无可分析的地图';
      return count>1?'本次对话有 '+count+' 张可分析地图':'可选择本次对话中的地图继续提问';
    });
    function showMapPicker(){
      choiceError.value='';
      mapPicker.value?.showModal();
      void pickerPreviews();
    }
    function maySwitchMap(){
      if(switching||sending.value||editTask||activeDesign||firstStarting.value||firstWizard.value||
         replayBusy.value||pendingFrames.has(session.value)||data.value.chatBusy||chat.value?.component?.busy){
        choiceError.value='请等当前任务结束后再切换地图。';return false;
      }
      if(editGuard.value){
        choiceError.value=editHint;return false;
      }
      return true;
    }
    async function verifyChoice(id,ref){
      if(!publishedMap(ref))return choiceAccess(ref)===analysisLabel;
      const read=mapMember.value?.component?.mapAccess??fastReader.value?.checkHistoryMap;
      const grant=await read?.(ref,AbortSignal.timeout(10000));
      if(session.value!==id||!grant||closedMap.value)return false;
      mapGrants.value=new Map(mapGrants.value).set(ref,grant);
      return grant.view&&grant.analysis;
    }
    async function selectMap(ref){
      const id=session.value,previous=source.value;
      const item=mapChoices.value.find(row=>row.ref===ref);
      if(!id||!item||choosingMap.value||historyGate.value||indexing.value)return;
      if(item.access===previewLabel){
        mapPicker.value?.close();await openHistory(ref);return;
      }
      if(item.access!==analysisLabel||!maySwitchMap())return;
      if(ref===previous){prioritizeView(id,ref);mapPicker.value?.close();return}
      choosingMap.value=true;choiceError.value='';
      try{
        const allowed=await verifyChoice(id,ref);
        if(session.value!==id||source.value!==previous||historyGate.value||!maySwitchMap())return;
        if(!allowed||!analyzable.value.some(row=>row.ref===ref)){
          choiceError.value='当前地图不可分析，请选择其他地图。';return;
        }
        if(!await bindHistory(id,ref,true)){
          choiceError.value='关联未切换，请核对当前地图后重试。';return;
        }
        prioritizeView(id,ref);
        pickedMap.value=ref;
        dismissPending(ref);
        mapPicker.value?.close();
        notice.value='';
      }catch{choiceError.value='无法核实地图权限，请稍后重试。'}
      finally{choosingMap.value=false}
    }
    function blockedTurn(run){
      if(historyGate.value)return '正在核对本轮地图权限。';
      if(temporaryRuns.value.has(run)&&!frames.value.some(f=>f.run===run))
        return '提问时存储空间不足，未保存本轮分析。';
      const refs=runMapsAccess.value.get(run);
      const required=refs?.size?[...refs]:unscopedMaps.value;
      if(!checkedRuns.value.has(run)&&!refs?.size&&unscopedMaps.value.length)
        return pendingFrames.has(session.value)||data.value.chatBusy?'正在核对本轮地图权限。':'未能核实本轮关联地图。';
      return required.some(ref=>!mapGrants.value.get(ref)?.analysis)?
        '本轮关联地图已下架、无分析权限或暂不可核实。分析结果已隐藏。':'';
    }
    function turnMapsNotice(message){
      return storedMapLinks(message,session.value,mapPaths,true).flatMap(([label,url])=>{
        const ref=linkedRef(url),grant=mapGrants.value.get(ref);
        return grant&&!grant.view?[label+' · 地图已下架、无查看权限或暂不可核实']:grant&&!grant.analysis?[label+' · 仅可查看地图']:[];
      });
    }
    function turnAvailableLinks(message){
      if(historyGate.value||!blockedTurn(message.runId))return [];
      return storedMapLinks(message,session.value,mapPaths,true).filter(([,url])=>{
        const ref=linkedRef(url);
        return publishedMap(ref)?mapGrants.value.get(ref)?.view:/^draft-[a-f0-9]{32}$/.test(ref??'');
      });
    }
    function collectTurnMaps(history,id,agent){
      if(history.session?.id!==id||history.session.agentId!==agent||!Array.isArray(history.messages))throw Error('会话归属不匹配');
      const byRun=new Map(),known=new Set();
      const add=(run,ref)=>{
        if(!publishedMap(ref))return;
        if(!byRun.has(run))byRun.set(run,new Set());
        byRun.get(run).add(ref);
      };
      for(const {runId:run,message:m} of history.messages){
        if(!run||!m)continue;
        known.add(run);
        const text=Array.isArray(m.content)?m.content.filter(x=>x?.type==='text').map(x=>x.text).join(''):m.content;
        if(m.role==='assistant'){
          for(const [,url] of storedMapLinks({sessionId:id,runId:run,text},id,mapPaths,true))add(run,linkedRef(url));
        }
        if(m.role!=='toolResult'||m.toolName!=='observe_display'||m.isError)continue;
        let observation;
        try{observation=JSON.parse(text)}catch{continue}
        const target=observation?.current?.target,state=target?.state;
        if(observation?.status!=='observed'||observation.reason!=='current_display'||observation.current?.known!==true||
          target?.kind!=='page'||typeof target.url!=='string'||!mapPaths.includes(target.url.split('?')[0])||!state)continue;
        if(target.pageKey==='chora-spatial-workbench'||target.pageKey===mapPaths[0].split('/')[2]+':workbench'){
          if(state.sessionId!==id||state.agentId!==agent)continue;
        }else if(!target.url.split('?')[0].endsWith('/map')||!Object.hasOwn(state,'editorState'))continue;
        add(run,state.sourceRef);
      }
      return {byRun,known,add};
    }
    const retryAccess=ref(0);
    // Keep only the displayed view in memory. Never retain rows, proof or object snapshots here.
    let interruptedView;
    watch(session,()=>{interruptedView=undefined},{flush:'sync'});
    function captureInterruptedView(){
      if(!replayRun.value||historyGate.value||analysisBlocked.value||!contextAllowed.value)return;
      try{
        const view=mapMember.value?.component?.captureView?.(source.value);
        if(view?.ref===source.value)return {run:replayRun.value,ref:view.ref,revision:view.revision,maps:view.maps,filters:view.filters};
      }catch{notice.value='当前视角未能保存，联网后将恢复历史记录。'}
    }
    function disconnect(){
      if(offline.value)return;
      readingPosition=readPosition()??readingPosition;
      interruptedView=captureInterruptedView();
      offline.value=true;
      if(session.value)maskResult('error');
      if(publishedMap(source.value))void closeSharedMap(source.value,'正在重新检查地图访问权限。');
    }
    function reconnect(){
      if(!offline.value)return;
      offline.value=false;
      retryAccess.value++;
      syncOnReturn();
    }
    onMounted(()=>{
      window.addEventListener('offline',disconnect);
      window.addEventListener('online',reconnect);
    });
    onBeforeUnmount(()=>{
      window.removeEventListener('offline',disconnect);
      window.removeEventListener('online',reconnect);
    });
    const loadingStep=computed(()=>{
      if(historyGate.value||closedMap.value||analysisBlocked.value||recoveryIssue.value||mode.value==='library')return '';
      if(replayBusy.value)return '正在恢复本轮地图视角和筛选…';
      if(visible.value&&source.value&&!scope.value&&!editing.value&&!accessNotice.value)return '正在加载地图和图层数据…';
      if(readingRounds.value||session.value&&!source.value&&!historyReader.value&&
        (frames.value.length||mapGrants.value.size)&&!recovered.value.length)return '正在读取关联地图和历史快照…';
      return '';
    });
    const contextAllowed=computed(()=>{
      const ref=source.value;
      if(!ref||closedMap.value||historyGate.value||analysisBlocked.value||scope.value?.analysis===false)return false;
      const grant=mapGrants.value.get(ref);
      return !publishedMap(ref)||(!grant?!session.value:grant.view&&grant.analysis);
    });
    function retryContext(){
      retryAccess.value++;
      if(!historyGate.value&&!closedMap.value)void restoreEdit(session.value,!!source.value);
    }
    const boundMaps=new Map();
    const recentRunBindings=new Map();
    function maskResult(reason){
      if(reason==='error'&&!historyGate.value)readingPosition=readPosition()??readingPosition;
      if(!offline.value&&replayRun.value&&source.value&&!closedMap.value)void latestView();
      sessionViews.delete(session.value);
      resetReplay();pendingFrames.delete(session.value);
      historyGate.value=reason;
      instant.value=null;recentRun.value=null;checkedTurns.value=new Map();
      if(activeMap.value)closeDialog();
      if(session.value)thumbnails.clearSession(session.value);
    }
    // Read only the index here. Decode large snapshot blocks after access verification.
    async function readFrameIndex(id,agent,cache){
      const path=analysisPath(id);
      if(!await hasSessionFile(applicationFiles,path))return [];
      try{
        const [{data:file},index]=await Promise.all([
            applicationFiles.readFile(path),roundIndex(applicationFiles,id,agent,cache)
          ]);
        const saved=JSON.parse(await file.text());
        if(saved.session!==id||saved.agent!==agent||!Array.isArray(saved.frames))return [];
        return [...saved.frames,...index];
      }catch(error){if(error.status===404)return [];throw error}
    }
    function sourceWork(read,id,agent,signal,cache){
      // Keep the two independent reads in flight. No grants or message text are cached.
      const reader=fastReader.value;
      if(reader?.analysisWork&&read===reader.analysisSources)
        return reader.analysisWork(id,agent,mapPaths,signal,cache);
      const observe=promise=>promise.then(value=>({value}),error=>({error}));
      return {refs:observe(read(id,agent,mapPaths,signal)),index:observe(readFrameIndex(id,agent,cache))};
    }
    let preparing;
    function prepareSelection(id,agent,signal){
      const read=fastReader.value?.analysisSources;
      if(!read||session.value||source.value||data.value.draft)return;
      const cache=new Map();
      const work=sourceWork(read,id,agent,signal,cache);
      const task={id,agent,signal,read,work,cache};
      preparing=task;
      // Only the directory's automatic selection can adopt this short-lived work.
      signal.addEventListener('abort',()=>{if(preparing===task)preparing=undefined},{once:true});
    }
    let readingHistory,mapHandoff,handoffTimer,firstProjection;
    // Direct navigation can start the authorized projection while the history
    // member mounts. Consume once, only in this initial check, never on retry.
    if(session.value&&data.value.agentId&&!standalone.value&&!offline.value&&!source.value&&
       !closedMap.value&&historyGate.value==='checking'){
      const id=session.value,agent=data.value.agentId;
      const task=readConversation(id,agent);
      firstProjection={id,agent,task,at:performance.now()};
      task.catch(()=>{if(firstProjection?.task===task)firstProjection=undefined});
    }
    function initialHistory(id,agent){
      const early=firstProjection;
      firstProjection=undefined;
      if(early?.id===id&&early.agent===agent&&historyGate.value==='checking'&&
         performance.now()-early.at<1200)return early.task;
      return readConversation(id,agent);
    }
    function takeHistory(id,agent){
      const value=mapHandoff;clearTimeout(handoffTimer);
      mapHandoff=undefined;
      if(value?.session===id&&value.agent===agent&&!historyGate.value&&!data.value.chatBusy)return value;
    }
    function readConversation(id,agent){
      if(readingHistory?.id===id&&readingHistory.agent===agent)return readingHistory.task;
      let deadline;
      const timeout=new Promise((_,reject)=>{deadline=setTimeout(reject,4500,Error('历史读取超时'))});
      const task=Promise.race([loadConversation(id,agent),timeout]).finally(()=>{
        clearTimeout(deadline);
        if(readingHistory?.task===task)readingHistory=undefined;
      });
      readingHistory={id,agent,task};
      return task;
    }
    async function loadConversation(id,agent){
      const member=await instance.memberContext('chat');
      const reply=await member.data.read('history',{});
      if(reply.status==='forbidden')throw Object.assign(Error('没有会话访问权限'),{status:403});
      if(reply.status!=='ready'||reply.value.session?.id!==id||reply.value.session.agentId!==agent)
        throw Error('历史会话暂不可读');
      return analysisHistoryView(reply.value);
    }
    function restorePairs(id,agent,visibleHistory,index,refs,grants){
      restoreExplore(id,agent,visibleHistory);
      const pairs=historicalPairs(visibleHistory,id,agent);
      const {byRun,known,add}=collectTurnMaps(visibleHistory,id,agent);
      const recorded=questionFrames({session:id,agent,frames:index},visibleHistory).filter(f=>publishedMap(f.ref));
      const temporary=new Set();
      if(temporaryFrames.size){
        const local={session:id,agent,frames:[...temporaryFrames.values()]};
        recorded.push(...questionFrames(local,visibleHistory));
        const order=new Map(visibleHistory.messages.map((m,i)=>[m.runId,i]));
        recorded.sort((a,b)=>order.get(a.run)-order.get(b.run));
      }
      for(const f of recorded)add(f.run,f.ref);
      if(visibleHistory.session?.id===id&&visibleHistory.session.agentId===agent){
        for(const {runId,message} of visibleHistory.messages){
          if(!runId||message?.role!=='user')continue;
          const body=message.content;
          const text=Array.isArray(body)?body.filter(p=>p?.type==='text').map(p=>p.text).join(''):body;
          const request=historyPrompt(text);
          if(request?.temporary)temporary.add(runId);
          if(!pairs.has(runId)&&request?.kind==='pointFacts'&&text.includes('以下统计基于当前范围全部记录'))
            pairs.set(runId,{question:request.label});
        }
      }
      for(const [run,ref] of recentRunBindings.get(id)??[])add(run,ref);
      const scoped=new Set([...byRun.values()].flatMap(v=>[...v]));
      const unresolved=refs.filter(ref=>!scoped.has(ref));
      runMapsAccess.value=byRun;checkedRuns.value=known;unscopedMaps.value=unresolved;
      const allowed=recorded.filter(f=>grants.get(f.ref)?.analysis&&grants.get(f.ref)?.view);
      temporaryRuns.value=temporary;
      checkedTurns.value=new Map([...pairs,...checkedTurns.value].filter(([run])=>!blockedTurn(run)||historyGate.value));
      const designs=designHistoryRuns(visibleHistory,id,agent).filter(key=>!designRuns.value.has(key));
      if(designs.length)designRuns.value=new Set([...designRuns.value,...designs]);
      return allowed;
    }
    // 首问只显示本次输入，历史消息仍等权限核对完成。
    const threadPaddingTop=24; // ShellConversation.vue 的 .thread 顶部内边距
    const submitView=shallowRef(null);
    function firstSubmitView(){
      const pane=dialogue.value;
      if(switching||!pane?.querySelector||analysisBlocked.value||historyGate.value)return null;
      const form=pane.querySelector('form.composer');
      const pending=pane.querySelector('.user-bubble.pending');
      const text=sending.value?form?.querySelector('textarea')?.value:pending?.textContent;
      if(!text?.trim()||!form?.getClientRects().length)return null;
      const area=pane.getBoundingClientRect(),box=form.getBoundingClientRect();
      const top=pending?.getBoundingClientRect().top??pane.querySelector('.sdk-agent-chat')?.getBoundingClientRect().top;
      if(top==null)return null;
      return {question:pending&&!sending.value?(historyPrompt(text)?.label??text):text,
        style:{'--submit-top':Math.max(0,top-area.top+(pending?0:threadPaddingTop))+'px',
          '--submit-foot':Math.max(0,area.bottom-box.bottom)+'px','--submit-height':box.height+'px',
          '--submit-width':box.width+'px'}};
    }
    // SDK 可能先撤掉 pending，再交付首条历史消息；仅在间隙替代欢迎页。
    const submitGraceMs=5000; // 限制等待时间，异常时恢复原生输入区
    watch(historyGate,(state,previous,cleanup)=>{
      if(state==='checking'||!submitView.value)return;
      if(state){submitView.value=null;return}
      const timer=setTimeout(()=>{submitView.value=null},submitGraceMs);
      cleanup(()=>clearTimeout(timer));
    },{flush:'sync'});
    watch(session,(id,previous)=>{
      if(previous||!id){
        stopFollowing();
        dialogue.value?.querySelector?.('.sdk-agent-chat .scroller')?.style?.removeProperty('--chora-turn-room');
      }
      submitView.value=id&&!previous?firstSubmitView():null;
      historyGate.value=id?'checking':'';
      mapGrants.value=new Map();runMapsAccess.value=new Map();checkedRuns.value=new Set();unscopedMaps.value=[];
    },{flush:'sync'});
    // Ordinary questions can check their sources before the editor mounts.
    const needsAccess=ref(false);
    watch(session,id=>{
      generatedHere.clear();
      firstProjection=readingHistory=undefined;
      needsAccess.value=false;
      if(preparing?.id!==id)preparing=undefined;
    },{flush:'sync'});
    watch([session,()=>!needsAccess.value&&fastReader.value?.analysisSources||mapMember.value?.component?.analysisSources,retryAccess,closedMap],([id,read],_,cleanup)=>{
      if((!id&&!closedMap.value)||!read)return;
      const controller=new AbortController(),{signal}=controller;
      const member=mapMember.value?.component;
      const agent=data.value.agentId;
      let timer,busy=false,fastRetry=true;
      const valid=()=>!offline.value&&!signal.aborted&&session.value===id&&data.value.agentId===agent;
      function readSources(){
        const pending=preparing;
        preparing=undefined;
        if(pending?.id===id&&pending.agent===agent&&pending.read===read&&!pending.signal.aborted){
          roundPagesCache=pending.cache;
          return pending.work;
        }
        return sourceWork(read,id,agent,signal,roundPagesCache);
      }
      async function verifySources(){
        const work=id?readSources():null;
        const sources=await work?.refs;
        if(!valid())return;
        if(sources?.error)throw sources.error;
        const refs=sources?.value??[];
        const linked=new Set([...refs,...(boundMaps.get(id)??[])]);
        if(closedMap.value)linked.add(closedMap.value);
        if(/^(live|board)-/.test(source.value))linked.add(source.value);
        const verify=!source.value&&!closedMap.value&&fastReader.value?.checkHistoryMap;
        if(linked.size&&!verify&&!member?.mapAccess){needsAccess.value=true;return}
        const entries=await roundParallel([...linked],async ref=>{
          signal.throwIfAborted();
          try{return [ref,await (verify?verify(ref,signal):member.mapAccess(ref,signal))]}
          catch{return [ref,{view:false,analysis:false,owner:false}]}
        });
        const index=await work?.index;
        if(index?.error)throw index.error;
        return {refs,index:index?.value??[],grants:new Map(entries),match:work?.match,prepareImage:work?.prepareImage};
      }
      const later=()=>{if(valid())timer=setTimeout(check,accessInterval)};
      async function check(){
        if(!valid()||busy)return;
        clearTimeout(timer);busy=true;clearTimeout(handoffTimer);mapHandoff=undefined;
        try{
          const [access,history]=await Promise.all([verifySources(),id?initialHistory(id,agent):null]);
          if(!valid()||!access)return;
          const {refs,index,grants}=access;
          mapGrants.value=grants;
          const current=grants.get(source.value);
          if(interruptedView&&!grants.get(interruptedView.ref)?.analysis)interruptedView=undefined;
          if(current&&!current.analysis){
            analysisBlocked.value=true;
            resetReplay();instant.value=null;
          }else if(current?.analysis&&current.view)analysisBlocked.value=false;
          const shared=[...grants.values()].some(status=>!status.owner);
          const allowed=id?restorePairs(id,agent,history,index,refs,grants):[];
          if(source.value&&grants.has(source.value)&&!grants.get(source.value).view){
            await closeSharedMap(source.value,'本地图已下架、无查看权限或暂不可核实。');
            if(!valid())return;
          }
          if(id&&historyGate.value==='checking'&&!source.value&&!closedMap.value&&
             [...grants.values()].every(g=>g.analysis&&g.view)){
            mapHandoff=access.match?.(history);
            if(mapHandoff)handoffTimer=setTimeout(()=>{mapHandoff=undefined},accessInterval);
          }
          const wasBlocked=['denied','forbidden','error'].includes(historyGate.value)||!!closedMap.value;
          readingRounds.value=!!allowed.length&&!frames.value.length;
          historyGate.value='';
          if(id&&!analysisBlocked.value&&!source.value&&!closedMap.value&&
             [...grants.values()].every(g=>g.analysis&&g.view)){
            access.prepareImage?.(history,run=>!blockedTurn(run));
          }
          if(id){
            const previous=frames.value;
            const restoredFrames=await restoreRounds(applicationFiles,id,agent,allowed,previous);
            if(!valid())return;
            if(frames.value===previous)frames.value=restoredFrames;
          }
          if(wasBlocked&&notice.value===replayFailure)notice.value='';
          if(wasBlocked&&!source.value&&mode.value==='chat'){
            const previous=closedMap.value;
            if(previous&&grants.get(previous)?.view){
              if(id&&id===collapsedSession)await bindHistory(id,previous);
              else await change({sourceRef:previous,analysisFocus:null,selectionSummary:null,editorState:null,proposal:null});
              // Restoring the source clears closedMap, invalidating this check's signal.
              // Wait for the normal detail layout, then restore the original session's pane.
              await nextTick();
              if(session.value===id&&source.value===previous&&priorAnalysisOpen)folded.value=false;
            }else if(previous&&accessNotice.value==='正在重新检查地图访问权限。'){
              accessNotice.value='暂时无法打开地图。请核对权限或网络连接后重试。';
            }else if(!previous&&id&&!data.value.draft){
              await restoreEdit(id);
              if(!valid()||source.value||mode.value!=='chat'||data.value.draft||closedMap.value)return;
              const refs=new Set(allowed.map(f=>f.ref));
              if(refs.size===1&&!recovered.value.some(item=>!refs.has(item.ref))){
                const ref=allowed[0].ref;
                if(mapGrants.value.get(ref)?.analysis&&await bindHistory(id,ref))recoveryIssue.value='';
              }
            }
          }
          if(shared)later();
        }catch(error){
          if(valid()){
            maskResult(error?.status===403?'forbidden':'error');
            if(fastRetry&&![401,403,404].includes(error?.status)){
              fastRetry=false;timer=setTimeout(check,450);
            }else later();
          }
        }finally{if(!signal.aborted)readingRounds.value=false;busy=false}
      }
      const foreground=()=>{if(!document.hidden)void check()};
      document.addEventListener('visibilitychange',foreground);
      window.addEventListener('focus',foreground);

      cleanup(()=>{
        clearTimeout(handoffTimer);mapHandoff=undefined;clearTimeout(timer);controller.abort();
        document.removeEventListener('visibilitychange',foreground);
        window.removeEventListener('focus',foreground);
        readingRounds.value=false;
      });
      void check();
    },{flush:'post',immediate:true});
    return {entryCard,mountMaps,warmMaps,historyOnly,screenLabel,screenBusy,toggleScreen,browserFull,commandSource:id=>layoutHistory(id,data.value.agentId),commands,roundIssue,savingRound,playCommand,analysisOnly,focusMaps,contextAllowed,retryContext,editorReady,chatReady,previewFallback,accountChanged,hiddenVerificationTurn,selectedMap,hasMapCard,submitView,visibleChoices,extraCount,pickerImages,showMoreMaps,toggleMoreMaps,clearPicker,pendingChoices,mapPicker,choiceError,choosingMap,mapChoices,analyzable,choicePrompt,showMapPicker,selectMap,refreshLabels,publishedSeconds,chooseFrequency,chooseReplay,refreshable,intervalSeconds,refreshBusy,lastRead,updateMessage,refreshedPair,openChange,changeMode,isLatest,baseline,destination,side,category,marked,labels,differences,metricSide,comparison,compareIssue,comparing,
      offline,loadingStep,smart,checkingSmart,analysisHistory,newMapChat,historyBox,mapHistory,historyIssue,historyLoading,canSeeHistory,showMapHistory,stopMapHistory,selectOperation,expandedTasks,pin,clearPin,frozenRound,showingObjects,comparisonNames,differenceText,replayHint,metricTitle,overlayOn,startCompare,compareNow,closeComparison,clearMarks,highlightTurn,turnFor,turnAction,evidence,evidenceRun,followRun,frameNumber,pickAnswer,canReplay,availableFrames,replayBusy,replayRun,playFrame,latestView,revealLinkedMap,facts,sending,syncIssue,syncOnReturn,historyGate,retryAccess,accessNotice,closedMap,analysisBlocked,openHistory,recovered,indexing,recoveryIssue,restored,legacyEdit,appliedOrigin,startMap,firstWizard,firstStarting,plansBox,showPlans,canReopen,firstCard,firstPublished,resumeFirst,openFirst,firstSchemes,firstCompared,firstSelected,firstBaseline,resumeFirstScheme,openFirstScheme,firstVisual,compareFirst,intercept,targets,targetBox,closeTargets,confirmTargets,suggestTargets,targetLabel,attachedMap,attachedTitle,detachMap,editDraft,openChatDraft,designStatus,designProblem,designRuns,exploreRuns,instant,fast,options,storeMessage,picking,showGuide,origin,chooseSite,startPick,...directory,warming,standalone,questions,content,visited,browse,pausedEditor,resume,editHint,pendingSwitch,discardAndContinue,wide,detail,split,compact,narrow,width,minWidth,maxWidth,startDrag,moveDrag,resizeKey,dialogue,keyCard,mode,chat,rail,folded,source,session,visible,heading,pending,notice,appliedNotice,appIcon,
      blockedTurn,turnMapsNotice,turnAvailableLinks,open,ask,choose,complete,follow,prompt,reopen,reading,selected,quoteSelection,gridBasis,gridCorrection,gridReport,gridTabs,gridFocus,focusGrid,direction,zones,zoneTab,gridIds,lon,lat,radius,parts,ruleForm,ruleError,setRule,scope,hasArea,canvas,
      historyMember,dialog,mapMember,previewMember,activeMap,previewVisible,paneOpen,candidate,cachedPreview,savedPreview,enqueuePreview,showDialog,closeDialog,editDialog,roundAction,reveal,mapPaths,
      reviewSharedComparison,
      stopBox,chatClick,confirmStop,dismissStop,exampleBox,example,applyExample,historyLabel,hasDraft:computed(()=>Boolean(data.value.draft))};
  }
});
