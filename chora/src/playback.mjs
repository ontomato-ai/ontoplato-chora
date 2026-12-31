import {computed,defineComponent,h,onBeforeUnmount,ref,watch} from 'vue';
import {useMember,useMemberOutput,usePanelContext} from '@ontomato/sdk/panel';
import Animator from 'torque.js/lib/torque/animator.js';

export function playback(times,change,format=time=>new Date(time).toISOString()){
  const index=ref(-1),playing=ref(false);
  let clock;
  function pause(){clock?.pause();playing.value=false}
  function seek(i){
    index.value=i;
    const time=times.value[i];
    change(time==null?null:[time,time]);
  }
  function play(){
    if(playing.value){pause();return}
    const n=times.value.length,start=index.value<0||index.value===n-1?0:index.value;
    if(n<2)return;
    let ready=false;
    clock=new Animator(step=>{
      if(!ready||!playing.value)return;
      const i=Math.min(n-1,Math.floor(step));
      if(i!==index.value)seek(i);
    },{steps:n,animationDuration:n,loop:false,onPause:()=>{playing.value=false}});
    ready=true;seek(start);clock.step(start);playing.value=true;clock.start();
  }
  watch(times,()=>{pause();seek(-1)});
  onBeforeUnmount(pause);
  const render=()=>h('div',{'aria-label':'历史回放',style:{gridColumn:'1 / -1',display:'flex',alignItems:'center',gap:'8px',flexWrap:'wrap'}},[
    h('button',{type:'button',disabled:times.value.length<2,onClick:play},playing.value?'暂停回放':'播放历史'),
    h('input',{type:'range','aria-label':'历史帧',min:0,max:Math.max(0,times.value.length-1),value:Math.max(0,index.value),
      disabled:!times.value.length,onInput:e=>{pause();seek(e.target.valueAsNumber)}}),
    h('output',index.value<0?'全部时间':format(times.value[index.value])),
    h('button',{type:'button',onClick:()=>{pause();seek(-1)}},'全部时间')]);
  render.reset=()=>{pause();index.value=-1};
  return render;
}
export const ChoraPlayback=defineComponent({name:'ChoraPlayback',setup(){
  const member=useMember(),metric=member.data.use('metric'),field=member.projection.config.period;
  const times=computed(()=>metric.value.status==='ready'?[...new Set(metric.value.value.rows.map(r=>Date.parse(r[field])))].sort((a,b)=>a-b):[]);
  const selected=ref(null);
  const panel=usePanelContext();
  useMemberOutput('selection',()=>selected.value);
  if(!member.scoped)watch(selected,v=>panel.instance.output(member.key,'selection',v));
  const render=playback(times,range=>selected.value=range?JSON.stringify(range):null);
  return ()=>times.value.length&&times.value.every(Number.isFinite)?render():h('p',{role:'status'},metric.value.status==='loading'?'正在读取时段':'请绑定有效时间列');
}});
