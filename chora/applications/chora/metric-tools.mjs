import {defineComponent,h,ref,shallowRef,nextTick} from 'vue';
import {readGraph} from './metric-catalogue.mjs';
import {fields as pickField,picker} from './data-choice.mjs';
import {pointRows,samplePage} from './choice-data.mjs';
import {answer} from './metric-answer.mjs';
import {suggestions} from './drag-links.mjs';
import {connect} from './metric-graph.mjs';
import {readRules,writeRules,mapping,recipeFor} from './standard-library.mjs';
import {neighbors} from '../../src/multi/metric-path.mjs';
import {compareRows} from '../../src/multi/attention.mjs';
import {aggregations,symbols} from '../../src/multi/criteria.mjs';
import {displayConditions} from '../../src/multi/condition-groups.mjs';
import {identity} from '../../portable/protocol.mjs';
import {saveNew} from '../../portable/new-map.mjs';
import {readMap} from '../../portable/data.mjs';

const select=(name,v,items,change)=>h('select',{'aria-label':name,value:v,onChange:e=>change(e.target.value)},[
 h('option',{value:'',disabled:true},'选择'+name),...Object.entries(items).map(([value,label])=>h('option',{value},label))]);
const caption=r=>displayConditions(r.criteria.map(c=>c.field+(c.op?symbols[c.op]+c.limit:
 (c.order==='high'?' 高于':' 低于')+(c.baseline==='mean'?'平均值':'中位数'))),r.logic);
function pointPreview({s,layer,visible},v){
 s.highlightRows([{layer,row:visible[v]}]);
 return ()=>s.highlightRows([]);
}
export const MetricTools=defineComponent({
 props:['context','api','app','files','previewPlan'],
 setup(p){
   const dialog=ref(),tab=ref(''),busy=ref(false),error=ref(''),graph=shallowRef(),steps=ref([]),value=ref(''),op=ref(''),order=ref('high');
   const library=shallowRef(),name=ref(''),selected=shallowRef(),columns=ref([]),preview=shallowRef(),saved=ref('');
   const compared=ref([]),index=ref(0),question=ref(''),reply=ref('');
   function explain(){
     const {source,layer,visible}=p.context;
     if(!visible.length)return h('p','当前范围没有点位。');
     const title=layer.infoTitle??Object.keys(source.display.labels).find(k=>source.display.labels[k]==='名称');
     const rows=Object.fromEntries(visible.map((row,i)=>[i,String(row[title]??row[source.key]??i+1)]));
     const ask=q=>run(async()=>{
       const ids=compared.value;
       reply.value=ids.length&&!/共计|多少个|几个/.test(q)?ids.map(i=>rows[i]+' · '+answer(p.context,i,q)).join('\n'):answer(p.context,index.value,q);
       question.value='';
     });
     return [
       h('small','按当前可见记录核算。切换点位后可继续追问，不会改动地图。'),
       picker({name:'解释点位',value:index.value,label:compared.value.length?'已选 '+compared.value.length+' 个点位':rows[index.value],
         batch:ids=>{compared.value=ids;index.value=Number(ids[0]);p.context.s.runtime.get(layer.map)?.locate(layer,ids.map(i=>visible[i]));ask('为什么')},headers:pointRows(source,layer,[]).headers,
         list:()=>pointRows(source,layer,visible).rows,preview:v=>pointPreview(p.context,v),
         change:v=>{compared.value=[];index.value=Number(v);p.context.s.runtime.get(layer.map)?.locate(layer,[visible[v]]);ask('为什么')}}),
       h('div',{class:'ft-choice'},['为什么','差多少','关联来源','共计命中几个'].map(q=>button(q,()=>ask(q)))),
       h('div',{style:{whiteSpace:'pre-line',lineHeight:1.8},'aria-live':'polite'},reply.value),
       h('form',{class:'ft-choice',onSubmit:e=>{e.preventDefault();ask(question.value)}},[
         h('input',{'aria-label':'追问',placeholder:'这个点离达标还差多少？',value:question.value,onInput:e=>question.value=e.target.value}),
         button('追问',()=>ask(question.value),!question.value.trim(),true)
       ])
     ];
   }
   let owner,key;
   const button=(text,click,disabled=false,primary=false)=>h('button',{type:'button',disabled:busy.value||disabled,class:primary?'mx-primary':'',onClick:click},text);
   async function run(fn){
     if(busy.value)return;
     busy.value=true;error.value='';
     try{await fn()}catch(e){error.value=e.status===412?'其他窗口已更新，请重新打开标准库。':e.message}
     finally{busy.value=false}
   }
   function reset(path){
     steps.value=path;op.value='';value.value='';preview.value=null;error.value='';
   }
   function open(title){
     tab.value=title;reset([]);graph.value=null;library.value=null;selected.value=null;saved.value='';
     return run(async()=>{
       await nextTick();dialog.value.showModal();
       if(title==='解释与追问'){
         const {s,layer,visible,result}=p.context;
         compared.value=[];
         const picked=s.adapters.studio.pointChoice;
         const idx=picked?.id===layer.id?visible.findIndex(r=>r[p.context.source.key]===picked.key):-1;
         index.value=idx>=0?idx:Math.max(0,visible.indexOf(result.hits[0]));
         question.value='';reply.value=answer(p.context,index.value,'为什么');
       }else if(title==='关联指标'){
         key=crypto.randomUUID().replaceAll('-','');
         owner=await identity(p.api);graph.value=await readGraph(p.api,owner);
       }else if(title==='标准库')library.value=await readRules(p.files);
     });
   }
   async function test(){
     const {s,layer}=p.context;
     const plan=connect(s.p,layer.id,graph.value,steps.value,value.value,op.value,order.value);
     const {data}=await readMap(p.api,plan);
     preview.value={plan,data};
   }
   const sample=shallowRef(null);
   function follow(path){
     reset(path);sample.value=null;
     if(!path.length)return;
     return run(async()=>{sample.value=await samplePage(p.api,path.at(-1).source)});
   }
   function pathView(){
     const g=graph.value;
     if(!g)return;
     const path=steps.value,types=[p.context.source.type,...path.map(v=>v.source)];
     const label=t=>g.sources.find(s=>s.type===t)?.name??t;
     const inMap=new Set(p.context.s.p.sources.map(v=>v.type));
     const routes=path.length?[]:suggestions(g,types[0]).sort((a,b)=>
       Number(inMap.has(b.at(-1).source))-Number(inMap.has(a.at(-1).source))||a.length-b.length);
     const next=neighbors(g,types),many=path.some(v=>v.many);
     const fields=(g.metrics[types.at(-1)]??[]).filter(a=>sample.value?.keys.includes(a.name));
     const related=n=>g.metrics[n.source]?.map(a=>a.attrDesc||a.name).slice(0,3).join('、')||'—';
     return [
       h('div',{class:'ft-choice'},types.map((t,i)=>button((i?'→ ':'')+label(t),()=>follow(path.slice(0,i)),i===path.length))),
       saved.value?h('a',{href:'#'+saved.value,'data-chora-edit':'true'},'打开新草稿'):preview.value?[
         h('div',{class:'ft-choice'},[button('返回选择',()=>preview.value=null),
           button('另存私有草稿',()=>run(async()=>{saved.value=await saveNew(p.api,preview.value.plan,p.app,key,owner,readMap)}),false,true)]),
         p.previewPlan(preview.value.plan,preview.value.data)
       ]:[
         routes.length?picker({name:'推荐关联路径',label:'推荐关联路径（'+routes.length+'）',disabled:busy.value,
           headers:['目标对象','最短路径','指标示例','取值方式'],list:()=>routes.map((route,i)=>({id:String(i),cells:[
             (inMap.has(route.at(-1).source)?'当前地图 · ':'')+label(route.at(-1).source),[label(types[0]),...route.map(v=>label(v.source))].join(' → '),
             related(route.at(-1)),route.some(v=>v.many)?'需选择汇总方式':'取所属对象数值']})),change:i=>follow(routes[i])}):null,
         h('small',next.length?'选择下一步关联，点击上方对象可返回。':'没有更多可核验的关联。'),
         next.length?picker({name:'下一步关联',label:'选择关联对象（'+next.length+'）',disabled:busy.value,
           headers:['业务对象','关系方向','可用指标'],list:()=>next.map(n=>({id:n.source,cells:[label(n.source),n.many?'多条明细':'所属对象',related(n)]})),
           change:id=>follow([...path,next.find(n=>n.source===id)])}):null,
         path.length?[
           h('strong','用'+label(types.at(-1))+'的指标判断重点'),
           pickField('数值指标',value.value,Object.fromEntries(fields.map(a=>[a.name,a.attrDesc||a.name])),v=>value.value=v,p.context.s,p.context.s.p.sources.find(s=>s.type===types.at(-1))?.id,{attrs:fields,owner:label(types.at(-1)),rows:sample.value?.rows,disabled:busy.value}),
           many?select('汇总方式',op.value,aggregations,v=>op.value=v):null,
           select('比较方向',order.value,{high:'高于中位数',low:'低于中位数'},v=>order.value=v),
           h('small','每个起点分别计算，末端对象去重。无关联记录不参与比较。保留原条件，另存后可调整门槛。'),
           button('预览关联地图',()=>run(test),!value.value||many&&!op.value,true)
         ]:null
       ]
     ];
   }
   function review(item,fields){
     const mapped=item.criteria.map((c,i)=>({...c,field:columns.value[i]}));
     const ok=mapped.every(c=>c.field&&Object.hasOwn(fields,c.field))&&new Set(mapped.map(c=>c.field+':'+c.order)).size===mapped.length;
     const counts=ok?compareRows(p.context.visible,mapped,item.logic):null;
     return [
       h('strong',item.name),h('div',caption(item)),
       ...item.criteria.map((c,i)=>h('label',[c.field,pickField('对应指标 '+(i+1),columns.value[i],mapping(c.field,fields).options,v=>columns.value[i]=v,p.context.s,p.context.source.id)])),
       h('small',ok?'当前视图命中 '+counts.hits.length+' / '+counts.valid.length+' 个可比点位。应用将替换当前判断条件。':'请核对对应指标与单位，缺少兼容指标时无法应用。'),
       h('div',{class:'ft-choice'},[button('返回列表',()=>selected.value=null),button('应用标准',()=>run(async()=>{
         const fresh=await readRules(p.files);
         if(fresh.revision!==library.value.revision)throw Error('标准库已变化，请重新打开。');
         p.context.set(mapped,item.logic??'all');dialog.value.close();
       }),!counts?.valid.length,true)])
     ];
   }
   function standards(items,labels){
     const rows=items.map((item,i)=>{
       const mapped=item.criteria.map(c=>({...c,field:mapping(c.field,labels).field}));
       const stats=mapped.every(c=>c.field)?compareRows(p.context.visible,mapped,item.logic):null;
       const version=items.slice(i).filter(v=>v.name===item.name).length;
       return {id:String(i),cells:[item.name+' · v'+version,caption(item),stats?stats.hits.length+' / '+stats.valid.length:'需核对指标']};
     });
     return picker({name:'选择业务标准',label:'选择业务标准（'+items.length+'）',headers:['名称','判断条件','命中 / 可比'],
       list:()=>rows,change:i=>{
         selected.value=items[i];columns.value=items[i].criteria.map(c=>mapping(c.field,labels).field);
       }});
   }
   function rules(){
     if(!library.value)return;
     const {layer,source,fields}=p.context,labels=source.display.labels;
     if(selected.value)return review(selected.value,labelsFor(fields,labels));
     return [h('small','个人标准按版本保存，仅保留指标名称与判断条件。'),
       layer.metricFocus?.criteria?h('div',{class:'ft-choice'},[
         h('input',{placeholder:'标准名称','aria-label':'标准名称',maxlength:50,value:name.value,onInput:e=>name.value=e.target.value}),
         button('保存为新版本',()=>run(async()=>{
           library.value=await writeRules(p.files,library.value,recipeFor(name.value,layer.metricFocus,labels));name.value='';
         }),!name.value.trim(),true)
       ]):h('small','先添加判断条件即可保存。'),
       library.value.items.length?standards(library.value.items,labelsFor(fields,labels)):h('p','尚未保存标准')
     ];
   }
   const labelsFor=(fields,labels)=>Object.fromEntries(Object.keys(fields).map(k=>[k,labels[k]]));
   return ()=>h('div',{class:'ft-choice'},[
     button('关联指标',()=>open('关联指标')),p.context.dock?null:button('标准库',()=>open('标准库')),
     !p.context.dock&&p.context.layer.metricFocus?.criteria?button('解释与追问',()=>open('解释与追问')):null,
     h('dialog',{ref:dialog,class:'cr-library cr-metric','aria-label':tab.value,onCancel:e=>{e.stopPropagation();if(busy.value)e.preventDefault()},onClose:()=>{tab.value='';preview.value=null}},[
       h('div',{class:'ft-choice'},[h('strong',tab.value),button('关闭',()=>dialog.value.close())]),
       h('div',{role:'status'},busy.value?'正在核验…':error.value),
       tab.value==='关联指标'?pathView():tab.value==='标准库'?rules():tab.value==='解释与追问'?explain():null
     ])
   ]);
 }
});
