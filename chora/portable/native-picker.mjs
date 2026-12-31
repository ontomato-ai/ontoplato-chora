import {PublishProgress} from './publish-progress.mjs';
import {prepareDashboard} from './auto-dashboard.mjs';
import {formatCardNumber} from '../src/widget-values.mjs';
import {defineComponent,h,shallowRef,ref,onMounted,onBeforeUnmount} from 'vue';
import {analysisSessions,nativeSource} from './native-dashboard.mjs';

const ManualPicker=defineComponent({props:['session','busy','dataPicker'],emits:['select'],setup(props,{emit}){
 const agents=ref([]),sessions=ref([]),agent=ref(''),selected=ref(''),cursor=ref(null);
 const pending=ref(false),error=ref(''),source=shallowRef(null);
 let active=true;
 onBeforeUnmount(()=>{active=false});
 async function load(fn){
   pending.value=true;error.value='';source.value=null;emit('select',null);
   try{await fn();if(active)emit('select',source.value)}
   catch(e){error.value=e.status?'无法读取正式取数来源（HTTP '+e.status+'），请核对会话与权限。':e.message}
   finally{pending.value=false}
 }
 const api=props.session.api;
 onMounted(()=>load(async()=>{
   agents.value=(await api('/api/assistant/agents')).agents.filter(a=>a.enabled);
 }));
 function list(more){
   selected.value='';
   if(!more){sessions.value=[];cursor.value=null}
   if(!agent.value)return;
   return load(async()=>{
     const page=await analysisSessions(api,agent.value,cursor.value);
     sessions.value.push(...page.items);cursor.value=page.next;
     if(!sessions.value.length)error.value='暂无已结束的取数会话。';
   });
 }
 function choose(){
   const row=sessions.value.find(s=>s.id===selected.value);
   return load(async()=>{
     if(row)source.value=await nativeSource(api,{session:row.id,run:row.latestRun.id},props.session.original);
   });
 }
 const field=(label,value,rows,change)=>h('label',[label,props.dataPicker?props.dataPicker({
   name:label,value:value.value,disabled:pending.value||props.busy,label:rows.find(r=>r.id===value.value)?.name||rows.find(r=>r.id===value.value)?.title,
   headers:[label,'类别'],list:()=>rows.map(r=>({id:r.id,cells:[r.name||r.title||r.id,r.latestRun?'取数会话':'智能体']})),
   change:v=>{value.value=v;change()}
 }):h('select',{'aria-label':label,disabled:pending.value||props.busy,value:value.value,
   onChange:e=>{value.value=e.target.value;change()}},[h('option',{value:''},'请选择'),...rows.map(r=>
     h('option',{value:r.id},r.name||r.title||r.id))])]);
 return ()=>h('section',{class:'ce-native'},[
   h('p','手动指定已核实的统计来源，将使用所选会话最后一轮的正式图表。'),
   field('取数智能体',agent,agents.value,()=>list(false)),
   agent.value?field('取数会话',selected,sessions.value,choose):null,
   cursor.value?h('button',{disabled:pending.value||props.busy,onClick:()=>list(true)},'更多会话'):null,
   pending.value?h('p',{role:'status'},'正在核对统计来源…'):null,
   error.value?h('p',{role:'alert'},error.value):null,
   source.value?h('div',[h('strong',source.value.title+' · '+source.value.rows+' 行'),
     h('ul',source.value.charts.map(c=>h('li',c.title))),
     h('p','请核对统计范围。确认后创建个人仪表盘及关联指标，同名同来源只补缺失图表。')]):null
 ]);
}});

function summary(stats){
 const rows=stats.rows;
 if(stats.kind==='coverage')return [
   h('strong',stats.profile.meters+' 米范围 · 需求覆盖率 '+formatCardNumber(stats.expected.percent)+'%'),
   h('p','按已覆盖和服务盲区统计网格数和日需求量。')
 ];
 if(stats.kind==='groups')return [
   h('strong',stats.dimension+' · '+rows.length+' 组'+(stats.stepSize?' · 北京时间':'')),
   h('p',stats.metrics.map(m=>m.title).join('、')),
   stats.excluded?.length?h('p','未纳入分组的独立指标 · '+stats.excluded.join('、')):null
 ];
 return [h('table',{'aria-label':'本次发布的指标'},[
   h('thead',h('tr',[h('th',{scope:'col'},'指标'),...rows.map(r=>h('th',{scope:'col'},r.label))])),
   h('tbody',stats.metrics.map(m=>h('tr',[h('th',{scope:'row'},m.title),...rows.map(r=>h('td',formatCardNumber(r[m.id])))])))
 ])];
}

export const NativePicker=defineComponent({
 props:['session','state','busy','progress'],emits:['select'],setup(props,{emit}){
   const manual=ref(false),result=shallowRef(null),error=ref('');
   let generation=0;
   async function load(){
     const turn=++generation;
     error.value='';result.value=null;emit('select',null);
     try{
       const scope=await prepareDashboard(props.session,props.state.data.value,props.state.filters);
       if(turn!==generation)return;
       result.value=scope;emit('select',scope);
     }catch(e){
       if(turn===generation)error.value=e.status?'暂时无法核对仪表盘或权限（HTTP '+e.status+'）。':e.message;
     }
   }
   onMounted(load);
   onBeforeUnmount(()=>{generation++});
   function toggle(){
     manual.value=!manual.value;
     generation++;emit('select',null);
     if(!manual.value)void load();
   }
   return ()=>{
     const scope=result.value;
     if(props.busy)return h('section',{class:'ce-native'},[
       h(PublishProgress,{label:props.progress||'正在核对版本与权限…'}),h('small','请保持页面打开，完成后可直接打开仪表盘。')
     ]);
     const intro=scope?.mode==='verify'?'已关联当前统计，直接核对已发布卡片。':
       scope?.mode==='complete'?'上次发布未完成，只补齐缺少的图表。':
       scope?.mode==='update'?'按当前选择更新原仪表盘，访问地址不变。':
       '将创建个人仪表盘，可在平台左侧「仪表盘」查看。';
     return h('section',{class:'ce-native'},[
       manual.value?h(ManualPicker,{dataPicker:props.state.adapters.studio?.dataPicker,session:props.session,busy:props.busy,onSelect:v=>emit('select',v)}):
       error.value?h('div',[h('p',{role:'alert'},error.value),h('button',{type:'button',onClick:load},'重新检查')]):
       !scope?h('p',{role:'status'},'正在识别地图指标和发布位置…'):h('div',{class:'ce-auto'},[
         h('strong',scope.stats.metrics.length+' 张图表 · 1 张统计表'),
         ...summary(scope.stats),
         h('p',intro),
         h('small',(!scope.ref?'确认后由地理 Chora 自动取数。':'')+
           (scope.stats.kind==='pair'?'采用当前左右选择。':'')+'地图、动画和临时圈选不写入，访问权限保持不变。')
       ]),
       h('button',{type:'button',class:'ce-advanced',onClick:toggle,'aria-expanded':manual.value},
         manual.value?'返回自动匹配':'高级设置')
     ]);
   };
 }
});
