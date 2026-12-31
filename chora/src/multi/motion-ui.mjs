import {motionTools} from './motion-tools.mjs';
import {h,ref,computed,watch,onBeforeUnmount,defineComponent} from 'vue';
import {ageText,age,withinView,groupSeries} from './motion.mjs';
import {categoryScale} from '../analysis/symbols.mjs';
import {beijingTime} from '../beijing-time.mjs';

const button=(title,click,attrs={})=>h('button',{type:'button',onClick:click,...attrs},title);
const option=(value,label)=>h('option',{value},label);
const stamp=t=>beijingTime(new Date(t).toISOString());
const moment=t=>stamp(t)+'.'+String(t%1000).padStart(3,'0');
const cursorKeys=(state,l,s)=>{
  const pick=state.pickFor(l.map);
  if(pick?.source===s.id&&pick.field===s.key)return pick.values;
  const rows=state.views.value[l.id].rows;
  return rows.length===1?[rows[0][s.key]]:[];
};
function picked(state,l,s){
  const keys=cursorKeys(state,l,s);
  return keys.length===1?state.views.value[l.id].rows.find(x=>x[s.key]===keys[0]):null;
}
export const MotionBar=defineComponent({props:['state','layer'],setup(props){
  const {state:s,layer:l}=props,source=s.p.sources.find(x=>x.id===l.source);
  const active=computed(()=>picked(s,l,source));
  const updating=()=>{s.now.value=Date.now()};
  updating();
  const timer=setInterval(updating,15000);
  onBeforeUnmount(()=>{clearInterval(timer);s.follow.value=null});
  function center(zoom=false){
    const row=active.value;
    if(!row||s.follow.value?.key!==row[source.key]){s.follow.value=null;return}
    s.runtime.get(l.map)?.centerOn([row[source.x],row[source.y]],zoom);
  }
  watch(active,()=>{if(s.follow.value?.layer===l.id)center()},{flush:'post'});
  function toggle(){
    if(s.follow.value){s.follow.value=null;return}
    s.follow.value={layer:l.id,map:l.map,key:active.value[source.key]};
    center(true);
  }
  return ()=>{
    const past=s.sessions.get(l.source);
    const rows=s.data.value[l.source]??[];
    if(!rows.length)return null;
    const notice=s.insights.get(l.id);
    const now=past?past.times[past.index]:s.now.value;
    const lag=now-Date.parse(rows[0][l.live]);
    const label=past?'历史 · '+stamp(now):l.live?'快照 · '+ageText(lag):'观测时效';
    const target=active.value,following=s.follow.value?.layer===l.id;
    const minutes=s.ages.get(l.source)/60000||0;
    return h('div',{class:'mx-motion-bar'},[
      h('strong',{role:'status',class:{'mx-past':!!past}},label),
      notice?.alert?h('strong',{role:'alert'},'提醒 '+notice.count+' · '+notice.alert):null,
      l.velocity?h('span','➤ 有方向　◉ 零速　◇ 方向未知'):null,
      l.fadeMinutes?h('span','灰色表示超过 '+l.fadeMinutes+' 分钟或时差未知'):null,
      past?h('span','截至游标的最近报告 · 名称和分类沿用当前资料'):h('label',['报告时效 ',h('select',{
        'aria-label':'报告时效',value:minutes,onChange:e=>s.ages.set(l.source,Number(e.target.value)*60000)
      },[option(0,'全部'),...[1,5,15,30,60].map(n=>option(n,'近 '+n+' 分钟'))])]),
      h('b',s.views.value[l.id].rows.length+' 个对象'),
      target?h('span',{class:'mx-moving-target'},[target[l.nameField]||target[source.key],' · ',ageText(age(target,l,now))]):null,
      button(following?'停止跟随':'跟随对象',toggle,{'aria-pressed':following,disabled:!target&&!following,title:'先选中一个对象。手动移动地图停止跟随。'})
    ]);
  };
}});
export const ViewportTable=defineComponent({props:['state','node'],setup(props){
  const {state:s,node:n}=props;
  const layer=s.p.layers.find(x=>x.id===n.config.targetLayer),src=s.p.sources.find(x=>x.id===n.source);
  const page=ref(0),size=16;
  const rows=computed(()=>s.views.value[layer.id].rows.filter(row=>withinView([row[src.x],row[src.y]],s.bounds.get(layer.map))));
  watch(()=>s.bounds.get(layer.map),()=>{page.value=0});
  const label=src.display.labels;
  function choose(row,multiple){
    if(multiple)s.select(layer,{ids:[row[src.key]]},true);
    else{
      s.select(layer,{ids:[row[src.key]]});
      s.runtime.get(layer.map)?.locate(layer,[row]);
    }
  }
  return ()=>{
    const total=rows.value.length,end=Math.max(0,Math.ceil(total/size)-1),i=Math.min(end,page.value);
    const chosen=new Set(s.pickFor(layer.map)?.values);
    const past=s.sessions.get(src.id),at=past?past.times[past.index]:s.now.value;
    return h('div',{class:'mx-follow-list'},[
      h('div',{class:'mx-motion-pager'},[h('strong',total+' 个可见'),button('上一页',()=>page.value=i-1,{disabled:i===0}),
        h('span',(i+1)+' / '+(end+1)),button('下一页',()=>page.value=i+1,{disabled:i===end})]),
      !total?h('p',{role:'status'},'视野内无对象，试试缩小地图'):null,
      past?.colors&&!s.insights.get(layer.id)?.field?h('small',{class:'mx-path-note'},'线色对应下方对象 · 同色请看名称'):null,
      h('div',{class:'mx-moving-rows'},rows.value.slice(i*size,i*size+size).map(r=>{
        const id=r[src.key],name=r[layer.nameField]||String(id);
        const swatch=past?.colors?.(id)??s.rendered.value[layer.id]?.categoryColor?.(r[layer.category]);
        const metrics=[r[layer.stateField],layer.velocity&&r[layer.velocity]!=null?r[layer.velocity]+' '+label[layer.velocity]:null].filter(Boolean);
        return h('div',{key:id,class:['mx-moving-row',{selected:chosen.has(id)}]},[
          h('input',{type:'checkbox',checked:chosen.has(id),'aria-label':'对比 '+name,onChange:()=>choose(r,true)}),
          button([h('strong',[swatch?h('i',{class:['mx-moving-color',{'mx-moving-path':!!past?.colors}],style:{backgroundColor:swatch}}):null,name]),h('small',[name!==String(id)?id:null,layer.observed?ageText(age(r,layer,at)):null].filter(Boolean).join(' · ')),
            metrics.length?h('small',{title:metrics.join(' · ')},metrics.join(' · ')):null],()=>choose(r,false),{title:'定位 '+name})]);
      }))
    ]);
  };
}});

const localDate=t=>new Date(t+8*3600000).toISOString().slice(0,19);
const parse=value=>Date.parse(value+'+08:00');
const rateOptions=[0.5,1,2,4,8];
const duration=800;
export const ObservationPlayback=defineComponent({props:['state','node'],setup(props){
  const {state:s,node:n}=props,cfg=n.config;
  const source=s.p.sources.find(x=>x.id===n.source),l=s.p.layers.find(x=>x.id===cfg.targetLayer);
  const session=computed(()=>s.sessions.get(n.source));
  const keys=computed(()=>cursorKeys(s,l,source)),rate=ref(1);
  const range=ref('full'),from=ref(''),to=ref(''),area=ref('selection');
  const running=ref(false),loading=ref(false),issue=ref(''),progress=ref('');
  let controller,timer;
  function pause(){clearTimeout(timer);running.value=false}
  function reset(){
    pause();controller?.abort();controller=null;loading.value=false;issue.value='';
    s.sessions.delete(n.source);s.cursors.delete(n.id);
  }
  function seek(index){
    const v=session.value;
    if(!v)return;
    const i=Math.min(v.times.length-1,Math.max(0,index));
    s.sessions.set(n.source,{...v,index:i});
    s.cursors.set(n.id,{time:v.times[i]});
  }
  function tick(){
    const v=session.value;
    if(!v||v.index>=v.times.length-1){pause();return}
    // The cursor uses original timestamps. Shorten only the delay between steps.
    const step=Math.max(1,Math.ceil(v.times.length/150));
    timer=setTimeout(()=>{seek(v.index+step);tick()},duration/rate.value);
  }
  function play(){
    if(running.value){pause();return}
    if(session.value.index===session.value.times.length-1)seek(0);
    running.value=true;tick();
  }
  function fit(){
    const points=[];
    for(const list of session.value.groups.values())for(const p of list)points.push([p.t,p.x,p.y]);
    s.runtime.get(l.map)?.fitTrack(points);
  }
  function request(){
    const stamp=Date.parse(s.data.value[n.source][0][l.live]);
    const upper=range.value==='custom'?parse(to.value):stamp;
    const lower=range.value==='custom'?parse(from.value):range.value==='full'?null:upper-Number(range.value)*60000;
    if(!Number.isFinite(upper)||upper>stamp||lower!==null&&(!Number.isFinite(lower)||lower>upper))
      throw Error('请检查起止时间，结束时间不能晚于当前快照');
    const ids=area.value==='selection'?keys.value.slice():[];
    if(area.value==='selection'&&!ids.length)throw Error('请先点选对象，或勾选视野清单中的多行');
    if(area.value==='viewport'&&!s.bounds.has(l.map))throw Error('请等待地图就绪');
    return {source,layer:l,cfg,keys:ids,from:lower,to:upper};
  }
  async function load(){
    reset();
    const job=controller=new AbortController();
    const signal=AbortSignal.any([job.signal,AbortSignal.timeout(60000)]);
    try{
      const options=request(),box=area.value==='viewport'?s.bounds.get(l.map):null;
      loading.value=true;progress.value='正在核对权限和观测范围';
      const reports=await s.adapters.loadHistory(options,signal,(read,total)=>{progress.value='已读 '+read+' / '+total});
      signal.throwIfAborted();
      const rows=box?reports.filter(r=>withinView([r[source.x],r[source.y]],box)):reports;
      if(!rows.length)throw Error('所选范围没有观测，请调整范围或时段');
      const series=groupSeries(rows,cfg.archive,source,l,cfg.period);
      const colors=series.groups.size>1?categoryScale([...series.groups.keys()],'Safe'):null;
      s.sessions.set(n.source,{...series,colors,index:series.times.length-1});
      seek(series.times.length-1);
      if(box)s.runtime.get(l.map)?.close();else fit();
    }catch(e){
      if(!job.signal.aborted)issue.value=signal.aborted?'读取超时，请缩短时段重试':/^[\u4e00-\u9fa5，、和。]+$/.test(e.message)?e.message:'未能核对历史来源或权限，请检查连接后重试';
    }finally{if(controller===job){controller=null;loading.value=false}}
  }
  const hide=()=>{if(document.hidden)reset()};
  document.addEventListener('visibilitychange',hide);
  watch(()=>s.edit.value,reset);
  onBeforeUnmount(()=>{document.removeEventListener('visibilitychange',hide);reset()});
  function controls(v){
    return h('div',{class:'mx-history-bar'},[
      h('strong',v.groups.size+' 个对象 · '+v.total+' 个观测点'),
      button('定位轨迹',fit),
      button(running.value?'暂停回放':'播放历史',play,{disabled:v.times.length<2}),
      h('input',{type:'range',min:0,max:v.times.length-1,step:1,value:v.index,'aria-label':'历史时刻',
        onInput:e=>{pause();seek(Number(e.target.value))}}),
      h('time',moment(v.times[v.index])),
      h('select',{'aria-label':'回放速度',value:rate.value,onChange:e=>rate.value=Number(e.target.value)},rateOptions.map(r=>option(r,r+' 倍'))),
      button('返回实时',reset)
    ]);
  }
  const tools=cfg.tools?motionTools({s,source,l,cfg,keys,session,jump:e=>{
    pause();seek(session.value.times.indexOf(e.t));
    s.runtime.get(l.map)?.centerOn(e.point,false);
  }}):null;
  function body(){
    if(session.value)return controls(session.value);
    const sample=keys.value.length===1?keys.value[0]:null;
    return h('div',{class:'mx-history-bar'},[
      h('select',{'aria-label':'回放范围',value:area.value,disabled:loading.value,onChange:e=>{area.value=e.target.value;if(area.value==='viewport'&&range.value==='full')range.value='60'}},
        [option('selection',sample?'选中 '+sample:'已选 '+keys.value.length+' 个对象'),option('viewport','当前视野内观测')]),
      h('select',{'aria-label':'历史时段',value:range.value,disabled:loading.value,onChange:e=>{
        range.value=e.target.value;
        if(range.value==='custom'){
          const t=Date.parse(s.data.value[n.source][0][l.live]);
          from.value=localDate(t-3600000);to.value=localDate(t);
        }
      }},[option('full','全部已采集历史'),option('15','最近 15 分钟'),option('60','最近 1 小时'),option('custom','自选时段')]),
      ...range.value==='custom'?[from,to].map((v,i)=>h('input',{type:'datetime-local',step:1,value:v.value,'aria-label':i?'结束时间':'开始时间',onChange:e=>v.value=e.target.value})):[],
      loading.value?button('取消读取',reset):button('加载轨迹',load),
      loading.value?h('span',{role:'status'},progress.value):null,
      !loading.value&&!issue.value?h('small','点选或勾选多行 · 按观测回放，不插值'):null,
      issue.value?h('span',{role:'alert'},issue.value):null
    ]);
  }
  return ()=>tools?h('div',{class:'mx-track-workspace'},[body(),tools()]):body();
}});
