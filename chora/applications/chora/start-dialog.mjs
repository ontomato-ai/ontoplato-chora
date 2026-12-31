import {defineComponent,h,ref,shallowRef,onMounted,onBeforeUnmount} from 'vue';
import {coveragePreview,pointPlan,pointSources} from './start-map.mjs';
import {updatePointDraft} from './point-drafts.mjs';
import {questionIssue} from './sessions.mjs';

export function startDialog(kind,services,done,close,draft){
 const coverage=kind==='coverage',explore=kind==='explore';
 const titles={explore:'探索空间数据',points:'绘制点位图',coverage:'分析服务覆盖'};
 return defineComponent({name:'ChoraStart',setup(){
   const dialog=ref(),list=shallowRef([]),result=shallowRef(),error=ref(''),busy=ref('');
   const search=ref(''),sites=ref(''),demand=ref(''),radius=ref(''),editable=ref(false);
   const saving=ref(false);
   const saved=ref(false),hasSources=ref(false);
   const stop=new AbortController();
   onBeforeUnmount(()=>stop.abort());
   const find=key=>list.value.find(s=>s.id===key);
   async function run(label,operation,writing=false){
     if(busy.value)return;
     saving.value=writing;busy.value=label;error.value='';
     try{await operation(AbortSignal.any([stop.signal,AbortSignal.timeout(60000)]))}
     catch(e){if(!stop.signal.aborted)error.value=questionIssue(e,'操作未完成，请检查数据和访问权限后重试。')}
     finally{saving.value=false;busy.value=''}
   }
   function load(){
     return run('正在查找有经纬度的数据…',async signal=>{
       const graph=await services.graph(signal);
       hasSources.value=graph.sources.length>0;
       list.value=pointSources(graph);
       if(draft){
         const item=list.value.find(s=>['type','key','x','y'].every(k=>s[k]===draft[k]));
         if(!item)throw Error('草稿的数据权限或坐标字段已变化，请检查数据来源。');
         await draw(item,signal);
       }else if(!coverage)editable.value=await services.canSave(signal);
     });
   }
   onMounted(()=>{dialog.value.showModal();void load()});
   function preview(item){
     return run(coverage?'正在计算覆盖范围…':'正在绘制点位…',signal=>draw(item,signal));
   }
   async function draw(item,signal){
       const plan=pointPlan(item,coverage?find(demand.value):null);
       const {data}=await services.read(plan,signal).catch(cause=>{
         if(signal.aborted)throw signal.reason;
         if([401,403].includes(cause?.status)||cause?.name==='TimeoutError')throw cause;
         throw Error('未能读取所选点位数据，请重试或更换数据来源。',{cause});
       });
       signal.throwIfAborted();
       if(!data.sites?.length)throw Error('当前数据没有点位，请更换数据。');
       if(coverage&&!data.demand?.length)throw Error('需求点为空，请更换数据。');
       result.value=coverage?await coveragePreview(plan,data,Number(radius.value),signal):{plan,data};
       dialog.value.scrollTop=0;
   }
   function save(){
     return run('正在保存草稿…',async signal=>{const plan=result.value.plan;
       if(!editable.value){
         await updatePointDraft(services.files,{...plan.sources[0],title:plan.title,updatedAt:new Date().toISOString()});
         saved.value=true;
       }else{
         const address=await services.save(plan,signal);
         if(!stop.signal.aborted)await done(address);
       }},true);
   }
   const button=(text,click,primary=false,disabled=false)=>h('button',{type:'button',class:primary?'mx-primary':'',disabled:disabled||!!busy.value,onClick:click},text);
   function select(label,value,other){
     return h('label',[label,h('select',{'aria-label':label,value:value.value,onChange:e=>value.value=e.target.value},[
       h('option',{value:''},'请选择数据'),...list.value.map(s=>h('option',{value:s.id,disabled:s.id===other.value},s.name))])]);
   }
   function pick(){
     if(!list.value.length){
       if(error.value)return [button('重新加载',load)];
       return [h('p',{role:'status'},hasSources.value?'当前可见数据缺少可识别的位置字段。':'当前账号暂无可用的位置数据。'),
         h('details',[h('summary','如何开通位置数据？'),h('p','请联系当前域管理员，确认已开放数据的标识、经度和纬度三个字段的读取权限。经度和纬度应为两个不同字段。')]),
         button('重新检查',load)];
     }
     if(coverage){
       if(list.value.length<2)return [h('p','需要两组不同的位置数据。当前仅可用一组，请检查数据权限。'),button('重新加载',load)];
       return [h('p','选择服务点和需求点。按直线距离计算，正好在半径边界上的需求点也算已覆盖。'),
         h('div',{class:'start-fields'},[select('服务点',sites,demand),select('需求点',demand,sites),
           h('label',['服务半径（米）',h('input',{'aria-label':'服务半径（米）',type:'number',min:0,step:'any',placeholder:'请输入半径',value:radius.value,onInput:e=>radius.value=e.target.value})])]),
         h('footer',button('计算覆盖范围',()=>preview(find(sites.value)),true,
           !sites.value||!demand.value||sites.value===demand.value||!(Number(radius.value)>0)))];
     }
     const items=list.value.filter(s=>s.name.toLowerCase().includes(search.value.trim().toLowerCase()));
     return [h('p',explore?'查看可用于绘图的数据和字段，选择一组在地图上预览。':'选择一组位置数据，直接预览点位分布。'),
       h('input',{type:'search',placeholder:'搜索数据名称','aria-label':'搜索数据名称',value:search.value,onInput:e=>search.value=e.target.value}),
       !items.length?h('p',{role:'status'},'没有匹配的数据，请换个名称。'):null,
       ...items.map(s=>h('div',{class:'start-source',key:s.id},[
         h('div',[h('strong',s.name),explore?h('p',Object.values(s.display.labels).join('、')):null]),
         button(explore?'查看点位':'绘制地图',()=>preview(s))]))];
   }
   function show(r){
     return [h('p',{role:'status'},coverage?
       '半径 '+r.meters+' 米 · 需求点 '+r.total+' 个 · 已覆盖 '+r.covered+' 个 · 未覆盖 '+(r.total-r.covered)+' 个':
       r.plan.sources[0].name+' · '+r.data.sites.length+' 个点位'),
       h('div',{class:'fb-sample'},[services.preview(r.plan,r.data)]),
       !coverage&&!draft&&!editable.value&&services.files&&!saved.value?h('p','同一数据源保留一份私有点位图草稿，打开时读取最新数据。'):null,
       draft?h('p','私有草稿 · 按当前数据展示'):h('footer',[button(coverage?'调整分析条件':'更换数据',()=>{saved.value=false;result.value=null;error.value=''}),
         saved.value?h('span',{role:'status'},'已保存到「我的地图」的草稿中'):!coverage&&(editable.value||services.files)?button('保存为私有草稿',save,true):null])];
   }
   return ()=>h('dialog',{ref:dialog,class:'fb-review fd-dialog start-map','aria-label':titles[kind],
     onCancel:e=>{e.preventDefault();if(!saving.value)close()}},[
     h('style',services.style),h('header',[h('strong',draft?'查看点位图草稿':titles[kind]),h('button',{type:'button',disabled:saving.value,onClick:close},'关闭')]),
     busy.value?h('p',{role:'status'},busy.value):null,error.value?h('p',{role:'alert'},error.value):null,
     ...(result.value?show(result.value):busy.value?[]:draft?[button('重新加载',load)]:pick())]);
 }});
}
