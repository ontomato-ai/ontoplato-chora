import {questionIssue} from './sessions.mjs';
import {defineComponent,h,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue';
import {aggregations} from '../../src/multi/criteria.mjs';
import {compareSchemes,choiceChanges} from './first-compare.mjs';

import {comparisonBoard} from './comparison-board.mjs';

const colors=['#1769bf','#b94b10'];
const btn=(text,fn,primary=false)=>h('button',{type:'button',class:primary?'mx-primary':null,onClick:fn},text);
const pathName=value=>value?.split(' → ').map(s=>s.split(/[，,]/)[0]).join(' → ');
export function firstCompareDialog(question,schemes,services,select,close){
 return defineComponent({name:'ChoraFirstCompare',setup(){
   const dialog=ref(),pending=ref(true),error=ref(''),result=shallowRef(),board=shallowRef(),busy=ref(false);
   const currentPlan=shallowRef();
   async function save(){
     if(busy.value||!currentPlan.value)return;
     busy.value=true;error.value='';
     try{await services.saved(await services.save(currentPlan.value,AbortSignal.any([stop.signal,AbortSignal.timeout(90000)])));close()}
     catch(e){error.value=questionIssue(e,'对比地图保存未确认，请到我的地图查看。')}finally{busy.value=false}
   }
   const stop=new AbortController();
   const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(65000)]);
   onMounted(async()=>{
     dialog.value.showModal();
     try{
       result.value=await compareSchemes(question,schemes,await services.graph(signal),p=>services.read(p,signal));
       if(result.value.results.every(r=>r.status==='fulfilled'))board.value=comparisonBoard(result.value.results.map(r=>r.value),schemes,true);
     }catch(e){if(!stop.signal.aborted)error.value=questionIssue(e,'无法比较方案，请检查数据和权限后重试。')}
     finally{pending.value=false}
   });
   onBeforeUnmount(()=>stop.abort());
   function column(scheme,i){
     const entry=result.value?.results[i],available=entry?.status==='fulfilled',delta=result.value?.delta;
     const exclusive=delta?.[i?'right':'left'];
     const changed=choiceChanges(scheme,schemes[1-i]);
     const display=available?entry.value:null;
     return h('section',{class:'fd-visual-side',key:scheme.id,'aria-label':'方案 '+scheme.number+' 预览'},[
       h('h3','方案 '+scheme.number),
       h('dl',scheme.choices.map((choice,j)=>h('div',{key:j},[
         h('dt',{class:changed[j].path?'fd-different':null},[(changed[j].path?'路径有差异 · ':''),pathName(scheme.paths[j])]),
         h('dd',{class:changed[j].operation?'fd-different':null},(changed[j].operation?'口径有差异 · ':'')+(aggregations[choice?.operation]??'直接取值'))
       ]))),
       entry?.status==='rejected'?h('p',{role:'alert'},questionIssue(entry.reason,'该方案当前无法读取。')):null,
       display?h('p',{role:'status'},display.matched+' 个符合条件 · '+display.valid+' 个可比较'):null,
       exclusive?h('p',{class:'fd-exclusive',style:{borderColor:colors[i]}},
         '仅符合此方案的有 '+exclusive.length+' 个'+(exclusive.length?' · '+exclusive.slice(0,10).map(o=>o.label).join('、')+(exclusive.length>10?'等':''):'')):null,
       btn('从此方案继续修改或另存',()=>select(scheme),true)
     ]);
   }
   return ()=>h('dialog',{ref:dialog,class:'fb-review fd-dialog fd-visual-compare','aria-label':'历史方案并排预览',
     onCancel:e=>{e.preventDefault();if(!busy.value)close()}},[
     h('style',services.style),
     h('header',[h('strong','历史方案并排预览'),btn('关闭',close)]),
     h('p','按各方案保存时的条件重新计算。要查看原图，请返回地图方案。'),
     pending.value?h('p',{role:'status'},'正在读取两套方案…'):null,
     error.value?h('p',{role:'alert'},error.value):null,
     result.value?.delta?h('p','同时符合两个方案的有 '+result.value.delta.common+' 个对象'):result.value?.results.every(r=>r.status==='fulfilled')?
       h('p','两套方案的业务对象类型不同，分别显示符合条件的对象。'):null,
     h('div',{class:'fd-visual-grid'},schemes.map(column)),
     board.value?h('div',{class:'fd-side-canvas'},[services.preview(board.value.plan,board.value.data,p=>{currentPlan.value=p})]):null,
     board.value&&services.save?h('footer',[h('button',{type:'button',class:'mx-primary',disabled:busy.value||!currentPlan.value,onClick:save},busy.value?'正在保存…':'另存对比地图')]):null
   ]);
 }});
}
