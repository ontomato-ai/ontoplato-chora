import {defineComponent,h,ref,shallowRef,onMounted,onBeforeUnmount} from 'vue';
import {describe,saveNew} from '../../portable/new-map.mjs';
import {identity} from '../../portable/protocol.mjs';
import {readMap} from '../../portable/data.mjs';
import {fieldLabel} from '../../src/business-labels.mjs';
import {plain} from '../../src/multi/model.mjs';
import {picker,fields} from './data-choice.mjs';
import {samplePage} from './choice-data.mjs';
import {readGraph} from './metric-catalogue.mjs';
import {sourceChoices} from './source-catalogue.mjs';
import {pathEditor,revisePath,invalidPaths} from './recovery-paths.mjs';
import {propose,replaceSource,previewBindings} from './rebind.mjs';

export const Recovery=defineComponent({
 props:['plan','api','app','previewPlan','close','source','failed','retry','registry','maker'],
 setup(p){
   const dialog=ref(),base=shallowRef(plain(p.plan)),id=ref(p.source||p.plan.sources[0]?.id);
   const list=shallowRef([]),meta=shallowRef(),specs=shallowRef([]),samples=shallowRef([]),mapping=ref({});
   const error=ref(''),busy=ref(''),preview=shallowRef(),saved=ref(''),title=ref(p.plan.title+' 副本'),making=ref(false);
   const graph=shallowRef(),path=shallowRef();
   let key;
   let actor,disposed=false,controller;
   const request=(path,options)=>p.api(path,options,controller?.signal);
   function cancel(){controller?.abort()}
   const btn=(name,fn,disabled=false,primary=false)=>h('button',{type:'button',disabled:disabled||!!busy.value,onClick:fn,class:primary?'mx-primary':''},name);
   async function run(label,fn){
     if(busy.value)return;
     controller=new AbortController();busy.value=label;error.value='';
     try{await fn()}catch(e){
       error.value=controller.signal.aborted?'已停止读取，原地图未更改。':[401,403].includes(e.status??e.http)?'当前账号没有读取权限，请核对授权。':
         e.name==='TimeoutError'?'读取超时，请重试。':label+'失败。'+e.message;
     }finally{busy.value=''}
   }
   function reset(){meta.value=null;specs.value=[];mapping.value={};error.value='';preview.value=null}
   const load=()=>run('获取可用来源',async()=>{
     actor=await identity(request);list.value=await sourceChoices(request,actor);
   });
   function choose(type){
     reset();
     return run('核对字段',async()=>{
       const c=await describe(request,type),page=await samplePage(request,type);
       c.attrs=c.attrs.filter(a=>page.keys.includes(a.name));
       const rows=propose(base.value,id.value,c);
       samples.value=page.rows;meta.value=c;specs.value=rows;
       mapping.value=Object.fromEntries(rows.map(r=>[r.key,r.auto]));
     });
   }
   function candidate(){
     const plan=replaceSource(base.value,id.value,meta.value,mapping.value);
     plan.title=title.value.trim();return plan;
   }
   const previous=shallowRef(),comparison=ref(false);
   async function verifyCandidate(plan){
     const {data}=await readMap(request,plan);
     if(!data[id.value]?.length)throw Error('新来源没有可展示数据。');
     const time=plan.sources.find(v=>v.id===id.value)?.time;
     const single=time&&plan.nodes.some(n=>n.source===id.value&&n.component==='ChoraPlayback')&&new Set(data[id.value].map(r=>r[time])).size===1;
     previous.value=preview.value?.data?preview.value:null;
     preview.value={plan,data,single,checks:previewBindings(plan,data)};
   }
   function show(){
     return run('读取预览',async()=>{
       const plan=candidate();
       key=crypto.randomUUID().replaceAll('-','');
       try{await verifyCandidate(plan)}catch(e){
         if(e.message!=='未登记的来源关系')throw e;
         graph.value=await readGraph(request);
         const [first]=invalidPaths(plan,graph.value);
         if(!first)throw e;
         preview.value={plan,checks:[],data:null};
         path.value={source:first.source.id,alias:first.metric.as,path:[],value:'',preferred:first.metric.value,operation:''};
         error.value='旧关系与新来源不匹配。请选择已登记的路径和统计方式。';
       }
     });
   }
   function reviewPath(source,metric){
     return run('读取可用关系',async()=>{
       graph.value=await readGraph(request);
       path.value={source:source.id,alias:metric.as,path:metric.path,value:metric.value,preferred:metric.value,operation:metric.op};
     });
   }
   function applyPath(){
     return run('验证并预览关系',async()=>{
       const {source,alias,path:steps,value,operation}=path.value;
       const plan=revisePath(preview.value.plan,source,alias,steps,value,operation,graph.value);
       const [first]=invalidPaths(plan,graph.value);
       if(first){
         preview.value={plan,checks:[],data:null};
         path.value={source:first.source.id,alias:first.metric.as,path:[],value:'',preferred:first.metric.value,operation:''};
         error.value='还有关系待核对。';return;
       }
       await verifyCandidate(plan);
       path.value=null;
     });
   }
   function paths(){
     const plan=preview.value.plan;
     if(path.value)return pathEditor({plan,graph:graph.value,current:path.value,write:v=>path.value=v,confirm:applyPath});
     return h('div',{class:'rc-path-options'},plan.sources.flatMap(source=>
       (source.display.derived??[]).filter(d=>d.kind==='path').map(metric=>
         btn('调整 '+source.display.labels[metric.as],()=>reviewPath(source,metric)))));
   }
   function save(){
     return run('另存草稿',async()=>{
       if(disposed||!preview.value?.data||path.value)return;
       saved.value=await saveNew(p.api,preview.value.plan,p.app,key,actor,readMap);
     });
   }
   onMounted(()=>{dialog.value.showModal();load()});
   onBeforeUnmount(()=>{disposed=true;cancel()});
   function table(){
     return h('div',{class:'rc-table'},[h('table',[
       h('thead',h('tr',['原字段','新字段','匹配依据'].map(t=>h('th',t)))),
       h('tbody',specs.value.map(r=>h('tr',{key:r.key},[
         h('td',{title:r.key},fieldLabel(base.value.sources.find(v=>v.id===id.value),r.key)),h('td',fields('替换 '+r.label,mapping.value[r.key],
           Object.fromEntries(r.options.map(a=>[a.name,a.attrDesc||fieldLabel({time:r.key===base.value.sources.find(v=>v.id===id.value)?.time?a.name:undefined,display:{labels:{}}},a.name)])),k=>mapping.value[r.key]=k,
           null,null,{attrs:r.options,owner:meta.value.classDesc,rows:samples.value,disabled:!!busy.value})),
         h('td',!mapping.value[r.key]?'待选择':mapping.value[r.key]===r.auto?r.reason:'手动选择')
       ])))
     ])]);
   }
   function edit(){
     const plan=base.value,s=plan.sources.find(s=>s.id===id.value);
     const affected=[...plan.layers,...plan.nodes].filter(n=>n.source===id.value);
     const target=meta.value;
     return [
       h('small','当前来源 → 新来源'),h('div',{class:'rc-pair'},[
         picker({name:'要更换的来源',disabled:!!busy.value,value:id.value,label:s.name||s.type,headers:['当前来源','对象标识'],
           list:()=>plan.sources.map(v=>({id:v.id,cells:[v.name||v.type,v.type]})),change:k=>{id.value=k;reset()}}),
         picker({name:'新数据来源',disabled:!!busy.value||!list.value.length,value:target?.className,label:target?.classDesc||target?.className||'选择可读取的数据',
           headers:['新来源','对象标识'],list:()=>list.value.map(v=>({id:v.id,cells:[v.name,v.id]})),change:choose})
       ]),
       h('details',[h('summary','受影响的图层与组件 · '+affected.length),h('p',affected.map(n=>n.name||n.id).join('、'))]),
       target?[h('small','请核对单位、时间范围、筛选值与标题。布局和原有统计方式保留。'),table()]:null,
       h('footer',[
         !list.value.length&&!busy.value?btn('重试读取目录',load):null,
         btn('从新数据重新搭建',()=>making.value=true),
         target&&plan.sources.length>1?btn('暂存并继续换源',()=>run('暂存',async()=>{base.value=candidate();reset()})):null,
         btn('预览新地图',show,!target||!title.value.trim()||specs.value.some(r=>!mapping.value[r.key]),true)
       ])
     ];
   }
   return ()=>h('dialog',{class:'rc-dialog',ref:dialog,'aria-label':'更换数据来源',onCancel:e=>{e.preventDefault();if(!busy.value)p.close()}},[
     h('div',{class:'rc-head'},[h('strong',p.failed?'恢复地图':'更换数据来源'),btn('关闭',p.close)]),
     h('small','仅对副本生效。原地图、对话和发布记录保持不变。'),
     busy.value?h('span',{role:'status'},[busy.value+'…',busy.value!=='另存草稿'?h('button',{type:'button',onClick:cancel},'停止读取'):null]):null,error.value?h('div',{role:'alert'},error.value):null,
     making.value?h(p.maker,{api:p.api,registry:p.registry,previewPlan:p.previewPlan,close:()=>making.value=false}):
     preview.value?[preview.value.single?h('small',{role:'status'},'新数据只有一个时刻，回放组件将保留，但无法播放时间变化。'):null,preview.value.data?h('small','新来源 · '+(meta.value.classDesc||meta.value.className)+' · '+preview.value.data[id.value].length+' 条'):null,preview.value.checks.length?h('details',{open:true},[
       h('summary','筛选与关联检查'),h('ul',preview.value.checks.map(v=>h('li',[v.label,' · ',v.detail,v.warning?' · 请核对':null]))),
       h('small','可在预览地图操作筛选器和联动组件。')
     ]):null,!saved.value?paths():null,previous.value?btn(comparison.value?'查看当前方案':'对比上个方案',()=>comparison.value=!comparison.value):null,
       preview.value.data?h('div',{class:'rc-preview'},[
         comparison.value&&previous.value?h('section',{key:'previous'},[h('strong','上个方案'),p.previewPlan(previous.value.plan,previous.value.data)]):null,
         h('section',{key:'current'},[h('strong','当前方案'),p.previewPlan(preview.value.plan,preview.value.data)])
       ]):null,
       h('footer',saved.value?[h('a',{'data-chora-edit':'true',href:'#'+saved.value},'打开新草稿')]:
         [btn('返回调整',()=>{path.value=null;preview.value=null}),btn('另存私有草稿',save,!!path.value||!preview.value.data,true)])]:
     [h('input',{'aria-label':'新地图名称',value:title.value,onInput:e=>title.value=e.target.value}),...edit()]
   ]);
 }
});
