import {computed,h,onBeforeUnmount,ref,watchEffect} from 'vue';
import {beijingTime} from '../beijing-time.mjs';
import {categoryScale} from '../analysis/symbols.mjs';
import {timeline,ramp,rangeOf} from './track-analysis.mjs';
import {useWatchList,userZone} from './track-watch.mjs';
import {useOverlay} from './track-overlay.mjs';

const button=(label,onClick,disabled=false,attrs={})=>h('button',{type:'button',onClick,disabled,...attrs},label);
const line=children=>h('div',{class:'mx-track-line'},children);
const numeric=(label,value,change)=>h('label',[label,h('input',{type:'number',min:0,step:'any',value,placeholder:'未设置',
  'aria-label':label,onChange:e=>{if(e.target.value===''||Number(e.target.value)>0)change(e.target.value);
    else{e.target.value=value;e.target.setCustomValidity('请输入正数或清空');e.target.reportValidity();e.target.setCustomValidity('')}}})]);
function eventText(e){
  return [beijingTime(new Date(e.t).toISOString()),e.key,e.kind,e.detail,
    e.duration!=null?Number((e.duration/1000).toFixed(3))+' 秒':''].filter(v=>v!=null&&v!=='').join(' · ');
}
function palette(groups,field,velocity,at){
  if(!groups||!field)return {};
  const values=new Set();
  for(const list of groups.values())for(const p of list)if(p.t<=at&&p.values[field]!=null)values.add(p.values[field]);
  const range=rangeOf(values);
  if(!values.size)return {field,paint:()=>ramp(null),legend:[]};
  return field===velocity?{field,paint:v=>ramp(v,range),legend:[...new Set(range)]}:
    {field,paint:categoryScale([...values],'Safe'),legend:[...values]};
}
function selectionPanel({s,l,source,keys,w,has}){
  function locate(id){
    const row=s.views.value[l.id].rows.find(r=>r[source.key]===id);
    if(row){s.select(l,{ids:[id]});s.runtime.get(l.map)?.locate(l,[row])}
  }
  return ()=>{
    const ids=w.ids.value,add=keys.value.filter(k=>!ids.includes(k)&&w.byId.value.has(k));
    const visible=new Set(s.views.value[l.id].rows.map(r=>r[source.key]));
    return line([
      button('关注选中对象',()=>w.save({ids:ids.concat(add)}),!w.ready.value||!add.length),
      ...ids.map(k=>h('span',{class:'mx-track-key'},[
        button(w.byId.value.get(k)?.[l.nameField]||String(k),()=>locate(k),!visible.has(k),{title:String(k)}),
        button('×',()=>w.save({ids:ids.filter(x=>x!==k)}),false,{'aria-label':'取消关注 '+k})
      ])),
      has('monitor')?button(w.monitored.value?'停止监测':'开启监测',w.toggle,!ids.length||!w.ready.value||!Number.isFinite(w.current.value)):null,
      h('small','仅此浏览器和当前账号 · 灰色为当前筛选外或不可见'),
      has('monitor')?h('small','监测速度、状态和区域变化，页面内提醒，重开补查，保留本次最近 100 条'):null,
      ...w.alerts.value.length?[button('标记已读',()=>w.alerts.value=[]),
        h('div',{class:'mx-track-feed'},w.alerts.value.map(e=>h('div',eventText(e))))]:[]
    ]);
  };
}
function zonePanel({s,l,w}){
  const name=ref(''),issue=ref('');
  function add(draw){
    try{
      const zone=userZone(name.value,draw?s.filters.get(l.map+':draw')?.geometry:null,draw?null:s.bounds.get(l.map));
      if(w.zones.value.some(z=>z.name===zone.name))throw Error('区域名称已存在');
      w.save({zones:[...w.zones.value,zone]});
      issue.value='';name.value='';
    }catch(e){issue.value=e.message}
  }
  return ()=>line([
    h('input',{value:name.value,placeholder:'区域名称','aria-label':'区域名称',onInput:e=>name.value=e.target.value}),
    button('保存当前视野',()=>add(false),!w.ready.value||!s.bounds.has(l.map)),
    button('保存圈选区域',()=>add(true),!w.ready.value||!s.filters.get(l.map+':draw')?.geometry),
    ...w.zones.value.map(z=>button(z.name+' ×',()=>w.save({zones:w.zones.value.filter(x=>x!==z)}),false,{title:'删除区域'})),
    h('small','以相邻报告内外变化识别，边界计入，未观测的穿越未知'),
    issue.value?h('span',{role:'alert'},issue.value):null
  ]);
}
function analysisPanel({s,l,w,session,has,source,jump,overlay}){
  const field=ref(''),radius=ref(''),minimum=ref(''),kind=ref(''),limit=ref(30);
  const at=computed(()=>session.value?.times[session.value.index]);
  const paint=computed(()=>palette(session.value?.groups,field.value,l.velocity,at.value));
  const events=computed(()=>{
    if(!session.value)return [];
    const visible=new Set(s.views.value[l.id].rows.map(r=>r[source.key]));
    const groups=new Map([...session.value.groups].filter(([key])=>visible.has(key)));
    return timeline(groups,l,{events:has('events'),zones:w.zones.value,gap:w.gap.value,
      stays:has('stays'),minimum:Number(minimum.value)*60000,radius:radius.value?Number(radius.value):null},at.value);
  });
  watchEffect(()=>{
    const stops=events.value.filter(e=>e.kind==='停留');
    s.insights.set(l.id,{...paint.value,gap:w.gap.value,zones:w.zones.value,stops,overlay:overlay?.data.value?.groups,
      alert:w.alerts.value.length?eventText(w.alerts.value[0]):'',count:w.alerts.value.length});
  });
  onBeforeUnmount(()=>s.insights.delete(l.id));
  function settings(){
    const choices=[l.velocity,l.stateField].filter(Boolean);
    return line([
      has('segments')?numeric('断档超过（分）',w.prefs.value.gap,gap=>w.save({gap})):null,
      has('segments')&&choices.length?h('label',['分段着色',h('select',{'aria-label':'分段着色',value:field.value,onChange:e=>field.value=e.target.value},
        [h('option',{value:''},'按对象'),...choices.map(k=>h('option',{value:k},source.display.labels[k]||k))])]):null,
      ...paint.value.legend?.map(v=>h('span',[h('i',{class:'mx-moving-color',style:{backgroundColor:paint.value.paint(v)}}),String(v)]))??[],
      has('segments')?h('small',[(w.gap.value?'超出间隔断线':'未设间隔不判断档'),field.value?' · 按段末报告着色，缺测灰色':'']):null,
      ...has('stays')?[numeric('停留半径（米）',radius.value,v=>radius.value=v),numeric('至少停留（分）',minimum.value,v=>minimum.value=v),
        h('small','紫圈 · '+(radius.value?'以首点为中心，范围内移动也计入':l.velocity?'仅连续零速报告':'需指定半径')+'，时长按首末观测差')]:[]
    ]);
  }
  function render(){
    const list=events.value.filter(e=>!kind.value||kind.value===e.kind);
    return [settings(),session.value?line([
      h('strong',list.length+' 条事件'),
      h('select',{'aria-label':'事件类型',value:kind.value,onChange:e=>{kind.value=e.target.value;limit.value=30}},
        [h('option',{value:''},'全部类型'),...[...new Set(events.value.map(e=>e.kind).concat(kind.value).filter(Boolean))].map(k=>h('option',{value:k},k))]),
      h('small','截至游标 · 点击跳转，拖到末端恢复完整记录'),
      h('div',{class:'mx-track-feed'},[...list.slice(0,limit.value).map(e=>button(eventText(e),()=>jump(e))),
        list.length>limit.value?button('查看更多',()=>limit.value+=30):null])
    ]):h('small','先加载轨迹，再查看时间轴')];
  }
  return render;
}
export function motionTools(context){
  const {s,source,l,cfg,session}=context,has=k=>cfg.tools.includes(k),tab=ref('');
  const w=useWatchList(s,source,l,cfg),overlay=has('overlay')?useOverlay(s,source,session,w.current):null;
  const args={...context,w,has,overlay},sections=[];
  if(has('favorites')||has('monitor'))sections.push([has('monitor')?'关注与提醒':'关注清单',selectionPanel(args)]);
  if(has('regions'))sections.push(['区域',zonePanel(args)]);
  const analysis=analysisPanel(args);
  if(['segments','regions','stays','events'].some(has))sections.push(['轨迹与事件',analysis]);
  if(overlay)sections.push(['时空叠加',overlay.render]);
  return ()=>h('div',{class:'mx-track-tools'},[
    line([...sections.map(([label])=>button(label,()=>tab.value=tab.value===label?'':label,false,{'aria-expanded':tab.value===label})),
      w.monitored.value?h('strong','监测中 · '+w.alerts.value.length+' 条未读'):null,
      w.warning.value?h('span',{role:'alert'},w.warning.value):null]),
    ...sections.filter(([label])=>label===tab.value).map(([,render])=>h('div',{class:'mx-track-detail'},render()))
  ]);
}
