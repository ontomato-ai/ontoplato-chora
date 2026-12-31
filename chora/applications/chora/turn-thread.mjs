import {chartResult,restoreChart} from '../../src/multi/chart-turn.mjs';
import {h,onBeforeUnmount,onMounted,ref,shallowRef,watch,defineComponent,markRaw,Teleport} from 'vue';
import {createState} from '../../src/multi/state.mjs';
import {compareReach,coverageInput} from '../../src/multi/reach.mjs';
import {coverageFacts,explainChange,orderCommands,questionMaps} from '../../src/multi/turn-analysis.mjs';
import {fingerprint} from '../../portable/command-preview.mjs';
import {bindSnapshot,readSnapshot} from '../../portable/snapshot.mjs';

// Start only for a mounted turn near the viewport. Leaving the thread cancels queued and running captures.
const TurnImage=defineComponent({props:['load'],setup(props){
 const image=ref(''),failed=ref(false);
 const marker=ref(null),paused=ref(true),visible=ref(typeof IntersectionObserver==='undefined');
 let observer,visibility;
 onMounted(()=>{
   const content=marker.value.closest('.chora-content');
   const sync=()=>{paused.value=!!content?.querySelector(':scope > .chora-directory')};
   if(content){
     observer=new MutationObserver(sync);
     observer.observe(content,{childList:true});
   }
   if(typeof IntersectionObserver!=='undefined'){
     const target=marker.value.parentElement??marker.value;
     const root=marker.value.closest('.chora-dialogue');
     visibility=new IntersectionObserver(entries=>{
       if(entries.some(e=>e.isIntersecting)){visible.value=true;visibility?.disconnect();visibility=null}
     },{root,rootMargin:'240px 0px'});
     visibility.observe(target);
   }
   sync();
 });
 onBeforeUnmount(()=>{observer?.disconnect();visibility?.disconnect()});
 watch([()=>props.load,paused,visible],async([load,hidden,inView],old,cleanup)=>{
   if(load!==old?.[0]){image.value='';failed.value=false}
   if(hidden||!inView||image.value)return;
   const controller=new AbortController();
   cleanup(()=>controller.abort());
   failed.value=false;
   try{
     const result=await load(controller.signal);
     if(!controller.signal.aborted)image.value=result.image;
   }catch{
     if(!controller.signal.aborted)failed.value=true;
   }
 },{immediate:true});
 return ()=>[h('span',{hidden:true,ref:marker}),image.value?h('img',{src:image.value,alt:'本轮地图',loading:'lazy',decoding:'async'}):
   h('span',{role:'status'},failed.value?'截图未生成，点击查看本轮地图。':'正在生成本轮地图截图…')];
}});

function describe(step,rows){
 const {turnFilter,...plan}=step.after;
 const s=createState(plan,null,{readOnly:true});
 try{
   Object.assign(s.rows,rows);
   if(turnFilter!==undefined){
     restoreChart(s,turnFilter);
     const {text,facts}=chartResult(s);
     return {text,facts};
   }
   const data=coverageInput(s);
   if(!data)return {text:step.summary};
   const now=coverageFacts(s);
   const previous=compareReach(data,step.before.reach??data.initial);
   return {text:explainChange({count:previous.shown.length},now),facts:now};
 }finally{s.dispose()}
}
function icon(Icon,name){
 return Icon?h(Icon(name),{size:16,'aria-hidden':true}):null;
}
function action(Icon,name,text,click){
 return h('button',{type:'button',onClick:click},[icon(Icon,name),h('span',text)]);
}
function turn(result,play,Icon,activeMap){
 const {step,text,facts,load,caption}=result;
 const isActive=Boolean(activeMap?.round&&activeMap.stepId===step.id);
 return h('section',{key:step.id,class:caption?'chora-question-map':'chora-inline-turn'},[
   caption?h('div',{class:'chora-round-meta'},caption):[
   h('div',{class:'chora-turn-question'},step.text),
   h('div',{class:'chora-round-meta'},'地理 Chora · '+(facts?'按当轮数据计算':'地图调整')+'　'+new Date(step.time).toLocaleTimeString('zh-CN')),
   h('div',{class:'chora-turn-reply'},text)],
   h('button',{type:'button',class:['chora-round-card',isActive?'is-active':''],'aria-label':'查看本轮地图和明细',onClick:()=>play(step)},[
     load?h(TurnImage,{load}):null,
     h('span',{class:'chora-map-card-caption'},[
       h('strong',step.summary),h('span',[icon(Icon,'maximize-2'),isActive?'正在右侧查看':'在右侧查看'])
     ])
   ]),
   h('div',{class:'chora-round-actions'},[
     action(Icon,'message-square','基于这轮继续追问',()=>play(step,false,true)),
     action(Icon,'clock','查看修改前',()=>play(step,true))
   ])
 ]);
}
export function commandThreads(transport,signal,render,roundCache){
 const groups=new WeakMap();
 async function timeline(props){
   const {items,session,history}=props;
   const log=await history(session);
   const ordered=orderCommands(items,log);
   const loads=new Map(),digests=new Map();
   const turns=await Promise.all(ordered.map(async({step,anchor})=>{
     try{
       if(!step.source.startsWith(session+'.'))return {anchor,step,text:step.summary};
       if(!loads.has(step.source))loads.set(step.source,readSnapshot(transport(AbortSignal.any([signal,AbortSignal.timeout(25000)])),step.source));
       const snapshot=await loads.get(step.source);
       const rows=bindSnapshot(snapshot,step.after);
       if(!digests.has(step.source))digests.set(step.source,fingerprint(rows));
       if(await digests.get(step.source)!==step.digest)throw Error('地图数据不一致');
       const info=describe(step,rows);
       const {turnFilter,...plan}=step.after;
       // Remounts and question cards can reference the same verified turn.
       let image,sourceSnapshot=snapshot;
       info.load=async stop=>{
         stop.throwIfAborted();
         if(!image){
           const saved=await roundCache?.get(session,step.id,step.digest);
           stop.throwIfAborted();
           if(saved?.image){
             image=saved.image;
             sourceSnapshot=null;
           }else{
             const result=await render(step.source,stop,{...sourceSnapshot,plan,onRoundLoaded:state=>restoreChart(state,turnFilter)});
             stop.throwIfAborted();
             image=result.image;
             sourceSnapshot=null;
             void roundCache?.put({session,stepId:step.id,digest:step.digest,image,layoutVersion:3},stop);
           }
         }
         return {image};
       };
       return {anchor,step,...info};
     }catch{return {anchor,step,error:true}}
   }));
   return {rows:[...questionMaps(turns,log),...turns],anchors:new Set(log.messages.map(m=>m.id))};
 }
 return markRaw(defineComponent({props:['items','message','session','play','history','icon','activeMap'],setup(props){
   const marker=ref(null),target=shallowRef(null),rows=shallowRef([]),issue=ref(false);
   onMounted(()=>{target.value=marker.value?.closest('.response')});
   watch([()=>props.items,()=>props.session,()=>props.message.messageId],async(_,old,cleanup)=>{
     rows.value=[];issue.value=false;
     const {items,session,message}=props;
     if(!items.length||message.sessionId!==session)return;
     let stale=false;cleanup(()=>{stale=true});
     if(!groups.has(items))groups.set(items,timeline(props));
     try{
       const cached=groups.get(items);
       let results=await cached;
       if(!stale&&!results.anchors.has(message.messageId)){
         if(cached===groups.get(items))groups.set(items,timeline(props));
         results=await groups.get(items);
       }
       if(!stale)rows.value=results.rows.filter(row=>row.anchor===message.messageId);
     }catch{if(!stale)issue.value=true}
   },{immediate:true});
   return ()=>[h('span',{hidden:true,ref:marker}),target.value?h(Teleport,{to:target.value},[
     issue.value?h('p','地图记录加载失败，请重开会话。'):null,
     rows.value.some(r=>r.step.id===props.items[0]?.id&&!r.caption&&!r.error)?
       h('div',{class:'chora-round-actions chora-round-start'},[
         action(props.icon,'clock','查看首次修改前的地图',()=>props.play(props.items[0],true)),
         action(props.icon,'message-square','从首次修改前继续追问',()=>props.play(props.items[0],true,true))
       ]):null,
     ...rows.value.map(row=>row.error?h('p','当轮地图数据无法核实，未展示历史内容。'):turn(row,props.play,props.icon,props.activeMap))
   ]):null];
 }}));
}
