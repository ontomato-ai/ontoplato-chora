// Keep brief user-facing guidance. Transport errors, identifiers and raw responses stay out of the UI.
export function questionIssue(error,fallback){
  if(error?.status===403)return '没有操作权限，请联系地图或会话的所有者。';
  if(error?.status===401)return '登录已过期，请重新登录后重试。';
  if(error?.name==='TimeoutError')return '请求超时，请检查当前进度后重试。';
  const text=error?.message;
  return typeof text==='string'&&/^[\p{Script=Han}，。、“”「」？！：；（）… ·]{2,120}$/u.test(text)?text:fallback;
}

export function sessionGroups(rows,now){
  const day=new Date(now);
  const today=day.setHours(0,0,0,0);
  const yesterday=day.setDate(day.getDate()-1);
  const groups=new Map(['今天','昨天','更早'].map(label=>[label,[]]));
  for(const row of rows){
    const date=Date.parse(row.fields.updatedAt);
    const label=date>=today?'今天':date>=yesterday?'昨天':Number.isFinite(date)?'更早':'时间未知';
    if(!groups.has(label))groups.set(label,[]);
    groups.get(label).push(row);
  }
  return [...groups].filter(([,items])=>items.length);
}

export function sessionPage(value,agentId,previous){
  const rows=new Map(previous.map(row=>[row.primaryKey,row]));
  if(!Array.isArray(value?.rows))throw Error('会话列表格式异常');
  for(const row of value.rows){
    if(row?.className!=='platform:AgentSession'||row.fields?.agentId!==agentId||
       typeof row.primaryKey!=='string'||!row.primaryKey||typeof row.label!=='string')
      throw Error('会话归属或标题异常');
    rows.set(row.primaryKey,row);
  }
  if(value.hasMore&&!value.nextCursor)throw Error('会话分页信息缺失');
  return {rows:[...rows.values()],cursor:value.nextCursor||''};
}

function historyActions(){
  return Object.fromEntries(['rename','remove','favorite','unfavorite'].map(key=>
    [key,usePanelOperation('history',key,{entry:false})]));
}
function unnamed(row){
 return !row.label.trim()||row.label==='未命名会话';
}
export function layoutHistorySafe(h,task){
 const {agent,sid,receipt}=task;
 if(!sid||!agent||h?.session?.id!==sid||h.session.agentId!==agent||h.hasMore||h.page?.olderCursor||
    !Array.isArray(h.messages)||!Array.isArray(h.runs)||h.pendingQuestions?.length)return false;
 if(!receipt&&!h.messages.length&&!h.runs.length&&!h.latestRun)return true;
 const users=h.messages.filter(m=>m.message?.role==='user'),run=h.runs[0];
 if(h.runs.length!==1||run?.status!=='stopped'||!run.id||users.length!==1||
    !users[0].id||users[0].runId!==run.id||h.messages.some(m=>m.runId!==run.id))return false;
 if(receipt)return run.id===receipt.runId&&users[0].id===receipt.messageId;
 const text=users[0].message.content;
 const body=Array.isArray(text)?text.filter(x=>x.type==='text').map(x=>x.text).join(''):text;
 return Boolean(task.question&&body===task.question);
}
export function sessionDirectory({deletionInfo,instance,data,session,change,standalone,notify,canDelete,removed,displayLabel,inspectHistory,reader,readDraftIndex,positionStore,restoreSelection,prepareSelection,checkingHistory,enablePreview,previewReady}){
  const rows=shallowRef([]),cursor=ref(''),query=ref(''),loading=ref(false),failure=ref('');
  const actions=historyActions();
  const menu=ref(null),optionsBox=ref(null),editing=ref(''),editBox=ref(null),draftTitle=ref('');
  const current=shallowRef(null),writing=ref(false),message=ref(''),clock=ref(Date.now());
  const partial=ref(false);
  // Cached labels never enter the directory used for operations or reconciliation.
  const preview=shallowRef([]),highlight=ref(null);
  const cachedHistory=computed(()=>preview.value.length>0);
  const historySelected=computed(()=>session.value||highlight.value);
  const grouped=computed(()=>sessionGroups(cachedHistory.value?preview.value:rows.value.filter(row=>!row.operation),clock.value));
  const cache=new Map();
  function evict(id){
    cache.delete(id);
    preference?.forget?.(id);
  }
  let lookup,earlySelection,firstDirectory;
  // A direct session can authorize its body without the sidebar. Never delay
  // restoring a session from the directory, a search, or a user refresh.
  let directEntry=session.value;
  // Give live authorization the network until it settles. The body target caps this
  // scheduling pause only. Neither timeout nor cancellation confers access.
  function deferClassification(id,signal){
    const bodyTargetMs=2000;
    signal.throwIfAborted();
    return new Promise(resolve=>{
      function resume(){
        clearTimeout(timer);
        signal.removeEventListener('abort',resume);
        stop();
        resolve();
      }
      const stop=watch([session,checkingHistory],([current,checking])=>{
        if(current!==id||!checking)resume();
      });
      const timer=setTimeout(resume,bodyTargetMs);
      signal.addEventListener('abort',resume,{once:true});
      if(session.value&&!checkingHistory())resume();
    });
  }
  async function classify(items,agent,signal,drafts){
    // Share directory pages only for this batch of history labels.
    const firstPages=new Map();
    let index=0;
    const result=[];
    async function readPurpose(id,stamp){
      if(!reader.value)throw Error('正在加载地图组件。');
      drafts.index??=readDraftIndex(agent,signal);
      // Only a live directory row may start the selected session read. Older readers
      // ignore the pending index, so reclassify linked runs with their actual IDs.
      const selected=id===resuming?.selected&&cachedHistory.value&&!query.value&&!session.value;
      if(selected)prepareSelection?.(id,agent,signal);
      const cached=stamp&&id!==session.value&&id!==resuming?.selected&&preference?.classification?.(id,stamp);
      // A pure layout thread stays hidden regardless of draft links. Never infer a main row this way.
      if(cached?.group==='edit'&&cached.firstKind==='edit')return cached;
      const lookup=drafts.index.then(index=>{signal.throwIfAborted();return index(id)});
      const [runs,initial]=await Promise.all([lookup,selected?reader.value(id,agent,signal,[],lookup):null]);
      signal.throwIfAborted();
      const memo=!runs.length&&cached;
      if(memo&&!selected)return memo;
      const purpose=selected&&(!runs.length||initial?.draftChecked)?initial:await reader.value(id,agent,signal,runs);
      signal.throwIfAborted();
      if(stamp&&!runs.length)preference?.remember?.(id,stamp,purpose);
      return purpose;
    }
    async function classifyRow(i){
      signal.throwIfAborted();
      const row=items[i],id=row.primaryKey;
      const stamp=row.fields.updatedAt;
      const hit=cache.get(id);
      let purpose;
      try{
        purpose=stamp&&!row.fields.running&&hit?.stamp===stamp&&hit.agent===agent?hit.purpose:
          await readPurpose(id,row.fields.running?null:stamp);
        signal.throwIfAborted();
        if(!row.fields.running&&stamp)cache.set(id,{agent,stamp,purpose});
      }catch{
        signal.throwIfAborted();
        partial.value=true;
      }
      if(inspectHistory&&purpose?.group==='main'&&(!purpose.firstKind||unnamed(row))){
        try{
          const checked=await inspectHistory(row,agent,firstPages);
          signal.throwIfAborted();
          if(checked.empty)purpose={group:'empty'};
          else if(checked.label&&unnamed(row))purpose={...purpose,label:checked.label};
        }catch{signal.throwIfAborted();partial.value=true;purpose=null}
      }
      const operation=!purpose?'pending':purpose.group==='main'?'':purpose.group;
      const title=displayLabel?.(row.label);
      const label=title&&purpose?.firstKind==='edit'&&!operation?'地理问答 · 含地图操作':purpose?.label||title||row.label;
      result[i]={...row,label,operation};
      // Only publish the contiguous, verified prefix. Never reorder the selected row.
      if(drafts.progress){
        const start=drafts.prefix;
        while(result[drafts.prefix])drafts.prefix++;
        if(drafts.prefix>start)rows.value=result.slice(0,drafts.prefix);
      }
      if(id===resuming?.selected&&!signal.aborted)openVerifiedTarget([result[i]]);
    }
    // Verify the selected row before filling the remaining network slots.
    const priority=cachedHistory.value&&resuming?.selected&&!session.value?
      items.findIndex(row=>row.primaryKey===resuming.selected):-1;
    if(priority>=0)await classifyRow(priority);
    async function worker(){
      while(index<items.length){
        const i=index++;
        if(i!==priority)await classifyRow(i);
      }
    }
    // During automatic restore leave the other slots for live history and map grants.
    // Cold starts, searches and ordinary pagination keep the usual four workers.
    const workers=(priority>=0&&earlySelection)||drafts.restored?1:4;
    if(workers===1&&earlySelection&&checkingHistory&&items.length>1){
      await deferClassification(earlySelection,signal);
      signal.throwIfAborted();
    }
    await Promise.all(Array.from({length:Math.min(items.length,workers)},worker));
    return result;
  }
  const identity=row=>({className:row.className,primaryKey:row.primaryKey});
  let sequence=0,timer,anchor;
  const historyList=ref(null);
  let visited=new Set(),retryMore=false;
  let preference,opening,saved,resuming,alignment,chosen,unavailable=false;
  function storageProblem(){
    if(!unavailable)notify({kind:'error',text:'无法保存或读取浏览位置，请检查浏览器存储设置。'});
    unavailable=true;
  }
  function persist(value){
    if(value?.selected&&value.selected===saved?.selected&&saved.workspace&&!value.workspace)
      value={...value,workspace:saved.workspace};
    saved=value;
    if(!preference)return;
    try{preference.write(value)}catch{storageProblem()}
  }
  const workspace=shallowRef(null);
  function saveWorkspace(id,view){
    if(!id||!preference||session.value!==id)return;
    const position=saved?.selected===id?saved:{selected:id,first:null,offset:0,top:0,pages:1};
    persist({...position,workspace:view});
  }
  async function openPreference(signal,direct){
    try{
      const store=await positionStore();
      if(signal.aborted)return;
      preference=store;
      if(!preference)return;
      if(chosen!==undefined){persist(saved);return}
      saved=preference.read();
      if(session.value&&saved?.selected===session.value&&saved?.workspace)
        workspace.value={...saved.workspace,id:saved.selected};
      if(saved&&!query.value&&(!session.value||session.value===saved.selected))resuming=saved;
      // Keep the account-change subscription and workspace restoration early.
      // Avoid mounting a second sidebar tree while the direct view is pending.
      if(direct&&direct===session.value&&checkingHistory?.())return;
      if(!query.value&&!rows.value.length){
        const items=preference.readPreview?.()?.filter(row=>!unnamed(row));
        if(!items?.length)return;
        preview.value=items;
        if(resuming){
          highlight.value=resuming.selected;
          alignment=resuming;
          await nextTick();
          if(!signal.aborted)alignHistory();
        }
      }
    }catch{if(!signal.aborted)storageProblem()}
    finally{nextTick(()=>{if(!signal.aborted)previewReady?.(!!(cachedHistory.value&&resuming?.selected))})}
  }
  function pickPreview(id){
    if(!cachedHistory.value||session.value||!preview.value.some(row=>row.primaryKey===id))return;
    highlight.value=id;
    resuming={...resuming,selected:id,pages:resuming?.pages??1,top:historyList.value?.scrollTop||0};
    if(failure.value)void load();
  }
  function storePosition(selected){
    const list=historyList.value;
    if(query.value||!list?.clientHeight){
      if(selected!==undefined)persist({selected,first:selected,offset:0,top:0,pages:1});
      return;
    }
    const pos=capturePosition();
    persist({selected:selected??saved?.selected??null,first:pos?.first?.dataset.historyId??null,
      offset:pos?.first?pos.offset-list.getBoundingClientRect().top:0,top:Math.max(0,list.scrollTop),pages:Math.max(1,visited.size)});
  }
  function selectHistory(id){
    if(!positionStore)return;
    chosen=id;resuming=null;highlight.value=null;
    if(!id){alignment=null;persist(null);return}
    if(cachedHistory.value&&earlySelection===id&&saved){
      persist({...saved,selected:id});
      return;
    }
    if(!alignment)storePosition(id);
    else persist({...alignment,selected:id});
  }
  // The first row cannot be held below its natural position by negative scrollTop.
  // Consume the temporary inset as the user scrolls, keeping the visible rows fixed.
  function placeRow(list,top){
    const inset=parseFloat(list.style?.paddingTop)||0;
    const target=top-inset;
    if(list.style)list.style.paddingTop=target<0?Math.min(-target,list.clientHeight)+'px':'';
    list.scrollTop=Math.max(0,target);
  }
  function historyScrolled(){
    const list=historyList.value;
    if(list?.style?.paddingTop&&list.scrollTop>0)placeRow(list,list.scrollTop);
    if(preference&&!resuming&&!alignment&&!query.value&&rows.value.length)storePosition();
    fillHistory();
  }
  function alignHistory(){
    const list=historyList.value;
    if(!alignment||!list?.clientHeight)return;
    const {first,offset,top}=alignment;
    const row=first&&Array.from(list.querySelectorAll('.chora-session')).find(el=>el.dataset.historyId===first);
    placeRow(list,row?list.scrollTop+row.getBoundingClientRect().top-list.getBoundingClientRect().top-offset:top);
    alignment=null;
  }
  function openVerifiedTarget(items){
    const id=resuming?.selected;
    if(!cachedHistory.value||!id||session.value||query.value||earlySelection)return;
    const target=items.find(row=>row.primaryKey===id&&!row.operation);
    if(!target)return;
    earlySelection=id;
    Promise.resolve(restoreSelection(identity(target))).catch(()=>{
      notify({kind:'error',text:'会话未能恢复，请重新打开。'});
    }).finally(()=>{if(earlySelection===id)earlySelection=null});
  }
  function resumeHistory(aligned){
    if(!resuming||query.value)return;
    const {selected}=resuming;
    if(rows.value.some(row=>row.primaryKey===selected&&row.operation==='pending'))return;
    const target=rows.value.find(row=>row.primaryKey===selected&&!row.operation);
    if(!aligned)alignment=resuming;
    resuming=null;
    alignHistory();
    if(selected&&!target)persist(null);
    if(target&&!session.value&&earlySelection!==selected){
      highlight.value=selected;
      Promise.resolve(restoreSelection(identity(target))).finally(()=>{highlight.value=null});
    }else highlight.value=null;
  }
  function fillHistory(){
    const list=historyList.value;
    if(!list?.clientHeight||loading.value||failure.value)return;
    alignHistory();
    if(!cursor.value||resuming)return;
    // Prefetch the next page within half a viewport, including pages with no visible rows.
    if(list.scrollHeight-list.scrollTop<=list.clientHeight*1.5)void load(true);
  }
  function capturePosition(active=false){
    const list=historyList.value;
    // An active row can move when sync prepends records even at scrollTop zero.
    if(!list?.clientHeight||(!list.scrollTop&&!list.style?.paddingTop&&(!active||!historySelected.value)))return null;
    const top=list.getBoundingClientRect().top;
    const nodes=Array.from(list.querySelectorAll('.chora-session'));
    const chosen=active&&nodes.find(el=>el.dataset.historyId===historySelected.value);
    const y=chosen&&chosen.getBoundingClientRect().top;
    const visible=chosen&&y>=top&&y<top+list.clientHeight;
    if(!visible&&!list.scrollTop&&!list.style?.paddingTop)return null;
    const first=visible?chosen:nodes.find(el=>el.getBoundingClientRect().bottom>top);
    return {list,first,offset:first?.getBoundingClientRect().top,scroll:list.scrollTop};
  }
  function restorePosition(position){
    if(!position||historyList.value!==position.list)return;
    const {list,first,offset,scroll}=position;
    const row=first?.isConnected?first:first&&Array.from(list.querySelectorAll('.chora-session')).find(el=>el.dataset.historyId===first.dataset.historyId);
    placeRow(list,row?list.scrollTop+row.getBoundingClientRect().top-offset:scroll);
  }
  // SDK reads may not accept an AbortSignal. Release the UI even if the SDK never settles.
  function bounded(task,signal){
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      const stop=()=>reject(signal.reason);
      signal.addEventListener('abort',stop,{once:true});
      Promise.resolve(task).then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop));
    });
  }
  // A title can narrow the live private directory, never identify or authorize a row.
  async function locate(member,agent,id){
    const search=preview.value.find(row=>row.primaryKey===id)?.label.trim();
    if(!search)return {};
    const answer=await member.data.read('rows',{search});
    if(answer.status==='forbidden')throw Error('没有会话访问权限');
    if(answer.status!=='ready')return {};
    const target=sessionPage(answer.value,agent,[]).rows.find(row=>row.primaryKey===id);
    return {target,agent};
  }
  async function prioritize(hit,signal,drafts){
    signal.throwIfAborted();
    const {target,agent,error}=hit;
    if(error?.message==='没有会话访问权限'||[401,403].includes(error?.status))throw error;
    // Unsupported search, rename or duplicate title: keep paging normally.
    const id=target?.primaryKey;
    if(!id||resuming?.selected!==id||session.value||query.value||agent!==data.value.agentId)return;
    await classify([target],agent,signal,drafts);
    if(earlySelection===id||session.value===id){
      drafts.restored=true;
      if(earlySelection===id&&checkingHistory)await deferClassification(id,signal);
    }
  }
  async function load(more=false,retry=true){
    if(standalone.value||(more&&(loading.value||!cursor.value)))return;
    lookup?.abort();
    lookup=new AbortController();
    const controller=lookup,{signal}=controller;
    const historyTimeoutMs=20000;
    const deadline=setTimeout(()=>controller.abort(),historyTimeoutMs);
    const request=++sequence;
    const params=query.value.trim()?{search:query.value.trim()}:{};
    if(more)params.cursor=cursor.value;
    else partial.value=false;
    loading.value=true;failure.value='';
    try{
      const drafts={};
      const direct=directEntry;
      if(reader.value&&positionStore&&!preference)opening=openPreference(signal,direct);
      directEntry=undefined;
      if(direct&&direct===session.value&&!more&&!params.search&&checkingHistory?.()){
        await deferClassification(direct,signal);
        signal.throwIfAborted();
      }
      const member=await bounded(instance.memberContext('history'),signal);
      const initial=firstDirectory;
      firstDirectory=undefined;
      const firstPage=initial&&!more&&!params.search?initial.then(result=>{
        if(result.error)throw result.error;
        return result.value;
      }):member.data.read('rows',{...params});
      if(reader.value){
        // The live directory is already in flight. Leave the identity request uncontended.
        drafts.index=Promise.resolve(opening).then(()=>{
          signal.throwIfAborted();
          return readDraftIndex(data.value.agentId,signal);
        });
        // Classification observes the failure even if the index settles before the directory.
        drafts.index.catch(()=>{if(!signal.aborted&&request===sequence)partial.value=true});
      }
      let prefetched=Promise.resolve(firstPage).then(value=>({value}),error=>({error}));
      await bounded(Promise.resolve(opening),signal);
      signal.throwIfAborted();
      // Refresh all previously loaded pages together so the list never shrinks to page one.
      const depth=more?1:Math.max(1,visited.size,resuming?.pages??0);
      // Allow one extra page if a new item displaced the last visible record.
      const last=more?null:rows.value.findLast(row=>!row.operation)?.primaryKey;
      const seen=more?new Set(visited):new Set();
      let next=more?rows.value:[],after='',shortcut;
      // Identity first. Race one scoped lookup with the existing directory, including page one.
      const deep=depth>2&&!params.search&&cachedHistory.value&&resuming?.selected&&!session.value;
      if(deep)shortcut=locate(member,data.value.agentId,resuming.selected)
        .then(hit=>({hit}),error=>({hit:{error}}));
      const pendingRows=[];
      for(let i=0;;i++){
        if(i>=depth){
          const missing=id=>id&&!next.some(row=>row.primaryKey===id);
          const locating=resuming&&(missing(resuming.selected)||missing(resuming.first))||!more&&!params.search&&missing(session.value);
          if(!locating&&(i>depth||!missing(last)))break;
        }
        signal.throwIfAborted();
        if(shortcut&&prefetched){
          const first=await bounded(Promise.race([prefetched,shortcut]),signal);
          if(first.hit){
            shortcut=null;
            await bounded(prioritize(first.hit,signal,drafts),signal);
          }
        }
        const ahead=prefetched&&await bounded(prefetched,signal);
        if(ahead?.error)throw ahead.error;
        const answer=ahead?.value??await bounded(member.data.read('rows',{...params}),signal);
        prefetched=undefined;
        if(request!==sequence)return;
        if(answer.status!=='ready'){
          if(answer.status==='forbidden'){
            rows.value=[];cursor.value='';visited.clear();
            throw Error('没有会话访问权限');
          }
          throw Error('会话加载失败');
        }
        const agent=data.value.agentId;
        const page=sessionPage(answer.value,agent,[]);
        seen.add(params.cursor||'');
        if(page.cursor&&seen.has(page.cursor))throw Error('会话分页异常');
        // One page of lookahead only, bounded by the previously visited depth.
        const restoring=cachedHistory.value&&resuming?.selected&&!session.value&&!earlySelection;
        const targetHere=restoring&&page.rows.some(row=>row.primaryKey===resuming.selected);
        if(page.cursor&&i+1<depth&&!targetHere){
          prefetched=member.data.read('rows',{...params,cursor:page.cursor}).then(value=>({value}),error=>({error}));
        }
        if(prefetched&&(restoring||deep)){
          pendingRows.push(...page.rows);
          params.cursor=page.cursor;
          continue;
        }
        const batch=pendingRows.length?[...pendingRows.splice(0),...page.rows]:page.rows;
        drafts.progress=!more&&!next.length&&!rows.value.length&&!cachedHistory.value&&!resuming;
        drafts.prefix=0;
        const items=await bounded(classify(batch,agent,signal,drafts),signal);
        if(request!==sequence)return;
        next=sessionPage({rows:items},agent,next).rows;
        after=page.cursor;
        if(!i&&!cachedHistory.value&&!rows.value.length&&after&&depth>1)rows.value=next;
        if(!after)break;
        params.cursor=after;
      }
      const aligned=cachedHistory.value&&!alignment&&historyList.value?.clientHeight;
      const position=more?null:capturePosition(true);
      preview.value=[];
      if(!query.value)preference?.writePreview?.(next.filter(row=>!row.operation));
      visited=seen;rows.value=next;cursor.value=after;clock.value=Date.now();
      await nextTick();
      if(request!==sequence)return;
      restorePosition(position);
      resumeHistory(aligned);
      if(!more&&!params.search&&session.value&&saved?.selected!==session.value){
        const list=historyList.value;
        const row=Array.from(list?.querySelectorAll?.('.chora-session')??[]).find(n=>n.dataset.historyId===session.value);
        if(row&&list.clientHeight)list.scrollTop+=row.getBoundingClientRect().top-list.getBoundingClientRect().top;
      }
      const id=session.value;
      if(id&&!resuming&&saved?.selected!==id&&rows.value.some(row=>row.primaryKey===id&&!row.operation))
        selectHistory(id);
    }catch(error){
      if(request!==sequence)return;
      if(error?.message==='没有会话访问权限'||[401,403].includes(error?.status)){
        preview.value=[];highlight.value=null;rows.value=[];cursor.value='';visited.clear();
        preference?.writePreview?.([]);
      }
      retryMore=more&&!!cursor.value;
      if(signal.aborted){
        opening=undefined;
        // Retry this directory only, once. Query changes and unmount invalidate sequence.
        if(retry&&!more&&rows.value.length){
          void load(false,false);
          return;
        }
      }
      failure.value=signal.aborted?'会话列表加载超时，请重试。':error?.message==='没有会话访问权限'?'没有会话访问权限':
        questionIssue({status:error?.status},'无法加载会话，请重试。');
    }finally{
      clearTimeout(deadline);
      if(request===sequence){
        preference?.flush?.();
        loading.value=false;
        await nextTick();
        if(request===sequence)fillHistory();
      }
    }
  }
  async function readDirectory(cursor){
    const member=await instance.memberContext('history');
    const answer=await member.data.read('rows',cursor?{cursor}:{});
    if(answer.status!=='ready')throw Error('会话目录暂不可用');
    const page=sessionPage(answer.value,data.value.agentId,[]);
    // Reuse the directory scan so background completions update even after the SDK detaches.
    const latest=new Map(page.rows.map(row=>[row.primaryKey,row]));
    rows.value=rows.value.map(row=>{
      const next=latest.get(row.primaryKey);
      if(!next)return row;
      if(next.fields.updatedAt!==row.fields.updatedAt||next.fields.running!==row.fields.running){
        evict(row.primaryKey);
        if(!loading.value)schedule();
      }
      if(next.fields.running===row.fields.running)return row;
      return {...row,fields:{...row.fields,running:next.fields.running}};
    });
    return page;
  }
  function forget(id){
    preference?.removePreview?.(id);
    preview.value=preview.value.filter(row=>row.primaryKey!==id);
    if(saved?.selected===id)selectHistory(null);
    else if(saved?.first===id)persist({...saved,first:null});
    lookup?.abort();evict(id);sequence++;loading.value=false;
    rows.value=rows.value.filter(row=>row.primaryKey!==id);
    if(current.value?.primaryKey===id){
      optionsBox.value?.hidePopover();
      if(editBox.value?.open)closeAction();
      current.value=null;menu.value=null;
    }
  }
  function schedule(){
    firstDirectory=undefined;lookup?.abort();clearTimeout(timer);sequence++;loading.value=true;
    timer=setTimeout(()=>load(),250);
  }
  watch(reader,value=>{
    if(value&&!preference&&!query.value){clearTimeout(timer);void load()}
    else schedule();
  });
  watch(query,()=>{
    alignment=null;resuming=null;preview.value=[];highlight.value=null;
    visited.clear();rows.value=[];cursor.value='';failure.value='';
    if(historyList.value){if(historyList.value.style)historyList.value.style.paddingTop='';historyList.value.scrollTop=0}
    schedule();
  });
  watch(session,id=>{
    if(id&&rows.value.some(row=>row.primaryKey===id&&!row.operation))selectHistory(id);
    if(id&&earlySelection!==id&&!rows.value.some(row=>row.primaryKey===id))schedule();
  });
  watch(()=>!!data.value.chatBusy,()=>{evict(session.value);schedule()});
  watch(historyList,(list,_,cleanup)=>{
    if(!list)return;
    const observer=new ResizeObserver(fillHistory);
    observer.observe(list);
    cleanup(()=>observer.disconnect());
  },{flush:'post'});
  let fallback;
  onMounted(()=>{
    if(reader.value)void load();
    else{
      loading.value=true;
      // Only start the first directory request. Rendering still waits for identity and classification.
      if(!standalone.value&&!query.value&&!directEntry)firstDirectory=nextTick().then(()=>instance.memberContext('history'))
        .then(member=>member.data.read('rows',{})).then(value=>({value}),error=>({error}));
      fallback=setTimeout(()=>{if(!reader.value){enablePreview?.();void load()}},5000);
    }
  });
  onBeforeUnmount(()=>{clearTimeout(fallback);lookup?.abort();clearTimeout(timer);sequence++});
  async function toggleMenu(row,event){
    const box=optionsBox.value;
    if(box.matches(':popover-open'))box.hidePopover();
    current.value=row;menu.value=row.primaryKey;anchor=event.currentTarget;
    await nextTick();
    const rect=anchor.getBoundingClientRect();
    box.showPopover();
    box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,rect.right-box.offsetWidth))+'px';
    box.style.top=Math.max(8,rect.bottom+box.offsetHeight+8>innerHeight?rect.top-box.offsetHeight:rect.bottom+4)+'px';
    box.querySelector('button')?.focus();
  }
  const deletion=shallowRef(null);
  async function beginAction(name){
    if(optionsBox.value?.matches(':popover-open'))optionsBox.value.hidePopover();
    menu.value=null;message.value='';deletion.value=null;
    if(name!=='rename'&&name!=='remove'){await applyAction(name);return}
    const row=current.value;
    if(!row||writing.value)return;
    if(name==='remove'){
      if(row.fields.favorite||row.fields.running)return;
      deletion.value={id:row.primaryKey,code:row.primaryKey.slice(-6),pending:true};
      void deletionInfo(row.primaryKey,data.value.agentId).then(info=>{
        if(deletion.value?.id===row.primaryKey)deletion.value={...deletion.value,info,pending:false};
      },()=>{if(deletion.value?.id===row.primaryKey)message.value='无法核对地图关联，请关闭后重试。'});
    }
    editing.value=name;draftTitle.value=name==='remove'?'':row.label;
    await nextTick();
    editBox.value.showModal();
    editBox.value.querySelector('input').select();
  }
  function closeAction(){
    deletion.value=null;editBox.value?.close();editing.value='';anchor?.focus();
  }
  async function applyAction(name){
    const row=current.value;
    if(writing.value||!row||!Object.hasOwn(actions,name))return;
    const title=draftTitle.value.trim();
    if(name==='rename'&&(!title||title.length>200))return;
    if(name==='remove'&&(!deletion.value||deletion.value.pending||editing.value!=='remove'||
      deletion.value.id!==row.primaryKey||row.fields.favorite||title!==deletion.value.code||
      rows.value.some(r=>r.primaryKey===row.primaryKey&&r.fields.favorite)))return;
    if(name==='remove'&&(row.fields.running||!canDelete(row.primaryKey))){
      notify({kind:'error',text:'请先结束任务、处理地图修改并清空输入框。'});return;
    }
    writing.value=true;message.value='';
    try{
      if(!await change({historyTarget:identity(row)}))throw Error('无法选择该会话，请刷新后重试。');
      await nextTick();
      if(data.value.historyTarget?.primaryKey!==row.primaryKey)throw Error('会话已切换，请重新选择。');
      const op=actions[name];
      if(op.unavailableReason.value)throw Error(op.unavailableReason.value);
      closeAction();
      const result=await op.run(name==='rename'?{title}:{});
      if(result?.decision!=='confirm')return;
      if(name==='remove'){
        const outcome=result.response?.outcome;
        if(result.response?.kind!=='dispatched'||outcome?.kind!=='success'||outcome.data?.sessionId!==row.primaryKey)
          throw Error('删除结果未确认，请刷新后重试。');
        forget(row.primaryKey);
        await removed(row.primaryKey);
      }
      await load();
    }catch(error){
      const text=questionIssue(error,'会话操作失败，请刷新后重试。');
      if(editing.value)message.value=text;
      else notify({kind:'error',text});
    }finally{
      if(data.value.historyTarget?.primaryKey===row.primaryKey)await change({historyTarget:null});
      writing.value=false;
    }
  }
  return {workspace,saveWorkspace,cachedHistory,historySelected,pickPreview,historyList,fillHistory,historyScrolled,selectHistory,retryHistory:()=>load(retryMore),invalidate(id){evict(id);schedule()},partial,readDirectory,forget,listed:()=>rows.value.map(row=>row.primaryKey),refreshHistory:schedule,grouped,query,loading,failure,cursor,load,identity,menu,optionsBox,editing,editBox,
    draftTitle,current,deletion,writing,message,toggleMenu,beginAction,closeAction,applyAction};
}
