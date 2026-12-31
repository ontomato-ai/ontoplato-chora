import {reachSource} from './reach.mjs';
import {ReachAnalysis} from './reach-view.mjs';
import {choraComponent} from '../../package/dist/chora.mjs';
import {defineComponent,h,provide,ref,onMounted,onBeforeUnmount,computed,watch} from 'vue';
import {createState,contextKey} from './state.mjs';
import {emptyPlan,relationErrors,checkPlan,plain} from './model.mjs';
import {definition} from './data.mjs';
import {projectEditor,historyFor} from './project.mjs';
import {draftTools} from './workspace.mjs';
import {dashboard} from './layout.mjs';
import {VersionsDialog} from './versions.mjs';
import {ChangeBar,MoreActions} from './change-bar.mjs';
import {toolLabel} from './tool-icons.mjs';
import {ChoraFilterControl,button} from './editor.mjs';
import {infoStyles} from '../info-card.mjs';
import {request,sameConfig} from '../spatial-assets.mjs';
import {AnalysisPanel} from '../analysis/panel.mjs';
import {css,layoutCss} from './page-style.mjs';

export const bindings=p=>Object.fromEntries(p.sources.filter(s=>s.kind==='ontology').map(s=>[s.id,{
  source:{type:{kind:'PlatformObjectType',id:'platform:ObjectType'}},read:'instances',params:{className:{literal:s.type}}}]));
function projectionConfig(config,plan){
  const next={...config,definition:JSON.stringify(plan)};
  if(config.mapping){
    const source=plan.sources.find(s=>s.id==='records');
    const layer=plan.layers.find(l=>l.source==='records'&&l.type==='Point');
    if(source?.workflow)next.workflow=source.workflow;
    else if(source&&layer)next.mapping={longitude:source.x,latitude:source.y,label:layer.label==='$row'?'':layer.label,
      category:layer.category??'',time:source.time??''};
    else {delete next.mapping;delete next.workflow}
  }
  return next;
}
function persistence(state,member,projection,direct){
  const path=member?.projection.id&&'/api/product-projections/'+encodeURIComponent(member.projection.id);
  let revision=member?.projection.revision,saving=false;
  return async()=>{
    if(saving)return;
    saving=true;
    try{
      for(const m of state.p.maps)Object.assign(m,state.runtime.get(m.id)?.camera());
      const plan=state.snapshot&&state.p.sources.every(a=>a.kind==='snapshot')?checkPlan(plain(state.p)):definition(state.p);
      if(plan.sources.some(s=>s.kind==='member'))throw Error('插槽型图层请在面板编辑器中保存');
      const issues=relationErrors(plan,state.data.value);
      if(issues.length)throw Error(issues.join('，'));
      if(state.snapshot){
        if(window.parent!==window){
          window.parent.postMessage({kind:'chora-draft',plan},'*');
          if(!direct)state.message.value='配置已送至预览工具栏，请点击保存草稿';
        }else{
          const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
          a.href=url;a.download='地图配置.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
          state.message.value='已导出地图配置';
        }
        return;
      }
      if(!path)throw Error('此页面缺少可写投影');
      const {projection:current}=await request(path);
      if(choraComponent(current.componentId)!==(state.adapters.componentId??'chora:ChoraMap')||(revision!=null&&revision!==current.revision)||
        (revision==null&&current.config.definition!==member.projection.config.definition))throw Error('已有更新，请刷新后再保存');
      const {name,visibility,description,componentId,inputs,outputs,operations,config}=current;
      const ports=bindings(plan);
      const data=state.adapters.preserveBindings?.(current,ports)??ports;
      const saved=await request(path,'PUT',{revision:current.revision,name,visibility,description,componentId:choraComponent(componentId),inputs,outputs,operations,
        config:projectionConfig(config,plan),data});
      const {projection:read}=await request(path);
      if(!sameConfig(JSON.parse(read.config.definition),plan)||saved.projection.revision!==read.revision)throw Error('版本回读不一致，请重新打开');
      revision=read.revision;
      if(projection){projection.head.value=revision;projection.baseline.value=JSON.stringify(plan)}
      state.message.value='已保存 · 版本 '+revision;
    }catch(e){state.message.value='保存失败 · '+e.message}finally{saving=false}
  };
}
export const Composer=defineComponent({props:['plan','snapshot','member','reader','adapters','workspace','previewEditing'],setup(props,{slots}){
  const initial=props.plan??emptyPlan();
  let s;
  try{s=createState(initial,props.snapshot,props.adapters,props.reader)}catch(e){return ()=>h('p',{role:'alert'},'配置无效 · '+e.message)}
  const {p,edit,message}=s;
  provide(contextKey,s);
  // Local snapshot playback owns its clock. Never replace a member or project reader.
  if(slots.globeReplay&&props.adapters?.externalRefresh&&!props.member&&!props.workspace&&
    !p.spatialProject&&p.sources.length&&p.sources.every(source=>source.kind==='snapshot')){
    onBeforeUnmount(s.dispose);
    return ()=>slots.globeReplay();
  }
  const order=ref(null),analysis=ref(false);
  provide('analysisOpenObject',(type,id)=>{
    if(!type||!id)return;
    if(s.snapshot&&window.parent!==window)parent.postMessage({kind:'analysis-open-object',objectType:type,objectId:String(id)},'*');
    else if(!s.adapters.openObject?.(type,id))order.value={type,id};
  });
  const managed=!!p.spatialProject;
  const editor=typeof CHORA_INDEPENDENT!=='undefined'&&CHORA_INDEPENDENT?null:managed?projectEditor(s,props.member):null;
  const workspace=props.workspace;
  const published=workspace&&!workspace.session.value;
  const record=workspace?.session.value?.saved??workspace?.session.value?.original??props.member?.projection;
  s.presentation=!!published||s.adapters.readOnly||!s.snapshot&&!!record&&record.editable!==true;
  if(s.presentation)edit.value=!!s.adapters.layoutPreview;
  const projection=!s.presentation&&!managed&&!s.snapshot&&record?.id&&Number.isInteger(record.revision)&&record.editable===true&&
    choraComponent(record.componentId)==='chora:ChoraMap'&&p.sources.length&&p.sources.every(a=>a.kind==='ontology'&&a.display?.labels)?
    {projectionId:record.id,head:ref(record.revision),baseline:ref(JSON.stringify(p)),history:historyFor(s)}:null;
  const assistant=editor??projection;
  const history=assistant?.history;
  if(projection)onBeforeUnmount(projection.history.stop);
  const draft=draftTools(workspace,s,projection);
  const direct=s.snapshot&&window.parent!==window&&p.sources.length>0&&p.sources.every(a=>a.kind==='ontology'&&a.display?.labels);
  const save=draft?.save??(managed?editor?.save:persistence(s,props.member,projection,direct));
  if(direct){
    const readPlan=event=>{
      if(event.source===window.parent&&event.data?.kind==='chora-read-plan'&&canEdit()&&!busy.value)void save();
    };
    onMounted(()=>window.addEventListener('message',readPlan));
    onBeforeUnmount(()=>window.removeEventListener('message',readPlan));
  }
  if(editor){
    onMounted(editor.open);onBeforeUnmount(editor.close);
  }
  const hosted=!!s.snapshot&&props.previewEditing!==undefined;
  const canEdit=()=>!s.presentation&&(!hosted||props.previewEditing)&&(!managed||!!editor?.head.value);
  if(s.snapshot&&canEdit()&&s.adapters.openInEditor)edit.value=true;
  const revising=ref(false);
  if(hosted)watch(()=>props.previewEditing,enabled=>{
    s.previewing=!enabled;
    if(!enabled){edit.value=false;revising.value=false;analysis.value=false}
  },{immediate:true});
  function unavailable(){
    if(!assistant)return '';
    if(editor?.blocked.value||editor?.saving.value)return '请先核对草稿版本，等待保存完成。';
    if(editor?.dirty.value||projection&&JSON.stringify(p)!==projection.baseline.value)return '请先保存更改或撤销后再使用 AI 修改。';
    if(busy.value||Object.keys(s.errors).length||p.sources.some(a=>!s.rows[a.id]))return '请先完成数据读取，再使用 AI 修改。';
    return '';
  }
  const previewRows=async source=>{
    if(s.errors[source.id]||!s.rows[source.id])throw Error('当前数据不可用，请刷新原页面。');
    return s.rows[source.id];
  };
  function toggleRequest(){revising.value=!revising.value;if(revising.value)edit.value=false}
  function toggleManual(){edit.value=!edit.value;revising.value=false}
  function viewActions(){
    return [hosted||s.adapters.externalRefresh?null:button('刷新数据',reload,{disabled:busy.value}),
      !s.snapshot&&(document.fullscreenEnabled||s.adapters.studio)?button(full.value||expanded.value?'退出全屏':'全屏',toggleFull):null];
  }
  const analysisAllowed=computed(()=>!s.readOnly&&edit.value&&(!hosted||canEdit())&&(s.adapters.allowAnalysis?.()??true));
  watch(analysisAllowed,allowed=>{if(!allowed)analysis.value=false});
  function analysisButton(){
    return analysisAllowed.value&&p.sources.some(a=>a.key)?
      button('高级分析',()=>analysis.value=true,{'aria-haspopup':'dialog',disabled:busy.value}):null;
  }
  function moreActions(){
    return h(MoreActions,null,{default:()=>[
      ...viewActions(),
      button('核对版本',editor.review,{'aria-haspopup':'dialog',disabled:editor.checking.value||editor.saving.value}),
      button('复制为新应用',()=>editor.beginCopy(),{disabled:editor.blocked.value||editor.dirty.value||editor.saving.value,
        title:editor.dirty.value?'请先保存当前更改':'从当前草稿创建私有副本'}),
      slots.sharing?.()
    ]});
  }
  const root=ref(null),full=ref(false),expanded=ref(false);
  function exitExpanded(event){
    if(event.key==='Escape'&&expanded.value&&!event.defaultPrevented&&!root.value?.querySelector('dialog[open]'))expanded.value=false;
  }
  watch(expanded,on=>{
    if(on)document.addEventListener('keydown',exitExpanded);
    else document.removeEventListener('keydown',exitExpanded);
  });
  onBeforeUnmount(()=>document.removeEventListener('keydown',exitExpanded));
  const fullscreenChanged=()=>{full.value=document.fullscreenElement===root.value};
  async function toggleFull(){
    if(expanded.value){expanded.value=false;return}
    try{
      if(full.value)await document.exitFullscreen();
      else await root.value.requestFullscreen();
    }catch{
      if(s.adapters.studio&&!document.fullscreenElement)expanded.value=true;
      else message.value='当前窗口无法全屏，请在独立窗口打开地图';
    }
  }
  onMounted(()=>document.addEventListener('fullscreenchange',fullscreenChanged));
  onBeforeUnmount(()=>document.removeEventListener('fullscreenchange',fullscreenChanged));
  const reload=()=>{
    order.value=null;
    return s.reload(props.reader);
  };
  const busy=computed(()=>Object.values(s.loading).some(Boolean));
  function dataStatus(){
    const failures=p.sources.filter(a=>s.errors[a.id]);
    if(busy.value)return h('div',{class:'mx-row',role:'status'},[
      '正在读取授权数据…',managed?button('停止读取',s.cancel):null]);
    if(!managed)return failures.map(a=>h('p',{role:'alert'},[
      a.name+' · '+s.errors[a.id],button('重试',()=>s.load(a,props.reader))]));
    if(!failures.length)return null;
    const stopped=s.cancelled.value;
    return h('section',{class:'mx-read-notice',role:stopped?'status':'alert'},[
      h('div',[
        h('strong',stopped?'已停止读取，旧数据已清除。':failures.length===p.sources.length?
          '未能读取应用数据':'部分来源不可用，仅显示本次读取成功的数据。'),
        ...(stopped?[]:failures.map(a=>h('p',{key:a.id},[h('b',a.name||a.id),' · '+s.errors[a.id]])))]),
      button('重新读取全部来源',reload)]);
  }
  onMounted(reload);onBeforeUnmount(s.dispose);
  function blank(){
    if(!confirm('新建空白布局？当前未保存的编辑会被替换，已保存版本保持不变。'))return;
    s.reset();delete p.controls;delete p.panels;Object.assign(p,emptyPlan(p.title));edit.value=true;s.tab.value='数据';message.value='';
  }
  const basic=ref(false);
  function surface(){
    const source=reachSource(p);
    if(!source||s.edit.value||(s.adapters.captureMap&&!s.adapters.captureReach)||s.adapters.layoutPreview)return dashboard(s,slots.inspector);
    return [h('div',{class:'rx-modebar'},[
      h('div',{class:'rx-seg',role:'group','aria-label':'视图切换'},[
        button('覆盖分析',()=>{basic.value=false},{'aria-pressed':!basic.value}),
        button('基础图表',()=>{basic.value=true},{'aria-pressed':basic.value})
      ]),
      h('small',{class:'rx-hint'},'选择 1–2 个起点 · 点选数字查明细')
    ]),...basic.value?dashboard(s,slots.inspector):[h(ReachAnalysis,{state:s})]];
  }
  return ()=>h('section',{class:['mx',{'ce-expanded':expanded.value}],lang:'zh-CN',ref:root},[
    expanded.value?h('div',{class:'ce-exit'},[h('small','窗口内放大 · 按 Esc 退出'),button('退出全屏',toggleFull)]):null,
    h('style',css+layoutCss+infoStyles),s.snapshot?null:h('link',{rel:'stylesheet',href:new URL('./site/libre.css',import.meta.url).href}),
    slots.default?.(),
    h('header',{class:'mx-head'},[
      edit.value?h('input',{value:p.title,'aria-label':'地图标题',onChange:e=>p.title=e.target.value}):h('h2',p.title),
      draft?h('small',{'data-workspace':'draft'},draft.dirty.value?'编辑工作区 · 尚未保存':draft.stored.value?'编辑工作区 · 已保存草稿':'编辑工作区 · 基于正式版本'):
      managed?h('small',editor?.head.value?
        (editor.dirty.value?'有未保存的更改':'草稿 · '+editor.head.value.slice(0,7)):'按当前权限读取'):
      props.member?.projection?.revision!=null?h('small',{'data-map-revision':projection?.head.value??props.member.projection.revision},
        '已保存 · 版本 '+(projection?.head.value??props.member.projection.revision)):null,
      p.schemeComparison?h('div',{class:'mx-comparison-mode',role:'group','aria-label':'查看方式'},[
        button('同步查看',()=>s.comparisonMode(true),{'aria-pressed':p.schemeComparison.sync}),
        button('独立查看',()=>s.comparisonMode(false),{'aria-pressed':!p.schemeComparison.sync})
      ]):null,
      p.controls?(s.filters.size&&!p.controls.some(c=>c.component==='ChoraFilterControl')?button('重置筛选',s.reset):null):h(ChoraFilterControl),
      slots.authorTools?slots.authorTools({state:s,tools:{
        view:viewActions(),analysis:analysisButton(),toggleManual,toggleRequest,revising:revising.value
      }}):[
      editor?.head.value?null:viewActions(),
      analysisButton(),
      published&&workspace.allowed?button(workspace.opening.value?'核对权限中…':'进入编辑',workspace.enter,{disabled:workspace.opening.value||busy.value}):null,
      published&&workspace.notice.value?h('span',{role:'alert'},workspace.notice.value):null,
      draft?button('返回正式应用',draft.leave,{disabled:draft.pending.value}):null,
      canEdit()?button(assistant?toolLabel('ai','AI 修改'):'快捷修改',toggleRequest,
        {'aria-expanded':revising.value,class:assistant?'mx-primary mx-ai-toggle':null}):null,
      canEdit()?button(edit.value?'完成编辑':assistant?'手动编辑':'编辑地图',toggleManual):null,
      history&&(edit.value||history.canForward.value||history.canBack.value)?button('撤销',()=>{history.back();message.value='已撤销上一步修改。'},{disabled:!history.canBack.value||editor?.saving.value}):null,
      history&&(edit.value||history.canForward.value||history.canBack.value)?button('重做',()=>{history.forward();message.value='已重做上一步修改。'},{disabled:!history.canForward.value||editor?.saving.value}):null,
      edit.value&&!draft&&!managed&&!s.snapshot&&!s.adapters.fixedBindings?button('新建布局',blank):null,
      typeof CHORA_INDEPENDENT!=='undefined'&&CHORA_INDEPENDENT?null:
        edit.value&&!managed&&!s.adapters.fixedBindings&&props.member?h('a',{href:new URL('./site/spatial.html',import.meta.url).href,target:'_blank',rel:'noopener'},'从空间分析模板新建'):null,
      canEdit()&&!direct?button(draft||managed?(draft?.pending.value||editor?.saving.value?'保存中…':'保存草稿'):s.snapshot?'保存配置':'保存地图',save,
        {class:draft||assistant?'':'mx-primary',disabled:busy.value||!!draft&&(draft.pending.value||!draft.dirty.value||!!Object.keys(s.errors).length)||
          !!editor&&(editor.blocked.value||editor.saving.value||!editor.dirty.value)}):null,
      draft?button('发布更新',draft.publish,{class:'mx-primary',disabled:busy.value||draft.pending.value||draft.dirty.value||
        !draft.stored.value||!!Object.keys(s.errors).length}):null,
      editor?.head.value?moreActions():null]]),
    analysis.value?h(AnalysisPanel,{state:s,onClose:()=>analysis.value=false}):null,
    editor?.head.value?slots.shareDialog?.():null,
    canEdit()&&revising.value?h(ChangeBar,{state:s,editor:assistant,draft:!!draft,blocked:unavailable(),busy:busy.value,
      onClose:()=>revising.value=false},
      {preview:({plan,key})=>h(Composer,{key,plan,reader:previewRows,adapters:{readOnly:true}})}):null,
    editor?.reviewing.value?h(VersionsDialog,{editor,plan:p}):null,
    editor?.blocked.value&&!editor.checking.value&&!editor.reviewing.value?h('p',{role:'alert'},
      '本地修改仍保留在此页。请先核对版本，避免覆盖其他更改。'):null,
    editor&&!editor.recovering.value&&editor.copyName.value!==null?h('form',{class:'mx-copy',onSubmit:e=>{e.preventDefault();void editor.duplicate()}},[
      h('label',['副本名称',h('input',{autofocus:true,required:true,maxlength:200,value:editor.copyName.value,
        onInput:e=>editor.copyName.value=e.target.value,disabled:editor.saving.value})]),
      h('small','复制已保存的地图、图表和本体绑定。新应用保持私有，不继承访问授权和发布记录。'),
      button('取消',()=>editor.copyName.value=null,{disabled:editor.saving.value,type:'button'}),
      h('button',{type:'submit',class:'mx-primary',disabled:editor.saving.value||!editor.copyName.value.trim()||editor.dirty.value},
        editor.saving.value?'正在创建…':'创建副本')]):null,
    p.sources.some(a=>s.snapshot?.[a.id]?.truncation)?h('p',{role:'status'},'结果已截断，仅统计本次返回的记录。'):null,
    dataStatus(),
    message.value?h('p',{role:'status',class:'mx-message'},[message.value,button('×',()=>message.value='')]):null,
    ...relationErrors(p,s.data.value).map(text=>h('p',{role:'alert'},text)),
    ...surface(),
    order.value?h('div',{class:'mx-detail',role:'dialog'},[
      button('返回地图',()=>order.value=null),h('strong',String(order.value.id)),
      s.snapshot?h('p','请在工作台打开关联对象'):h('iframe',{title:'关联对象',src:'/#/browser/views?selected='+encodeURIComponent(order.value.type+'~'+order.value.id)})]):null
  ]);
}});
