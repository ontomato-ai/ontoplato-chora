import {choraComposition,choraPlan} from "./chora.mjs";
import {defineComponent,h,onBeforeUnmount,onMounted,ref} from 'vue';
import {liveView} from "./live.mjs";
import {linkedSnapshot} from "./linked-snapshot.mjs";
import {useMember} from '@ontomato/sdk/panel';

// Only the JSON declaration is read from the authenticated artifact. The
// executable shell comes from the installed package, confined to its own frame.
const validPath=/^\/api\/assistant\/sessions\/[a-zA-Z0-9_-]+\/artifacts\/[a-zA-Z0-9_-]+\/content$/;
async function digest(text){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
}
function snapshotEdit(plan,edited){
  if(!plan?.map||edited?.version!=='chora-map-v1'||JSON.stringify(plan.map.sources)!==JSON.stringify(edited.sources))
    throw Error('快照数据来源不可更改');
  const forbidden=/^(?:rows|datasets|script|html|__proto__|constructor|prototype|password|token|cookie|credentials|authorization|accessToken|apiKey|secret|data)$/i;
  const invalid=value=>value&&typeof value==='object'&&Object.entries(value).some(([k,v])=>forbidden.test(k)||invalid(v));
  if(invalid(edited))throw Error('配置不能包含数据行、脚本或凭据');
  return edited;
}
async function documentFor(plan,signal,config){
  const {path,sha256}=plan.source;
  if(!validPath.test(path)||plan.version!=='analysis-v1')throw Error('草稿引用无效，请重新保存');
  const response=await fetch(path,{signal,redirect:'error',headers:{tk:localStorage.getItem('data_agent_token')||''}});
  if(!response.ok)throw Error('无法读取原始会话，请检查权限和附件是否仍然存在（HTTP '+response.status+'）');
  const raw=(await response.text()).match(/<script\b[^>]*\bid="composition"[^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if(!raw||await digest(raw)!==sha256)throw Error('原始声明已变化，请重新预览后保存');
  const original=choraPlan(JSON.parse(raw));
  const definition=plan.map??{title:plan.title,locale:plan.locale,nodes:plan.nodes,links:plan.links,layout:plan.layout};
  if(plan.map&&!original.version){
    const converted=linkedSnapshot(original);
    if(!converted||JSON.stringify(plan.map)!==JSON.stringify(converted))throw Error('原附件无法按保存的关联关系重建地图');
  }else if(plan.map){
    if(original.version!=='chora-map-v1'||plan.map.version!==original.version||
        !original.sources.length||!original.sources.every(s=>s.kind==='snapshot')||
        JSON.stringify(plan.map.sources)!==JSON.stringify(original.sources))throw Error('快照来源与原始声明不一致');
  }else for(const k of Object.keys(definition)){
    if(JSON.stringify(definition[k])!==JSON.stringify(original[k]))throw Error('草稿与查询声明不一致，请从会话重新保存');
  }

  let view=definition;
  if(plan.map&&config?.definition){
    if(config.sourceSha256!==sha256)throw Error('当前投影已绑定其他附件，请核对版本');
    view=snapshotEdit(plan,choraPlan(JSON.parse(config.definition)));
  }
  return frameDocument({...view,datasets:original.datasets},signal);
}
async function frameDocument(view,signal){
  const shell=await fetch(new URL('./analysis-shell.html',import.meta.url),{signal,redirect:'error'});
  if(!shell.ok)throw Error('通用预览资源未安装，请检查组件版本');
  const script=JSON.stringify(choraPlan(view)).replaceAll('<','\\u003c');
  return (await shell.text()).replace('<!--analysis-data-->',()=>script);
}
export const AnalysisPage=defineComponent({name:'AnalysisPage',setup(){
  const member=useMember(),error=ref(''),src=ref(''),frame=ref(null),order=ref(null);
  const pending=ref(null),saving=ref(false),message=ref('');
  let controller,plan,revision=member.projection.revision,config=member.projection.config;
  const live=!!config?.liveAnalysis;
  async function save(){
    if(!pending.value||saving.value)return;
    saving.value=true;
    const route='/api/product-projections/'+encodeURIComponent(member.projection.id);
    async function projection(body){
      const res=await fetch(route,{method:body?'PUT':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{tk:localStorage.getItem('data_agent_token')||'','Content-Type':'application/json'},
        ...(body?{body:JSON.stringify(body)}:{})});
      if(res.status===409)throw Error('草稿已更新，请刷新后重新编辑');
      if(!res.ok)throw Error('无法读取或保存投影，请核对权限（HTTP '+res.status+'）');
      return (await res.json()).projection;
    }
    try{
      const definition=JSON.stringify(snapshotEdit(plan,pending.value));
      const current=await projection();
      const {name,visibility,description,componentId,inputs,outputs,operations,data}=current;
      if(!current.editable||visibility!=='private'||componentId!=='local-analysis-page:AnalysisPage')
        throw Error('只允许编辑有写入权限的私有快照草稿');
      if((revision!=null&&current.revision!==revision)||current.config.definition!==config?.definition)
        throw Error('草稿已更新，请刷新后重新编辑');
      const next={...current.config,definition,sourceSha256:plan.source.sha256};
      const receipt=await projection({name,visibility,description,componentId,inputs,outputs,operations,data,
        config:next,revision:current.revision});
      const fresh=await projection();
      if(fresh.revision!==receipt.revision||fresh.config.definition!==definition||fresh.config.sourceSha256!==plan.source.sha256)
        throw Error('保存版本不一致，请刷新核对');
      revision=fresh.revision;config=fresh.config;pending.value=null;
      message.value='已保存快照配置 · 版本 '+revision;
    }catch(e){message.value='保存失败 · '+e.message}finally{saving.value=false}
  }
  async function load(){
    controller?.abort();
    const current=controller=new AbortController();
    error.value='';src.value='';
    try{
      if(live){
        const signal=AbortSignal.any([current.signal,AbortSignal.timeout(30000)]);
        const result=await liveView(JSON.parse(config.liveAnalysis),signal);
        const html=await frameDocument(result.plan,signal);
        if(!current.signal.aborted){
          src.value=html;
          message.value=result.pending?'含待审核指标 · 审核通过后才能发布':'';
        }
        return;
      }
      plan=choraComposition(JSON.parse(member.inputs.value.composition));
      const document=await documentFor(plan,AbortSignal.any([current.signal,AbortSignal.timeout(30000)]),config);
      if(!current.signal.aborted)src.value=document;
    }catch(e){
      if(!current.signal.aborted)error.value=e.name==='TimeoutError'?'读取超时，请重试':e.message;
    }
  }
  function open(event){
    if(event.origin!=='null'||!frame.value||event.source!==frame.value.contentWindow)return;
    if(['chora-draft','carto-draft'].includes(event.data?.kind)&&plan?.map&&!saving.value){
      pending.value=null;
      try{
        pending.value=snapshotEdit(plan,event.data.plan);
        message.value='仅更新此草稿的地图配置，保留原附件';
      }catch(e){message.value=e.message}
      return;
    }
    if(event.data?.kind!=='analysis-open-object')return;
    const {objectType,objectId}=event.data;
    if(typeof objectType!=='string'||!/^[A-Za-z_][\w.:-]{0,127}$/.test(objectType)||typeof objectId!=='string'||!objectId.trim()||objectId.length>256||/[~\u0000-\u001f]/.test(objectId))return;
    order.value='/#/browser/views?selected='+encodeURIComponent(objectType+'~'+objectId);
  }
  onMounted(()=>{window.addEventListener('message',open);load()});
  onBeforeUnmount(()=>{controller?.abort();window.removeEventListener('message',open)});
  return ()=>h('section',{'aria-label':'分析草稿'},[
    h('small',live?'实时查询 · 按当前账号权限重算':'查询快照 · 由原会话授权读取'),
    src.value&&plan?.source&&member.projection.editable?h('button',{type:'button',style:'margin-left:12px',
      title:'使用原始查询创建，保留当前快照',onClick:()=>{
        const event=new CustomEvent('analysis-create-spatial',{detail:plan.source});
        window.dispatchEvent(event);
        if(!document.querySelector('dialog.spatial-create[open]'))message.value='请更新工作台后再创建实时应用';
      }},'从原查询创建实时应用'):null,
    !message.value&&config?.definition&&revision!=null?h('span',{role:'status',style:'margin:0 12px'},'已保存快照配置 · 版本 '+revision):null,
    message.value?h('span',{role:'status',style:'margin:0 12px'},message.value):null,
    pending.value?h('button',{type:'button',disabled:saving.value,onClick:save},saving.value?'正在保存…':'保存草稿更改'):null,
    error.value?h('p',{role:'alert'},[error.value,h('button',{onClick:load},'重试')]):
      src.value?h('iframe',{ref:frame,title:'组合分析',sandbox:'allow-scripts',referrerpolicy:'no-referrer',srcdoc:src.value,style:'width:100%;height:calc(100dvh - 94px);min-height:480px;border:none'}):
        h('p',{role:'status'},live?'正在按已核对的版本重算…':'正在读取原会话查询…'),
    order.value?h('dialog',{ref:el=>{if(el&&!el.open)el.showModal()},onClose:()=>order.value=null},[
      h('button',{onClick:()=>order.value=null},'返回预览'),h('iframe',{title:'关联对象',style:'display:block;width:85vw;height:75vh;border:none',src:order.value})]):null
  ]);
}});
