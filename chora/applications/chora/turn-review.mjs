import {sourceTurn,proposeSources} from './source-turn.mjs';
import {readCombined} from '../../geo-agent/combined-map.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';
import {identity} from '../../portable/protocol.mjs';
import {h,shallowRef,onBeforeUnmount} from 'vue';
import {mapTurn,editProposal,applyProposal} from './map-turn.mjs';

export function turnReview(state,services,controls){
 const pending=shallowRef();
 const {item}=controls;
 const stop=new AbortController();
 let work;
 const clear=()=>{work?.abort();pending.value=null};
 async function verify(next,signal=AbortSignal.any([stop.signal,AbortSignal.timeout(30000)])){
   const api=services.transport(signal);
   const {data}=await readCombined(api,{...next.plan,choraLayers:next.choraLayers});
   if(!sameConfig(data,next.data)||!sameConfig(await identity(api),item.owner))throw Error('来源发生变化');
 }
 if(item?.expanded)services.guard.verify=async()=>{
   try{await verify(item)}catch(error){if(!stop.signal.aborted)throw error}
 };
 async function run(turn,proposal){
   const job=work=new AbortController();
   const signal=AbortSignal.any([job.signal,AbortSignal.timeout(60000)]);
   pending.value={loading:true};
   try{
     if(!proposal){
       const next=await proposeSources(item,state,turn,services.transport(signal),signal);
       signal.throwIfAborted();
       pending.value={proposal:next};
       return;
     }
     await verify(proposal.rebind,signal);
     signal.throwIfAborted();
     if(proposal.base!==JSON.stringify(state.p)||controls.busy())throw Error('地图已变化');
     controls.replace(proposal.rebind);
     clear();
   }catch(e){
     if(job.signal.aborted)return;
     notify(signal.aborted?'核对超时，未改变地图，请重试。':
       /^请明确要加入|^请指明|^仅可在未发布|^原关联对象|^当前来源已有/.test(e.message)?e.message:'无法核对来源、空间字段或权限，已保留原图，请重新核对。');
   }
 }
 const notify=message=>{pending.value={message}};
 function prepare(turn,picks={}){
   try{
     const proposal=editProposal(state,turn,picks);
     pending.value={proposal,turn,picks};
   }catch(error){
     notify(error.message||'请指明要修改的图层、图表或地图样式。');
   }
 }
 function receive(text){
   const normal=mapTurn(text,state.p);
   const turn=item?.ref&&normal.kind!=='new'&&normal.kind!=='save'&&normal.kind!=='publish'?sourceTurn(text)??normal:normal;
   if(turn.kind==='ask')return false;
   if(controls.busy()||pending.value)return '请先处理右侧的地图操作。';
   if(turn.kind==='new'){
     if(!services.requestClose())return '请先保存当前修改或放弃修改，再发送新问题。';
     return false;
   }
   if(turn.kind==='source')void run(turn);
   else if(turn.kind==='clarify')notify(turn.message);
   else if(turn.kind==='save'||turn.kind==='publish')controls.request(turn,notify);
   else prepare(turn);
   return true;
 }
 services.guard.receive=receive;
 services.guard.explain=notify;
 if(services.guard.follow){
   const text=services.guard.follow;
   delete services.guard.follow;
   queueMicrotask(()=>{
     if(stop.signal.aborted)return;
     const result=receive(text);
     if(result!==true)notify(result||'已定位到该地图，请单独说明需要修改的内容。');
   });
 }
 onBeforeUnmount(()=>{stop.abort();clear();if(services.guard.receive===receive){delete services.guard.receive;delete services.guard.explain;delete services.guard.verify}});
 function apply(proposal){
   try{
     if(services.guard.receive!==receive||controls.busy())throw Error('当前地图正在更新。');
     if(proposal.base!==JSON.stringify(state.p))throw Error('地图已变化，请重新提出修改。');
     if(proposal.rebind)return void run(null,proposal);
     controls.enter();
     applyProposal(state,proposal);
     clear();
   }catch(error){notify(error.message)}
 }
 const button=(label,click,primary=false)=>h('button',{type:'button',class:primary?'mx-primary':'',onClick:click},label);
 function render(){
   if(!pending.value)return null;
   const {turn,proposal,picks,message}=pending.value;
   const choice=proposal?.choices?.[0];
   const content=pending.value.loading?[h('span',{role:'status'},'正在核对来源与关联结果…'),button('取消',clear)]:message?[h('span',{role:'status'},message),button('知道了',clear)]:
     choice?[h('strong','要修改哪一项？'),...choice.options.map(o=>button(o.label+' · '+o.type,()=>prepare(turn,{...picks,[choice.index]:o.id}))),button('取消',clear)]:
     [h('span',proposal.lines.join('，')),button('取消',clear),button('应用修改',()=>apply(proposal),true)];
   return h('div',{class:'xp-save xp-review','aria-label':'核对地图修改'},content);
 }
 return {render,pending};
}
