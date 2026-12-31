import {toolLabel} from '../src/multi/tool-icons.mjs';
import {chartResult,currentChart,restoreChart} from '../src/multi/chart-turn.mjs';
import {h,shallowRef,ref,nextTick} from 'vue';
import {portablePlan} from './protocol.mjs';
import {coverageInput,compareReach,reachSource} from '../src/multi/reach.mjs';
import {describeEdit} from './edit-journal.mjs';

export async function fingerprint(rows){
 const input=new TextEncoder().encode(JSON.stringify(rows));
 const bytes=await crypto.subtle.digest('SHA-256',input);
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
function inputs(state){
 const rows={};
 for(const {id} of state.p.sources){
   if(state.loading[id]||state.errors[id]||!Array.isArray(state.rows[id]))return;
   rows[id]=state.rows[id];
 }
 return rows;
}
export async function commandFrame(s,before,prior){
 const rows=inputs(s),after=portablePlan(s.p);
 if(!rows)throw Error('地图数据未就绪');
 let summary=describeEdit(before,after);
 if(prior!==undefined){
   before.turnFilter=prior;
   after.turnFilter=currentChart(s);
   const {facts}=chartResult(s);
   summary=facts.filter+' · '+facts.count+' 条明细';
 }
 if(reachSource(after)&&JSON.stringify(before.reach)!==JSON.stringify(after.reach)){
   const data=coverageInput(s);
   const count=q=>compareReach(data,q??data.initial).shown.length;
   const q=after.reach;
   summary=q.origins.join('、')+' · '+q.limit+(data.unit==='m'?'米':'分钟')+' · '+(q.category||'全部类别')+
     ' · '+({shared:'共同覆盖',all:'去重覆盖',added:'第二站新增',outside:'范围外'})[q.part]+' · '+count(before.reach)+' → '+count(q)+' 处';
 }
 return {before,after,summary,digest:await fingerprint(rows)};
}
export function commandPreview(s,Composer,current,continueFrom){
 const active=shallowRef(null),dialog=ref(null);
 let sequence=0;
 async function show(raw,digest,title,follow=false){
   const rows=inputs(s);
   if(!rows)return false;
   const {turnFilter,...config}=raw;
   const plan=portablePlan(config);
   if(JSON.stringify(plan.sources)!==JSON.stringify(portablePlan(s.p).sources)||await fingerprint(rows)!==digest||!current())throw Error('数据已变化');
   if(follow){
     await continueFrom(plan,turnFilter);
     return true;
   }
   active.value={plan,turnFilter,rows,title,key:++sequence};
   await nextTick();
   dialog.value.showModal();
   return true;
 }
 function render(){
   const item=active.value;
   if(!item)return null;
   return h('dialog',{ref:dialog,'aria-label':'地图修改回放',onClose:()=>{active.value=null},
     class:'chora-round-dialog'},[
     h('header',[
       h('strong','只读回放 · '+item.title),
       h('button',{type:'button',onClick:()=>dialog.value.close()},toolLabel('close','退出回放'))]),
     h(Composer,{key:item.key,plan:item.plan,reader:async source=>item.rows[source.id],
       adapters:{onRoundLoaded:state=>restoreChart(state,item.turnFilter),workspace:true,readOnly:true,lockSources:true,externalRefresh:true,baseRegistry:s.adapters.baseRegistry}})
   ]);
 }
 return {show,render};
}
