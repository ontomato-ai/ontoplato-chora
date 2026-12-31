import {computed,h,onBeforeUnmount,reactive,ref,shallowRef,watch} from 'vue';
import {contextFrame,ramp,rangeOf} from './track-analysis.mjs';
import {beijingTime} from '../beijing-time.mjs';

export function overlaySeries(rows){
  const groups=new Map(),range=rangeOf(rows.map(p=>p.value));
  if(!range)throw Error('没有有效数值');
  for(const r of rows){
    if(!groups.has(r.key))groups.set(r.key,[]);
    groups.get(r.key).push({...r,color:ramp(r.value,range)});
  }
  for(const list of groups.values()){
    list.sort((a,b)=>a.t-b.t);
    if(list.some((p,i)=>list[i-1]?.t===p.t))throw Error('同一对象同一时刻重复');
  }
  return {groups,range};
}
const labels={key:'对象标识',x:'经度',y:'纬度',time:'时间',value:'数值'};
function select(title,list,value,change){
  return h('label',[title,h('select',{value,'aria-label':'叠加'+title,onChange:e=>change(e.target.value)},[
    h('option',{value:''},'选择'),...list.map(r=>h('option',{value:r.id,title:r.id},r.label+' · '+r.id))])]);
}
const stamp=t=>beijingTime(new Date(t).toISOString());
export function useOverlay(s,source,session,current){
  const types=ref([]),attrs=ref([]),fields=reactive({}),type=ref(''),data=shallowRef(null);
  const issue=ref(''),busy=ref(false),at=computed(()=>session.value?.times[session.value.index]??current.value);
  let job;
  function clear(){job?.abort();job=null;busy.value=false;data.value=null;issue.value=''}
  async function request(params,accept){
    clear();
    const active=job=new AbortController();
    busy.value=true;
    try{
      const signal=AbortSignal.any([active.signal,AbortSignal.timeout(45000)]);
      const result=await s.adapters.trackRequest(params,signal);
      signal.throwIfAborted();
      accept(result);
    }catch{
      if(!active.signal.aborted)issue.value='无法叠加，请检查权限、时段、唯一标识、日期和数值字段';
    }finally{if(active===job)busy.value=false}
  }
  function choose(id){
    clear();type.value=id;attrs.value=[];
    for(const k of Object.keys(labels))fields[k]='';
    if(id)request({action:'describe',type:id},items=>attrs.value=items);
  }
  function load(){
    const times=session.value?.times;
    const from=times?.[0]??current.value-3600000,to=times?.at(-1)??current.value;
    request({action:'overlay',type:type.value,fields:{...fields},from,to},rows=>{
      if(rows.length)data.value={...overlaySeries(rows),from,to};
      else issue.value='该时段没有可叠加的观测';
    });
  }
  watch(()=>session.value?.groups,clear);
  onBeforeUnmount(clear);
  function render(){
    const d=data.value;
    return h('div',{class:'mx-track-line'},[
      h('button',{type:'button',onClick:()=>request({action:'catalogue'},items=>types.value=items.filter(t=>t.id!==source.type))},'读取授权目录'),
      types.value.length?select('来源',types.value,type.value,choose):null,
      ...attrs.value.length?Object.entries(labels).map(([key,label])=>select(label,attrs.value,fields[key],v=>{clear();fields[key]=v})):[],
      attrs.value.length?h('button',{type:'button',disabled:busy.value||!Object.keys(labels).every(k=>fields[k]),onClick:load},'叠加观测'):null,
      d||busy.value?h('button',{type:'button',onClick:clear},busy.value?'取消':'移除叠加'):null,
      d?h('strong',contextFrame(d.groups,at.value).length+' 个叠加点 · 蓝 → 橙 '+d.range.join(' → ')+' · 截至 '+stamp(Math.min(d.to,at.value))):null,
      h('small',session.value?'按回放时段读取，取游标前各对象末次报告':'按快照近 1 小时读取，手动更新，不计入主图统计'),
      issue.value?h('span',{role:'alert'},issue.value):null
    ]);
  }
  return {data,render};
}
