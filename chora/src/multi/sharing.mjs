import {computed,defineComponent,h,onBeforeUnmount,onMounted,ref} from 'vue';
import {request} from '../spatial-assets.mjs';

const styles=`
.mx-share{width:min(510px,94vw);max-height:88dvh;overflow:auto;margin:auto;padding:22px;color:var(--ink);background:white;border:1px solid var(--line);border-radius:12px;box-shadow:0 18px 70px #152e4933}
.mx-share::backdrop{background:#10283d61}
.mx-share section,.mx-share footer,.mx-share .mx-permissions{border-top:1px solid var(--line);padding-top:14px;margin-top:14px}
.mx-share footer,.mx-share header,.mx-share .mx-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.mx-share .mx-actions{margin:10px 0}
.mx-share a{color:var(--blue);font-weight:600;text-decoration:underline;text-underline-offset:3px}
.mx-share label{display:block;font-weight:600;margin:10px 0 6px}
.mx-share select,.mx-share input[readonly]{display:block;width:100%;max-width:100%;min-width:0}
.mx-share small{display:block;overflow-wrap:anywhere}
.mx-share footer{justify-content:flex-end}
.mx-share .mx-checked{background:#e6f7f2;color:#126449}
.mx-share .mx-pending{background:#fff5de;color:#805200}
.mx-share .mx-result{padding:10px 12px;margin:10px 0;border-radius:6px}
.mx-share .mx-accept{font-weight:400;line-height:1.7}
.mx-share .mx-accept input{vertical-align:middle;margin:0 6px 0 0}
.mx-share .mx-checklist{display:grid;grid-template-columns:1fr auto;gap:6px 12px;margin:8px 0}
.mx-share .mx-checklist dt,.mx-share .mx-checklist dd{margin:0}
.mx-share .mx-checklist dd{font-weight:600}
`;
export function sharingLink(project,release,location){
  const path='/applications/'+project+'/map';
  if(release.appId!==project||release.path!==path||!Number.isInteger(release.revision)||release.revision<1)
    throw Error('无法核对应用版本');
  const hash=release.standalone??'#'+path;
  if(hash!=='#'+path&&hash!=='#'+path+'?standalone=1')throw Error('无法核对正式页地址');
  return location.origin+location.pathname+hash;
}
const btn=(name,fn,disabled=false,primary=false)=>h('button',{type:'button',class:primary?'mx-primary':'',onClick:fn,disabled},name);
const select=(label,value,options,change,disabled)=>h('label',[label,h('select',{
  'aria-label':label,value,disabled,onChange:e=>change(e.target.value)
},options.map(([id,text])=>h('option',{value:id,key:id},text)))]);
export const SharingDialog=defineComponent({props:['project'],emits:['close'],setup(props,{emit}){
  const route='/api/app-builder/spatial/projects/'+encodeURIComponent(props.project)+'/sharing';
  const dialog=ref(null),context=ref(null),user=ref(''),policyId=ref(''),confirmed=ref(false);
  const result=ref(null),loading=ref(false),saving=ref(false),error=ref(''),notice=ref('');
  const selected=computed(()=>result.value?.policies.find(p=>p.policyId===policyId.value));
  const url=computed(()=>context.value?sharingLink(props.project,context.value,location):'');
  const busy=()=>loading.value||saving.value;
  let closed=false;
  function reset(){
    error.value=notice.value=policyId.value='';confirmed.value=false;result.value=null;
  }
  function failure(e){
    if(e.code==='SPATIAL_NOT_RELEASED')return '还没有正式版本。先保存草稿，在应用构建右上角点击「发布」，发布成功后回到这里开通访问。';
    if(e.status===403)return '当前账号无权检查成员或管理该应用，请联系域管理员。';
    if(e.status===409)return '正式版本或授权范围发生变化，请重新检查。';
    return '暂时无法核实访问权限，请稍后重试。';
  }
  async function directory(page=1,previous=''){
    if(busy())return;
    reset();context.value=null;loading.value=true;
    try{
      const data=await request(route+'?page='+page);
      sharingLink(props.project,data,location);
      context.value=data;
      user.value=data.members.find(m=>m.id===previous)?.id??data.members.find(m=>m.id===data.me)?.id??data.members[0]?.id??'';
    }catch(e){error.value=failure(e)}finally{loading.value=false}
    if(!closed&&context.value&&user.value)await inspect(user.value);
  }
  function acceptReview(data){
    if(data.release){
      sharingLink(props.project,data.release,location);
      if(context.value.version!==data.release.version)notice.value='正式版本已变化，请重新核对授权范围。';
      context.value={...context.value,...data.release};
    }
    result.value=data;
  }
  async function inspect(id){
    if(busy())return;
    reset();user.value=id;loading.value=true;
    try{acceptReview(await request(route+'/review','POST',{subjectId:id}))}
    catch(e){context.value=null;error.value=failure(e)}finally{loading.value=false}
  }
  async function apply(){
    if(!selected.value||!confirmed.value||busy())return;
    saving.value=true;error.value='';
    const payload={subjectId:user.value,policyId:policyId.value,confirmation:selected.value.confirmation,confirmed:true};
    try{
      acceptReview(await request(route,'POST',payload));
      if(!result.value.allowed)error.value='提交后仍缺少访问权限，请在权限管理中核对。';
      else notice.value='已重新核实入口和页面使用权限。'+notice.value;
    }catch(e){
      result.value=context.value=null;error.value=failure(e)+' 请重新检查生效状态。';
    }finally{saving.value=false;confirmed.value=false;policyId.value=''}
  }
  async function copy(){
    try{await navigator.clipboard.writeText(url.value);notice.value='已复制正式页链接。'}
    catch{notice.value='无法访问剪贴板，请选中链接手动复制。'}
  }
  function policyForm(data){
    if(!data.canManage||!data.permitted||!data.policies.length)
      return h('p','当前没有可用的授权策略。请管理员核对成员、角色及该入口依赖。');
    const choices=data.policies.map(p=>[p.policyId,p.label+' · 影响 '+p.memberIds.length+' 人']);
    const target=selected.value;
    const needs=[...data.grant.entryIds.map(()=>'进入应用'),...data.grant.acceptedObjects.map(o=>o.kind==='PANEL'?'使用面板':'使用投影')];
    return h('div',{class:'mx-permissions'},[
      select('授权策略',policyId.value,[['','请选择并核对影响范围'],...choices],id=>{policyId.value=id;confirmed.value=false},busy()),
      target?h('div',[
        h('p','新增权限 · '+needs.join('、')),
        h('small','角色 · '+target.roleNames.join('、')),
        h('small','当前影响 '+target.memberIds.length+' 人 · '+target.memberNames.join('、')),
        h('label',{class:'mx-accept'},[h('input',{type:'checkbox',checked:confirmed.value,disabled:busy(),
          onChange:e=>confirmed.value=e.target.checked}),'我确认按上述策略开通正式应用，权限随角色成员变化。']),
        btn(saving.value?'正在核对并开通…':'确认开通访问',apply,!confirmed.value||busy(),true)
      ]):null
    ]);
  }
  function review(data){
    const d=result.value;
    const options=data.members.map(m=>[m.id,(m.name===m.account?m.name:m.name+' · '+m.account)+(m.id===data.me?'（我）':'')]);
    return h('section',[
      options.length?select('检查成员',user.value,options,inspect,busy()):h('p','未找到可检查的成员。'),
      data.pages>1?h('div',{class:'mx-actions'},[btn('上一页',()=>directory(data.page-1),busy()||data.page<=1),
        h('small',data.page+' / '+data.pages),btn('下一页',()=>directory(data.page+1),busy()||data.page>=data.pages)]):null,
      d?h('div',{role:'status',class:['mx-result',d.allowed?'mx-checked':'mx-pending']},
        d.allowed?'可打开 · 入口及页面依赖已通过检查':d.entryAllowed?'暂不可用 · 缺少页面依赖权限':'无法进入 · 尚未开通此入口'):null,
      d?h('dl',{class:'mx-checklist'},[
        h('dt','应用入口'),h('dd',d.entryAllowed?'已开通':'未开通'),
        h('dt','页面依赖'),h('dd',d.grant.acceptedObjects.length?'缺少 '+d.grant.acceptedObjects.length+' 项':'已通过'),
        h('dt','本体数据与明细'),h('dd','按访问者权限读取')
      ]):null,
      h('small','复制链接不会授权。入口开通后，成员仍可能看不到部分设备、巡检或工单。请单独核对业务数据权限。'),
      d&&!d.allowed?policyForm(d):null
    ]);
  }
  onMounted(()=>{dialog.value.showModal();void directory()});
  onBeforeUnmount(()=>{closed=true});
  return ()=>h('dialog',{ref:dialog,class:'mx-share','aria-label':'访问与分享',onCancel:e=>{if(saving.value)e.preventDefault()},onClose:()=>emit('close')},[
    h('style',styles),h('header',[h('h2','访问与分享'),context.value?h('small','正式投影 · 修订 '+context.value.revision):null]),
    context.value&&!loading.value?h('section',[
      h('input',{readonly:true,'aria-label':'正式页链接',value:url.value,onClick:e=>e.target.select()}),
      h('div',{class:'mx-actions'},[btn('复制链接',copy),h('a',{href:url.value,target:'_blank',rel:'noopener'},'打开正式页 ↗')]),
      h('small',context.value.standalone?'链接打开独立应用，未发布的草稿修改不会显示。':'此应用未启用独立打开。链接将进入工作台内的正式页。')
    ]):null,
    context.value?review(context.value):null,
    loading.value?h('p',{role:'status'},'正在核对正式版本与成员权限…'):null,
    error.value?h('p',{role:'alert'},error.value):null,
    notice.value?h('p',{role:'status'},notice.value):null,
    h('footer',[btn('重新检查',()=>directory(context.value?.page??1,user.value),busy()),
      btn('关闭',()=>dialog.value.close(),saving.value)])
  ]);
}});
