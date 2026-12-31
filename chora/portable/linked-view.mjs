import {defineComponent,h,ref,shallowRef,onBeforeUnmount,watch,computed} from 'vue';
import {keySelector} from '../src/multi/model.mjs';
import {boardCards,pairsFor} from './dashboard.mjs';
import {requestStats,parseStats,statistics} from './statistics.mjs';
import {identity} from './protocol.mjs';

export function useLinkedView(session,s,draft,dirty){
 const warning=ref('');
 const enabled=computed(()=>!!draft.value&&session.editable&&!dirty.value&&
   s.p.nodes.filter(keySelector).length===2&&pairsFor(s.p,boardCards(s.p)).length>0);
 const path=computed(()=>enabled.value?session.ids.address.replace('sourceRef=draft-','sourceRef=compare-')+'&standalone=1':'');
 let serial=0;
 watch(()=>JSON.stringify(s.p.nodes.filter(keySelector).map(n=>s.filters.get(n.id)?.values?.[0]??n.config.initialValue)),
   (_,old,cleanup)=>{
     const token=++serial,saved=draft.value;
     if(!enabled.value)return;
     const timer=setTimeout(async()=>{
       try{
         const message=await requestStats(session.ids.draft,saved,s.filters);
         if(serial!==token||saved!==draft.value||!enabled.value)return;
         localStorage.setItem(session.selectionKey,message);
         warning.value='';
       }catch{warning.value='浏览器未能保存联动选择。'}
     },120);
     cleanup(()=>{clearTimeout(timer);serial++});
   });
 return {path,warning};
}

const number=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2});
function chart(metric,rows){
 const values=rows.map(row=>row[metric.id]);
 const peak=Math.max(...values.map(Math.abs))||1;
 const signed=values.some(x=>x<0);
 return h('article',{key:metric.id},[
   h('h2',metric.title),
   ...values.map((v,i)=>h('div',{class:'cv-line',key:i},[
     h('span',rows[i].label),h('strong',{'data-number':v},number.format(v)),
     h('div',{class:'cv-track'},[h('i',{style:{
       width:Math.abs(v)/peak*(signed?50:100)+'%',left:(signed?50:0)+'%',
       transform:v<0?'translateX(-100%)':'none'
     }})])
   ]))
 ]);
}
function table({metrics,rows}){
 return h('div',{class:'cv-table'},[h('table',[
   h('thead',h('tr',[h('th','对比对象'),...metrics.map(m=>h('th',m.title))])),
   h('tbody',rows.map((row,i)=>h('tr',{key:i},[h('th',row.label),...metrics.map(m=>h('td',number.format(row[m.id])))])))
 ])]);
}
export const LinkedView=defineComponent({props:['session','data','refresh'],setup(props){
 const {session,data}=props,{draft,ids,selectionKey}=session;
 const result=shallowRef(null),error=ref(''),status=ref('正在核对选择…');
 let serial=0;
 async function update(){
   const current=++serial;
   try{
     const message=localStorage.getItem(selectionKey);
     const keys=await selectionKeys(session,message);
     const [owner,next]=await Promise.all([identity(session.api),statistics(draft.plan,data,keys)]);
     if(current!==serial)return;
     if(owner.domainId!==session.actor.domainId||owner.id!==session.actor.id||next.kind!=='pair')throw Error('账号或对比范围已改变');
     result.value=next;error.value='';
     status.value=message?'已同步地图选择':'草稿默认选择';
   }catch{
     if(current===serial){result.value=null;error.value='无法核对当前选择，请检查账号和草稿版本，刷新本体数据后重试。'}
   }
 }
 function receive(event){if(event.key===selectionKey||event.key===null)void update()}
 window.addEventListener('storage',receive);
 onBeforeUnmount(()=>{serial++;window.removeEventListener('storage',receive)});
 void update();
 return ()=>h('section',{class:'ce-linked'},[
   h('header',[h('div',[h('small','CHORA  /  联动仪表盘 · 草稿 v'+draft.revision),h('h1',draft.plan.title)]),
     h('a',{href:'#'+ids.address,target:'_blank',rel:'noopener'},'打开地图 ↗'),
     h('button',{onClick:props.refresh},'刷新本体数据')]),
   h('p',{role:error.value?'alert':'status'},error.value||status.value+' · 使用本窗口加载的本体数据'),
   result.value?h('div',{class:'cv-grid'},result.value.metrics.map(m=>chart(m,result.value.rows))):null,
   result.value?table(result.value):null
 ]);
}});
export async function selectionKeys({draft,ids},message){
 const fallback=()=>requestStats(ids.draft,draft).then(t=>parseStats(t).keys);
 if(!message)return fallback();
 const scope=parseStats(message);
 if('chora-edit-'+scope.key!==ids.draft||scope.keys.length!==2)throw Error('联动来源不一致');
 if(scope.revision<draft.revision)return fallback();
 if(scope.revision!==draft.revision)throw Error('草稿版本已更新');
 return scope.keys;
}
