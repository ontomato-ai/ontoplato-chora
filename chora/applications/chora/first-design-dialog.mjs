import {questionIssue} from './sessions.mjs';
import {defineComponent,h,nextTick,onBeforeUnmount,onMounted,shallowRef,ref} from 'vue';
import {aggregations} from '../../src/multi/criteria.mjs';
import {initialChoices,initialPreview} from './first-design.mjs';

const button=(text,click,disabled=false,primary=false)=>h('button',{type:'button',onClick:click,disabled,class:primary?'mx-primary':null},text);
function table(headers,rows){
 return h('table',{class:'fd-table'},[
   h('thead',h('tr',headers.map(label=>h('th',{scope:'col'},label)))),
   h('tbody',rows.map((cells,index)=>h('tr',{key:index},cells.map(cell=>h('td',cell)))))
 ]);
}
const optionKey=o=>JSON.stringify([o.path,o.value]);
const summary=({total,valid,matched,statistics})=>({total,valid,matched,statistics:statistics.map(s=>({...s,low:Number.isFinite(s.low)?s.low:null,high:Number.isFinite(s.high)?s.high:null}))});
function stats(name,result){
 const number=v=>Number.isFinite(v)?new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(v):'—';
 return h('section',[h('h3',name),h('p',result.total+' 个对象 · '+result.valid+' 个可比较 · '+result.matched+' 个符合条件'),
   table(['指标和口径','有数据的对象','最低值','最高值'],result.statistics.map(s=>[s.label,s.count,number(s.low),number(s.high)]))]);
}

export function firstDesignDialog(question,services,done,close,fallback,record,checkpoint){
 return defineComponent({name:'ChoraFirstDesign',setup(){
   const dialog=ref(),busy=ref('正在查找可用数据…'),issue=ref('');
   const setup=shallowRef(),root=shallowRef(),choices=ref({});
   const shown=shallowRef(),previous=shallowRef(record?.previous),retained=shallowRef(record?.current),dirty=ref(false);
   const store=async patch=>checkpoint?.(patch);
   const abort=new AbortController();
   const signal=limit=>AbortSignal.any([abort.signal,AbortSignal.timeout(limit)]);
   let graph;
   const error=e=>{if(!abort.signal.aborted)issue.value=questionIssue(e,'无法完成操作，请检查数据和权限后重试。')};
   onMounted(async()=>{
     dialog.value.showModal();
     try{
       graph=await services.graph(signal(30000));
       setup.value=initialChoices(question,graph);
       root.value=setup.value.roots.find(r=>r.source.id===record?.root)??(setup.value.roots.length===1?setup.value.roots[0]:null);
       root.value?.decision.requests.forEach((req,i)=>{
         const saved=record?.choices[i],index=req.options.findIndex(o=>optionKey(o)===saved?.key);
         if(index>=0)choices.value[i]={index,operation:saved.operation};
       });
       if(record?.root&&record.root!==root.value?.source.id)issue.value='原对象不可用，请重新选择。';
     }catch(e){error(e)}finally{busy.value=''}
   });
   onBeforeUnmount(()=>abort.abort());
   const selectedOption=(req,i)=>req.options[choices.value[i]?.index];
   function makeScheme(result){
     const owner=id=>root.value.decision.pool.sources.find(s=>s.id===id)?.name??id;
     return {id:crypto.randomUUID(),root:root.value.source.id,summary:summary(result),drafts:[],
       choices:root.value.decision.requests.map((req,i)=>({key:optionKey(selectedOption(req,i)),operation:choices.value[i].operation})),
       paths:root.value.decision.requests.map((req,i)=>
         (req.name+' · '+[owner(root.value.source.id),...selectedOption(req,i).path.map(step=>owner(step.source))].join(' → ')).slice(0,800))};
   }
   async function amend(item,next){
     busy.value='正在保存会话进度…';issue.value='';
     try{
       const entries=item?.decision.requests.map((req,i)=>{
         const value=next[i], option=req.options[value?.index];
         return option?{key:optionKey(option),operation:value.operation}:null;
       })??[];
       await store({root:item?.source.id??null,choices:entries});
       if(root.value!==item){shown.value=null;root.value=item}
       choices.value=next;dirty.value=true;
     }catch(e){error(e)}finally{busy.value=''}
   }
   const choose=item=>amend(item,{});
   const change=(index,selection)=>amend(root.value,{...choices.value,[index]:selection});
   function complete(){
     return !!root.value?.decision.requests.every((r,i)=>{
       const v=choices.value[i],o=r.options[v?.index];
       return o&&(!o.many||Object.hasOwn(aggregations,v.operation));
     });
   }
   async function preview(){
     if(busy.value||!complete())return;
     issue.value='';busy.value='正在读取并计算预览…';
     try{
       const result=await initialPreview(root.value,graph,setup.value.text,question,choices.value,p=>services.read(p,signal(60000)));
       const before=shown.value?summary(shown.value):retained.value;
       await store({current:summary(result),previous:before??null,scheme:makeScheme(result)});
       previous.value=before;retained.value=summary(result);
       shown.value=result;dirty.value=false;
       await nextTick();
       dialog.value.querySelector('.fd-summary')?.focus();
     }catch(e){error(e)}finally{busy.value=''}
   }
   async function save(){
     if(busy.value||!shown.value||dirty.value)return;
     issue.value='';busy.value='正在保存草稿…';
     try{await done(await services.save(shown.value.plan,signal(75000)))}
     catch(e){error(e)}finally{busy.value=''}
   }
   function paths(req,index){
     const selected=choices.value[index],owner=id=>root.value.decision.pool.sources.find(s=>s.id===id);
     return h('fieldset',[h('legend',req.name),
       table(['数据关联','数值','汇总方式','选择'],req.options.map((o,i)=>{
         const active=selected?.index===i;
         const path=o.path.map(s=>owner(s.source).name);
         const brief=path.map(name=>name.split(/[，,]/)[0]).join(' → ');
         const full=path.join(' → ');
         return [brief===full?full:h('details',[h('summary',brief),h('p',full)]),o.label,o.many
           ?active?h('select',{'aria-label':req.name+'汇总方式',disabled:!!busy.value,value:selected.operation,onChange:e=>change(index,{index:i,operation:e.target.value})},
             [h('option',{value:''},'选择口径'),...Object.entries(aggregations).map(([code,label])=>h('option',{value:code},label))]):'需汇总'
           :'直接取值',
           button(active?'已选':'选择',()=>change(index,{index:i,operation:''}),!!busy.value||active)];
       }))]);
   }
   return ()=>h('dialog',{ref:dialog,class:'fb-review fd-dialog','aria-label':'核对指标与地图方案',onCancel:e=>{e.preventDefault();if(!busy.value)close()}},[
     h('style',services.style),
     h('header',[h('strong','核对指标与地图方案'),button('关闭',close,!!busy.value)]),
     h('p',question),
     busy.value?h('p',{role:'status'},busy.value):null,
     issue.value?h('p',{role:'alert'},issue.value):null,
     !root.value&&setup.value?table(['地图上要展示的对象','选择'],setup.value.roots.map(s=>[s.source.name,button('选择',()=>choose(s))])):null,
     root.value?h('section',[h('h3',root.value.source.name),
       setup.value.roots.length>1?button('更换对象',()=>choose(null),!!busy.value):null,
       ...root.value.decision.requests.map(paths),button('计算预览',preview,!!busy.value||!complete())]):null,
     retained.value?h('div',{class:'fd-summary',tabindex:-1},[
       h('div',{class:'fd-comparison'},[previous.value?stats('上一个口径',previous.value):null,stats(shown.value?'当前预览':'上次预览',retained.value)]),
       dirty.value?h('p',{role:'status'},'选项已更改，请重新计算预览。'):null,
       shown.value?h('div',{class:'fb-sample'},[services.preview(shown.value.plan,shown.value.data)]):h('p','重新计算可查看当前权限下的地图。')]):null,
     h('footer',[button('改用普通问答',fallback,!!busy.value),button('另存私有草稿',save,!!busy.value||!shown.value||dirty.value,true)])
   ]);
 }});
}
