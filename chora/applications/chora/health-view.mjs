import {updateNotices} from './collection-notices.mjs';
import {latestOpenings} from './opening-trace.mjs';
import {ref,shallowRef,h,onMounted,onBeforeUnmount,Teleport} from 'vue';
import {identity} from '../../portable/protocol.mjs';
import {readHealth} from './task-health.mjs';

const time=t=>Number.isFinite(t)?new Date(t).toLocaleString('zh-CN',{hour12:false}):'无可用时间';
const seconds=ms=>Math.round(ms/1000)+' 秒';
function detail(item){
 const facts=[['调度间隔',seconds(item.period)],['最近成功',time(item.lastTime)],['来源快照',time(item.stamp)],
  ['完成轮次中的失败数',item.failures+' / '+item.total],['连续失败',item.streak+' 次'],
  ['最长断档',item.gap?seconds(item.gap):'未发现'],['断档提醒阈值',seconds(item.limit)]];
 if(item.failure)facts.push(['最近失败原因',item.failure]);
 for(const event of (item.events??[]).slice(-2).reverse()){
   facts.push([event.down?'采集断档':'采集恢复',time(event.at)]);
 }
 return h('section',{style:'margin:14px 0;padding:14px;border:1px solid #8885;border-radius:10px'},[
   h('strong',item.title),h('b',{style:'float:right;color:'+(item.alert?'#c33122':'inherit')},item.state),
   h('dl',{style:'display:grid;grid-template-columns:1fr auto;gap:7px;margin:12px 0 0'},
     facts.flatMap(([name,value])=>[h('dt',name),h('dd',{style:'margin:0;text-align:right'},value)]))
 ]);
}
function diagnostics(){
 const rows=latestOpenings();
 if(!rows.length)return null;
 return h('details',{style:'margin:12px 0'},[h('summary','最近展开耗时（仅本页）'),
   ...rows.map(r=>h('p',[h('strong',r.id+' · '+r.result+' · '+r.ms+' ms'),
     h('br'),[r.phase,r.cause,...r.waiting].filter(Boolean).join(' · '),h('br'),
     r.steps.map(s=>s.name+' '+(s.ms==null?'@'+s.at:s.ms)+' ms'+(s.cause?' '+s.cause:'')).join(' / ')]))]);
}
export function healthView(transport,files,notify){
 return {name:'ChoraTaskHealth',props:['icon'],setup(props){
   const rows=shallowRef([]),box=ref(),busy=ref(false),message=ref(''),checked=ref('');
   let timer,job,closed=false;
   const stop=()=>{clearTimeout(timer);job?.abort();job=null;rows.value=[];checked.value='';busy.value=false;box.value?.close()};
   async function refresh(){
     if(closed||document.hidden||busy.value)return;
     clearTimeout(timer);
     const ctrl=job=new AbortController();
     busy.value=true;
     try{
       const api=transport(AbortSignal.any([ctrl.signal,AbortSignal.timeout(10000)]));
       let unavailable=false;
       const data=await readHealth(api,identity,Date.now,async(actor,tasks)=>{
         unavailable=await updateNotices({api,actor,tasks,files,notify,signal:ctrl.signal});
       });
       if(ctrl.signal.aborted)return;
       rows.value=data;message.value=unavailable?'通知状态暂不可用，请稍后重试。':'';checked.value=time(Date.now());
     }catch(error){
       if(ctrl.signal.aborted)return;
       rows.value=[];checked.value='';
       message.value=[401,403].includes(error.status)?'当前账号无法读取任务。':'监控暂不可用，请重试。';
     }finally{
       if(ctrl===job){busy.value=false;timer=setTimeout(refresh,30000)}
     }
   }
   function visibility(){if(document.hidden)stop();else refresh()}
   onMounted(()=>{document.addEventListener('visibilitychange',visibility);timer=setTimeout(refresh,4000)});
   onBeforeUnmount(()=>{closed=true;stop();document.removeEventListener('visibilitychange',visibility)});
   function show(){box.value.showModal();void refresh()}
   return ()=>{
     const alarms=rows.value.filter(r=>r.alert);
     return [h('button',{type:'button',onClick:show,'aria-label':'采集监控'},[
       props.icon&&h(props.icon,{size:16}),'采集监控',message.value?' · 未核实':alarms.length?h('b',{style:'color:#c33122'},'异常 '+alarms.length):null]),
       h(Teleport,{to:'body'},[
         h('dialog',{ref:box,'aria-label':'采集任务健康监控',style:'width:min(460px,88vw);max-height:78vh;border:1px solid #8885;border-radius:14px;padding:22px;color:CanvasText;background:Canvas;font:14px/1.6 system-ui'},[
           h('strong',{style:'font-size:18px'},'采集任务健康监控'),
           h('button',{style:'float:right',onClick:()=>box.value.close()},'关闭'),
           h('p','仅显示本人创建并执行的周期动作。工作台在前台时每 30 秒检查最近 30 轮，快照超过 1.5 个周期未更新时通知一次，恢复时再通知一次。巡检任务不重复推送。'),
           message.value?h('p',{role:'alert'},message.value):null,
           ...rows.value.map(detail),diagnostics(),
           !rows.value.length&&checked.value?h('p','暂无符合条件的任务'):null,
           h('small',checked.value?'上次检查 '+checked.value:''),
           h('button',{style:'float:right',disabled:busy.value,onClick:refresh},busy.value?'检查中…':'立即检查')
         ])
       ])];
   };
 }};
}
