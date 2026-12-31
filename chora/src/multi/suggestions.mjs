import {computed,defineComponent,h,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue';
import {checkPlan,plain} from './model.mjs';
import {sameConfig} from '../spatial-assets.mjs';

const maxDuration=70000;
const validPatch=new Set(['name','side','layout','config','size','color','visible']);
const unset=new Set(['palette','category','panel','layout']);
export function previewChanges(base,changes){
  const plan=plain(base);
  for(const change of changes.flatMap(c=>c.patches??[c])){
    if(change.deleteNode){
      const id=change.deleteNode;
      if(!plan.nodes.some(n=>n.id===id))throw Error('要删除的组件不存在');
      plan.nodes=plan.nodes.filter(n=>n.id!==id);
      plan.filterBindings=plan.filterBindings.filter(b=>b.from!==id);
      continue;
    }
    if(change.rule){
      plan.filterBindings=plan.filterBindings.filter(b=>b.from!==change.rule.from);
      plan.filterBindings.push(plain(change.rule));
      continue;
    }
    if(change.title){plan.title=change.title;continue}
    if(change.insert){
      if(!['layers','nodes'].includes(change.section))throw Error('不支持的插入位置');
      const list=plan[change.section];
      if(change.first)list.unshift(plain(change.insert));else list.push(plain(change.insert));
      if(change.binding)plan.filterBindings.push(plain(change.binding));
      continue;
    }
    const item=[...plan.nodes,...plan.layers].find(n=>n.id===change.target);
    if(!item||Object.keys(change.fields).some(k=>!validPatch.has(k))||
       change.remove.some(k=>!unset.has(k)))throw Error('修改目标或属性无效');
    for(const key of change.remove)delete item[key];
    Object.assign(item,plain(change.fields));
  }
  return checkPlan(plan);
}

async function call(path,signal,body){
  const res=await fetch(path,{method:body?'POST':'GET',redirect:'error',signal,cache:'no-store',
    headers:{tk:localStorage.getItem('data_agent_token')||'','Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data||data.success===false){
    if(data?.error?.code?.startsWith('SPATIAL_'))throw Error(data.error.message);
    if(res.status===401||res.status===403)throw Error('请确认登录状态和本应用的维护权限。');
    throw Error('暂时无法读取建议，请稍后再试或手动编辑。');
  }
  return data;
}
const button=(text,onClick,disabled=false,primary=false)=>h('button',{
  type:'button',onClick,disabled,class:primary?'mx-primary':null},text);
const css='.mx-ai{width:min(550px,96vw);padding:22px;border-radius:14px;border:1px solid #c7d5e0;color:var(--ink);background:#fff;max-height:93dvh;overflow:auto;box-shadow:0 20px 60px #17344c25}'+
'.mx-ai::backdrop{background:#10283d66}.mx-ai.mx-wide{width:min(1580px,96vw)}.mx-ai h2{font-size:18px}.mx-ai p{margin:8px 0}.mx-ai textarea{display:block;width:100%;padding:12px;margin:12px 0;border:1px solid #bfcede;background:#f9fbfd;color:#123248;line-height:1.7;font:inherit;border-radius:8px;resize:vertical}'+
'.mx-ai .mx-ai-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end;margin-top:14px}.mx-ai .mx-ai-actions small{margin-right:auto}.mx-ai-content{display:grid;grid-template-columns:minmax(240px,300px) minmax(0,1fr);gap:16px;margin-top:14px}'+
'.mx-ai-options label{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--line);padding:10px;margin-bottom:9px;border-radius:9px;cursor:pointer;overflow-wrap:anywhere}.mx-ai-options label:has(:checked){background:#edf5ff;border-color:#8db6de}.mx-ai-options label small{display:block;margin-top:4px}'+
'.mx-ai-options strong{font-size:14px}.mx-ai-preview{max-height:68dvh;overflow:auto;border:1px solid var(--line);border-radius:9px;background:#f1f5fa;min-width:0}.mx-ai-options{overflow:auto;max-height:68dvh}.mx-ai [role=alert]{background:#fff4ef;border-radius:8px}'+
'@media(max-width:840px){.mx-ai-content{grid-template-columns:1fr}.mx-ai-options{max-height:none}}';

export const SuggestionDialog=/* @__PURE__ */ defineComponent({props:['state','editor','initialText','local','draft'],emits:['close','applied'],setup(props,{emit,slots}){
  const dialog=ref(),model=ref(''),text=ref(props.initialText||''),error=ref(''),working=ref(false),result=shallowRef(null);
  const selected=ref([]),showBase=ref(false);
  const {p}=props.state,base=plain(p),head=props.editor.head.value;
  const projection=props.editor.projectionId;
  const direct=projection&&!props.draft;
  const route='/api/app-builder/spatial/'+(projection?'projections/'+encodeURIComponent(projection):'projects/'+encodeURIComponent(base.spatialProject));
  let controller;
  function close(){controller?.abort();dialog.value?.close();emit('close')}
  onBeforeUnmount(()=>controller?.abort());
  onMounted(async()=>{
    dialog.value.showModal();
    if(props.local){result.value={changes:[props.local]};return}
    controller=new AbortController();
    try{
      const options=await call('/api/data-query/model-options',AbortSignal.any([controller.signal,AbortSignal.timeout(10000)]));
      model.value=options.data?.defaultModel||'';
      if(!model.value)throw Error('当前域未配置对话模型，仍可手动编辑。');
      if(!controller.signal.aborted)await generate();
    }catch(e){if(!controller.signal.aborted)error.value=e.name==='TimeoutError'?'读取模型设置超时，请返回后重试。':e.message}
  });
  const choices=computed(()=>result.value?.changes.filter((_,i)=>selected.value.includes(i))??[]);
  const preview=computed(()=>{
    try{return {plan:previewChanges(base,choices.value)}}
    catch(e){return {error:e.message}}
  });
  function unchanged(){
    if(head!==props.editor.head.value||!sameConfig(p,base)||props.editor.dirty?.value||props.editor.blocked?.value||Object.keys(props.state.errors).length)throw Error('页面已变化，请返回后重新提交。');
  }
  async function generate(){
    if(working.value||!model.value||!text.value.trim())return;
    working.value=true;error.value='';
    const current=new AbortController();controller=current;
    try{
      unchanged();
      const answer=await call(route+'/suggestions',AbortSignal.any([current.signal,AbortSignal.timeout(maxDuration)]),
        {expectedHead:head,request:text.value.trim(),model:model.value});
      if(current.signal.aborted)return;
      if(answer.head!==head||answer.model!==model.value||!answer.changes?.length)throw Error('未收到与当前版本匹配的建议。');
      unchanged();
      result.value=answer;selected.value=[];showBase.value=false;
    }catch(e){
      error.value=current.signal.aborted?'已取消生成。原图未改动。':e.name==='TimeoutError'?'生成超时，原图未改动。':e.message;
    }finally{working.value=false}
  }
  function accept(){
    if(!choices.value.length||!preview.value.plan)return;
    try{
      unchanged();
      const plan=plain(preview.value.plan);
      props.state.reset();
      for(const k of ['title','layers','nodes','filterBindings'])p[k]=plan[k];
      props.state.edit.value=false;
      props.state.message.value='已应用 '+choices.value.length+' 项修改。可撤销，'+(direct?'点击保存地图后生效。':'保存草稿后再发布。');
      emit("applied");close();
    }catch(e){error.value=e.message}
  }
  function choose(index,checked){
    selected.value=checked?[...selected.value,index]:selected.value.filter(i=>i!==index);showBase.value=false;
  }
  function compose(){
    return [
      h('p',text.value),
      !error.value?h('p',{role:'status'},working.value?'正在生成并核对修改建议…':'正在准备修改…'):null,
      h('footer',{class:'mx-ai-actions'},[
        h('small','只发送修改要求、页面结构及字段标签，不发送业务数据行。'),
        button(error.value?'返回修改':'停止生成',close)])];
  }
  function review(){
    const value=result.value;
    return [
      props.local?null:h('p',text.value),
      h('div',{class:'mx-ai-content'},[
        h('div',{class:'mx-ai-options'},[
          h('p','勾选需要的修改，即可预览效果。'),
          ...value.changes.map((item,index)=>h('label',{key:index},[
            h('input',{type:'checkbox',checked:selected.value.includes(index),onChange:e=>choose(index,e.target.checked)}),
            h('span',[h('strong',item.label),h('small',item.detail)])])),
          button(showBase.value?'查看修改后':'查看原图',()=>showBase.value=!showBase.value,!choices.value.length),
          h('p',[h('small','只预览当前已读取的数据。依赖新增组件的修改需一并勾选。应用后会清除临时筛选。'+(direct?'保存地图会更新当前入口。':'保存草稿后须另行发布。'))]),
          props.local?null:h('details',[h('summary','生成信息'),h('small',[value.model,' · ',value.promptVersion,' · ',value.durationMs+' ms',h('br'),value.traceId])])]),
        h('div',{class:'mx-ai-preview'},preview.value.error?h('p',{role:'alert'},preview.value.error):
          slots.preview?.({plan:showBase.value?base:preview.value.plan,key:showBase.value?'base':selected.value.join('-')}))]),
      h('footer',{class:'mx-ai-actions'},[h('small','已选 '+choices.value.length+' / '+value.changes.length+' 项'),
        button('放弃建议',close),button('应用所选修改',accept,!choices.value.length||!!preview.value.error||showBase.value,true)])];
  }
  return ()=>h('dialog',{ref:dialog,class:['mx-ai',{'mx-wide':!!result.value}],'aria-label':'AI 修改',onCancel:close},[
    h('style',css),h('h2',result.value?'核对修改建议':'AI 修改'),error.value?h('p',{role:'alert'},error.value):null,
    ...(result.value?review():compose())]);
}});
