import {computed,defineComponent,h,ref,watch} from 'vue';
import {compareReach,coverageInput} from './reach.mjs';
import {ReachMap} from './reach-map.mjs';

const css=`
.rx-modebar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;flex-wrap:wrap}
.rx-modebar .rx-hint{color:var(--mute,#6b7280);font-size:12px}
.rx-seg{display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:6px;background:var(--wash,#f2f4f7);border:1px solid var(--line,#e5e7eb)}
.rx-seg button{height:26px;min-height:26px;padding:0 10px;border:0;border-radius:4px;background:transparent;color:var(--regular,#4b5563);font-size:12px;font-weight:500;cursor:pointer;line-height:26px;white-space:nowrap}
.rx-seg button:hover{color:var(--ink,#111827)}
.rx-seg button[aria-pressed=true]{background:var(--paper,#fff);color:var(--action,#1677ff);font-weight:600;box-shadow:0 1px 2px rgba(16,24,40,.08)}
.rx{font:13px/1.5 system-ui,sans-serif;color:var(--ink,#1f2937);width:100%;min-width:0;background:var(--paper,#fff);flex:none;display:grid;gap:8px;container-type:inline-size}
.rx .rx-filters{display:grid;gap:6px;padding:8px 10px;border-radius:8px;background:var(--wash,#f7f8fa);border:1px solid var(--line,#e8ecf1)}
.rx .rx-row{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.rx .rx-label{font-size:12px;font-weight:500;color:var(--mute,#6b7280);margin-right:2px;white-space:nowrap}
.rx .rx-sep{width:1px;height:16px;background:var(--rule,#dce1e8);margin:0 4px;flex:none}
.rx .rx-grid{display:grid;grid-template-columns:minmax(0,1fr) 292px;gap:12px}
.rx .rx-map{min-height:420px;border-radius:8px;overflow:hidden;position:relative;height:100%;background:#edf3f6;border:1px solid var(--line,#e8ecf1)}
.rx .rx-map>[role=alert]{position:absolute;top:30px;left:10px;background:white;color:#9a3e17}
.rx button.rx-btn{height:28px;min-height:28px;white-space:nowrap;border-radius:6px;border:1px solid transparent;padding:0 10px;background:transparent;color:var(--regular,#374151);cursor:pointer;font:inherit;font-size:12px;display:inline-flex;align-items:center;gap:5px;transition:background .12s,border-color .12s,color .12s}
.rx button.rx-btn:hover,.rx button.rx-btn:focus-visible{background:rgba(16,24,40,.05);color:var(--ink,#111827)}
.rx button.rx-btn.rx-site{border-color:var(--rule,#dcdfe6);background:var(--paper,#fff)}
.rx button.rx-btn.rx-site[aria-pressed=true]{color:#0d7c73;background:#ecfdf9;border-color:#0d9488;font-weight:600}
.rx button.rx-btn.rx-site.rx-purple[aria-pressed=true]{color:#5b46b5;background:#f5f3ff;border-color:#7c5dfa;font-weight:600}
.rx .rx-dot{width:7px;height:7px;border-radius:50%;flex:none;background:currentColor}
.rx button.rx-btn.rx-pill{height:24px;min-height:24px;border-radius:999px;padding:0 10px;color:var(--regular,#4b5563)}
.rx button.rx-btn.rx-pill:hover{background:rgba(16,24,40,.06)}
.rx button.rx-btn.rx-pill[aria-pressed=true]{background:var(--accent-wash,#e6f4ff);color:var(--action,#1677ff);border-color:transparent;font-weight:600}
.rx button.rx-btn.rx-reset{margin-left:auto;color:var(--mute,#6b7280);padding:0 6px}
.rx button.rx-btn.rx-reset:hover{color:var(--ink,#111827);background:transparent}
.rx .rx-numbers{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.rx .rx-numbers button.rx-kpi{height:auto;min-height:42px;padding:7px 12px;border-radius:8px;border:1px solid var(--line,#e5e7eb);background:var(--paper,#fff);display:flex;align-items:baseline;justify-content:space-between;gap:8px;position:relative;overflow:hidden}
.rx .rx-numbers button.rx-kpi:hover{border-color:var(--edge,#cbd5e1);background:var(--wash,#f8fafc)}
.rx .rx-numbers button.rx-kpi[aria-pressed=true]{border-color:var(--action,#1677ff);background:var(--accent-wash,#f0f7ff);box-shadow:inset 0 -2px 0 var(--action,#1677ff)}
.rx .rx-numbers button.rx-kpi span{font-size:12px;color:var(--mute,#6b7280);font-weight:500}
.rx .rx-numbers button.rx-kpi[aria-pressed=true] span{color:var(--action,#1677ff)}
.rx .rx-numbers button.rx-kpi strong{font-size:20px;line-height:1.1;font-weight:600;color:var(--ink,#111827);font-variant-numeric:tabular-nums}
.rx .rx-numbers button.rx-kpi[aria-pressed=true] strong{color:var(--action,#1677ff)}
.rx .rx-side{display:flex;flex-direction:column;gap:8px;min-width:0}
.rx .rx-side h4{margin:0;font-size:12px;font-weight:600;color:var(--regular,#374151)}
.rx .rx-bars{display:grid;gap:4px;margin-bottom:4px}
.rx .rx-bars .rx-btn{height:auto;min-height:24px;display:grid;grid-template-columns:68px auto 30px;align-items:center;text-align:left;border:0;font-size:12px;padding:2px 4px;border-radius:4px}
.rx .rx-bars i{background:var(--wash,#eef2f6);height:8px;border-radius:4px;overflow:hidden}
.rx .rx-bars em{display:block;height:100%;border-radius:4px;background:var(--action,#1677ff)}
.rx .rx-bars.rx-bars-site em{background:#0d9488}
.rx .rx-bars b{text-align:right;font-variant-numeric:tabular-nums;color:var(--ink,#1f2937)}
.rx .rx-legend{display:flex;align-items:center;flex-wrap:wrap;gap:10px;font-size:12px;padding-top:4px;border-top:1px solid var(--line,#e8ecf1)}
.rx small{color:var(--mute,#6b7280);font-size:12px;line-height:1.45}
.rx .rx-table-wrap{border:1px solid var(--line,#e5e7eb);border-radius:8px;overflow:hidden;background:var(--paper,#fff)}
.rx .rx-table-head{padding:7px 12px;background:var(--wash,#f8fafc);border-bottom:1px solid var(--line,#e5e7eb);font-size:12px;color:var(--regular,#4b5563);display:flex;flex-wrap:wrap;gap:4px 12px;align-items:center}
.rx .rx-table-head strong{color:var(--ink,#111827);font-weight:600}
.rx .rx-table{max-height:240px;overflow:auto}
.rx table{width:100%;border-collapse:collapse;font:inherit;font-size:12px}
.rx td,.rx th{border-bottom:1px solid var(--line,#edf0f5);text-align:left;padding:6px 12px}
.rx th{position:sticky;top:0;background:var(--paper,#fff);color:var(--mute,#6b7280);font-weight:500;z-index:1;box-shadow:inset 0 -1px 0 var(--line,#e5e7eb)}
.rx .rx-table button{height:auto;border:0;color:var(--action,#1677ff);background:none;text-align:left;cursor:pointer;white-space:normal;padding:0;font:inherit;font-weight:500}
.rx .rx-table button:hover{text-decoration:underline}
.rx tr.rx-picked{background:var(--accent-wash,#f0f7ff)}
@container(max-width:800px){.rx .rx-grid{grid-template-columns:1fr}.rx .rx-map{height:355px;min-height:300px}.rx .rx-bars{grid-template-columns:repeat(2,1fr)}}
`;
const btn=(label,click,on,extra='')=>h('button',{class:'rx-btn '+extra,type:'button',onClick:click,'aria-pressed':on},label);
const names={all:'去重覆盖',shared:'共同覆盖',added:'第二站新增',outside:'范围外'};
const unit=d=>d.unit==='m'?'米':'分钟';
function summary(view,data){
 const {q,groups}=view;
 const label=q.origins.join('、')+' · '+q.limit+unit(data)+' · '+(q.category||'全部类别');
 return [
   h('strong',names[q.part]+' '+view.shown.length+' 处'),
   h('span',label),
   groups.unknown.length?h('small','另有 '+groups.unknown.length+' 处未连通，不计入范围外'):null
 ];
}
function bars(values,click,extra=''){
 const max=Math.max(1,...values.map(a=>a[1]));
 return h('div',{class:'rx-bars '+extra},values.map(([label,count])=>btn([h('span',label),h('i',h('em',{style:{width:100*count/max+'%'}})),h('b',count)],()=>click(label))));
}
function details(data,view,focus,choose,selected){
 const {q,ids,shown}=view;
 const headings=['名称','类别',...q.origins.map(n=>n+' · '+unit(data)),'归属'];
 const format=a=>a.cost===null?'未连通':a.cost.toFixed(1);
 const walking=data.unit==='min';
 return h('div',{class:'rx-table-wrap'},[
   h('div',{class:'rx-table-head'},[
     ...summary(view,data),
     selected?h('small',{style:'margin-left:auto'},selected.name+'：'+ids.map(i=>{
       const a=selected.options[i];return a.name+' '+(a.cost===null?'未连通':a.cost.toFixed(1)+unit(data)+(walking?'（接入 '+a.access+' 米）':''));
     }).join(' / ')):null
   ]),
   shown.length?h('div',{class:'rx-table'},h('table',[
     h('thead',h('tr',headings.map(k=>h('th',k)))),
     h('tbody',shown.map(r=>h('tr',{key:r.id,class:{'rx-picked':focus===r.id}},[
       h('td',h('button',{type:'button',onClick:()=>choose(r.id)},r.name.startsWith('未标名')?r.name+' · '+r.id:r.name)),
       h('td',r.category),...ids.map(i=>h('td',format(r.options[i]))),
       h('td',r.hits.map(i=>data.names[i]).join(' / ')||'范围外')
     ])))
   ])):h('p',{style:'padding:12px;margin:0;color:var(--mute,#6b7280)'},'当前条件没有结果，可更换起点、扩大范围或重置。')
 ]);
}
function content(state,data,view,change,focus,choose){
 const {groups,shown,ids,q}=view,walking=data.unit==='min';
 const limits=walking?[10,15,20]:[500,800,1000];
 const selected=shown.find(r=>r.id===focus);
 const site=name=>{
   const origins=q.origins.includes(name)?q.origins.filter(a=>a!==name):[q.origins[0],name];
   if(origins.length)change({origins,part:'all'});
 };
 const category=name=>change({category:name===q.category?'':name});
 const breakdown=data.categories.map(name=>[name,shown.filter(r=>r.category===name).length]);
 const legendItem=(name,color)=>h('span',{style:{fontWeight:600}},[
   h('i',{'aria-hidden':'true',style:{display:'inline-block',width:'8px',height:'8px',borderRadius:'50%',background:color}}),' '+name]);
 const legend=q.origins.map((n,i)=>legendItem(n,i?'#6d4aff':'#0d9488'));
 return [
   h('div',{class:'rx-filters'},[
     h('div',{class:'rx-row'},[
       h('span',{class:'rx-label'},walking?'步行估时':'直线半径'),
       h('div',{class:'rx-seg',role:'group'},limits.map(x=>h('button',{type:'button',onClick:()=>change({limit:x}),'aria-pressed':x===q.limit},x+unit(data)))),
       h('span',{class:'rx-sep','aria-hidden':'true'}),
       h('span',{class:'rx-label'},'起点'),
       ...data.names.map(name=>{
         const on=q.origins.includes(name),second=name===q.origins[1];
         return btn([on?h('i',{class:'rx-dot'}):null,name],()=>site(name),on,'rx-site'+(second?' rx-purple':''));
       }),
       btn('重置',()=>change(data.initial),false,'rx-reset')
     ]),
     h('div',{class:'rx-row'},[
       h('span',{class:'rx-label'},'类别'),
       btn('全部',()=>category(''),!q.category,'rx-pill'),
       ...data.categories.map(c=>btn(c,()=>category(c),q.category===c,'rx-pill'))
     ])
   ]),
   h('div',{class:'rx-numbers'},Object.keys(names).filter(k=>ids.length===2||['all','outside'].includes(k)).map(k=>btn([h('span',names[k]),h('strong',groups[k].length)],()=>change({part:k}),q.part===k,'rx-kpi'))),
   h('div',{class:'rx-grid'},[
     h(ReachMap,{data,view,focus,choose,state,registry:state.adapters.baseRegistry}),
     h('div',{class:'rx-side'},[
       h('h4','各起点覆盖 · '+(q.category||'全部类别')),bars(data.names.map((v,i)=>[v,view.stats[i]]),site,'rx-bars-site'),
       h('h4',names[q.part]+' · 类别分布'),bars(breakdown,category),
       h('div',{class:'rx-legend'},[...legend,ids.length===2?legendItem('重叠','#d97706'):null]),
       h('small',walking?'彩线为可步行路段，灰线为两端接入，点明细高亮路径。':'点地块或明细查看到起点的直线，点击站名切换起点。')])
   ]),
   details(data,view,focus,choose,selected),
   h('small',walking?'估算采用路网最短步行距离和两端直线接入（80 米/分），未校验门禁与过街等待，不用于导航。':'按代表点和直线距离统计不同要素，办公楼与住宅用地分别计数，不能推断客流、住户数或营业收入。')
 ];
}
export const ReachAnalysis=defineComponent({name:'ChoraReachAnalysis',props:['state'],setup(props){
 const s=props.state,focus=ref(null),local=ref(null);
 const model=computed(()=>{
   try{
     const data=coverageInput(s);
     if(!data)return {};
     return {data,view:compareReach(data,local.value??s.p.reach??data.initial)};
   }catch(e){return {error:e.message}}
 });
 watch(()=>s.p.reach,()=>{focus.value=null;local.value=null});
 function change(patch){
   const q={...model.value.view.q,...patch};
   compareReach(model.value.data,q);
   local.value=q;focus.value=null;
 }
 return ()=>{
   const {data,view,error}=model.value;
   if(error)return h('div',{role:'alert'},error);
   if(!view)return h('div',{role:'status'},'暂无可用的覆盖数据，请核对读取状态或清空基础地图筛选。');
   return h('section',{class:'rx','aria-label':'覆盖分析'},[h('style',css),...content(s,data,view,change,focus.value,k=>{focus.value=k})]);
 };
}});
