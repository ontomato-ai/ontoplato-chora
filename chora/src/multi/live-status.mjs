import {ref,onMounted,onBeforeUnmount} from 'vue';
import {timestampMillis,beijingTime} from '../beijing-time.mjs';

export function ageLabel(value,now){
  const elapsed=now-timestampMillis(value);
  if(!Number.isFinite(elapsed))return '快照时间未知';
  if(elapsed<0)return '快照时间晚于本机时间';
  const seconds=Math.floor(elapsed/1000);
  return '距快照 '+(seconds<60?seconds+' 秒':Math.floor(seconds/60)+' 分 '+seconds%60+' 秒');
}
const Age={props:['stamp'],setup(props){
  const now=ref(Date.now());
  let tick;
  onMounted(()=>{tick=setInterval(()=>{if(!document.hidden)now.value=Date.now()},1000)});
  onBeforeUnmount(()=>clearInterval(tick));
  return ()=>ageLabel(props.stamp,now.value);
}};

export function liveStatus(h,plan,data){
  const layer=plan.layers.find(l=>l.live);
  if(!layer)return [];
  const rows=data[layer.source]??[];
  const stamp=beijingTime(rows[0]?.[layer.live]);
  if(!stamp)return [h('small',{role:'status'},'正在核对快照')];
  const title='快照 '+stamp+' 北京时间 · '+rows.length+' 个对象';
  return [
    h('small',{class:'mx-live-time',role:'status',title},title),
    h('small',{class:'mx-live-age',title:'按来源快照计算，与页面刷新时间分开'},[h(Age,{stamp:rows[0][layer.live]})]),
    layer.liveNote?h('details',{class:'mx-live-source'},[
      h('summary','来源与说明'),h('small',layer.liveNote),
      layer.bearing?h('small','箭头指向观测方向，菱形表示方向缺失。连线仅按采样顺序连接，不能据此推断连续航行。'):null
    ]):null
  ];
}
