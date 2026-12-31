import {defineComponent,h,onBeforeUnmount,ref,shallowRef} from 'vue';
import {Composer} from '../src/multi/page.mjs';
import {readMap} from './data.mjs';

import {reachSummary} from '../geo-agent/reach-report.mjs';
export {reachSummary};
function details(query,rows){
 if(['tour','route'].includes(query.op)&&rows?.[0]?.stops?.length){
   const r=rows[0];
   return h('span',{style:{overflowWrap:'anywhere'}},[
     h('strong',query.op==='tour'?'访问顺序　':'起点与终点　'),r.stops.join(' → '),
     '　共 '+(r.meters/1000).toFixed(2)+' 公里'+(r.seconds!=null?' · '+r.seconds+' 秒':'')
   ]);
 }
 if(query.op!=='isochrone'||!rows?.length)return null;
 const {nodes,complete,partial}=reachSummary(rows);
 return h('details',[
   h('summary','可达节点 '+nodes.length+' · 完整路段 '+complete+' · 部分可达 '+partial),
   h('p',nodes.map(([id,time])=>id+'（'+time+' 秒）').join('、'))
 ]);
}
export const AnalysisView=defineComponent({
 props:['recipe','rows','api'],
 setup(props){
   const dialog=ref(null),result=shallowRef(null),issue=ref('');
   const {base,query}=props.recipe;
   let controller;
   function close(){
     controller?.abort();
     result.value=null;
   }
   onBeforeUnmount(close);
   async function open(){
     close();
     issue.value='';
     if(!dialog.value.open)dialog.value.showModal();
     controller=new AbortController();
     const {signal}=controller;
     try{
       const {data}=await readMap(props.api(signal),base);
       if(!signal.aborted)result.value=data;
     }catch(e){if(!signal.aborted)issue.value='底图读取失败。'+e.message}
   }
   return ()=>h('div',{class:'ce-result'},[
     h('strong','分析结果'),
     h('button',{onClick:open,'aria-haspopup':'dialog'},'查看原始底图'),
     details(query,props.rows),
     h('details',[h('summary','计算口径'),h('p',base.title+' · '+props.recipe.base.sources.map(s=>s.name).join('、')),
       query.op==='isochrone'?h('p','从 '+query.start+' 出发，时间上限 '+query.seconds+' 秒。按方向统计路段，部分路段按剩余时间比例截取。'):null,
       query.radius!=null?h('p','直线范围半径 '+query.radius+' 米'):null,
       query.cost?h('p',(query.cost==='seconds'?'优先用时最少':'优先路程最短')+
         (query.returnToStart===true?'，最后返回起点':query.returnToStart===false?'，最后一站结束':'')):null,
       h('details',[h('summary','查看技术参数'),h('pre',JSON.stringify(query,null,2))])]),
     h('dialog',{ref:dialog,class:'ce-original','aria-label':'原始底图',onClose:close},[
       h('header',[h('strong','原始底图'),h('small','当前可读本体数据 · 不含计算结果'),
         h('button',{autofocus:true,onClick:()=>dialog.value.close()},'返回分析结果')]),
       result.value?h(Composer,{plan:base,class:'mx-report',reader:async s=>result.value[s.id],
         adapters:{readOnly:true,lockSources:true,externalRefresh:true}},{authorTools:()=>null}):
         issue.value?h('p',{role:'alert'},[issue.value,h('button',{onClick:open},'重试')]):
           h('p',{role:'status'},'正在读取底图…')
     ])
   ]);
 }
});
