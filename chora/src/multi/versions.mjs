import {defineComponent,h,onMounted,ref} from 'vue';
import {sameConfig} from '../spatial-assets.mjs';
import {compatibleScope} from './project.mjs';

const styles=`
.mx-versions{width:min(600px,94vw);max-height:90dvh;overflow:auto;padding:22px;margin:auto;background:white;color:var(--ink);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 70px #10283d38}
.mx-versions::backdrop{background:#10283d63}
.mx-versions header,.mx-versions footer,.mx-versions .mx-recovery{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
.mx-versions footer{border-top:1px solid var(--line);padding-top:14px;margin-top:16px;justify-content:flex-end}
.mx-versions .mx-comparison{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(205px,100%),1fr));gap:10px;margin:16px 0}
.mx-versions section{border:1px solid var(--line);padding:12px;border-radius:9px;overflow-wrap:anywhere}
.mx-versions section strong,.mx-versions section small{display:block}
.mx-versions section strong{font-size:15px;margin:6px 0}
.mx-versions .mx-release{margin:12px 0;padding:12px 14px;background:#e8f6f2;color:#17634f;border-radius:9px}
.mx-versions .mx-pending{background:#fff4db;color:#804d00}
.mx-versions .mx-neutral{background:#f0f5fc;color:#365774}
.mx-versions label,.mx-versions label input{display:block;width:100%;margin:6px 0}
.mx-versions .mx-recovery{padding-top:10px}
.mx-versions .mx-recovery small{display:block;width:100%}
`;
const btn=(text,onClick,disabled=false,primary=false)=>h('button',{type:'button',onClick,disabled,class:primary?'mx-primary':null},text);
const describe=(title,plan,tag)=>h('section',[
  h('small',title+' · '+tag),h('strong',plan.title),
  h('small',plan.maps.length+' 张地图　'+plan.layers.length+' 个图层　'+plan.nodes.length+' 个组件')]);
const groups={title:'标题',maps:'地图',layers:'图层',nodes:'图表和明细',panels:'布局',controls:'控件',
  links:'连线',filterBindings:'筛选联动',sources:'来源',relations:'关系'};
function release(data){
  if(data.status==='no-release')return h('p',{class:'mx-release mx-neutral'},'暂无发布记录。请先核对草稿，再通过应用构建发布。');
  if(data.status==='unconfirmed'&&!data.last&&data.registration)return h('div',{class:'mx-release mx-pending',role:'alert'},[
    h('strong','应用已登记，缺少首次发布记录'),
    h('p',data.registration.mapMatchesHead===true?
      '正式投影与服务器草稿一致。请在应用构建中选择原提交，按原名称和图标确认发布。系统会核对入口与全部内容，一致后只补记发布记录。':
      '正式投影与当前草稿不一致或无法读取。请先检查平台变更和原提交，暂勿重复发布。')]);
  if(data.status!=='verified')return h('p',{class:'mx-release mx-pending',role:'alert'},
    '无法确认正式投影与发布记录一致。请先检查平台变更和发布历史，避免重复发布。');
  const time=new Date(data.last.at).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
  return h('div',{class:'mx-release'},[h('strong','正式投影 · 修订 '+data.revision+'　'+data.last.commit.slice(0,7)),
    h('p',time+'（北京时间）'),
    h('p',data.head===data.last.commit?'服务器草稿与发布提交一致。':'当前草稿与正式版来自不同提交。')]);
}
export const VersionsDialog=defineComponent({props:['editor','plan'],setup(props){
  const dialog=ref(null),{editor,plan}=props;
  const close=()=>{
    if(editor.saving.value)return;
    editor.recovering.value=false;editor.copyName.value=null;
    dialog.value.close();editor.reviewing.value=false;
  };
  onMounted(()=>dialog.value.showModal());
  function recovery(){
    if(!editor.recovering.value)return btn('另存本地为私有副本',()=>editor.beginCopy(true),false,true);
    return h('form',{class:'mx-recovery',onSubmit:e=>{e.preventDefault();void editor.duplicate()}},[
      h('label',['副本名称',h('input',{required:true,maxlength:200,value:editor.copyName.value,disabled:editor.saving.value,
        onInput:e=>editor.copyName.value=e.target.value})]),
      h('small','副本将使用此名称作为页面标题，保留本地布局与本体绑定。原应用不变，副本不继承授权或发布记录。'),
      h('button',{class:'mx-primary',type:'submit',disabled:editor.saving.value||!editor.copyName.value?.trim()},
        editor.saving.value?'保存副本中…':'创建并打开副本')]);
  }
  function comparison(data){
    const state=editor.comparison.value;
    const differences=Object.entries(groups).filter(([k])=>!sameConfig(plan[k],data.definition[k])).map(([,v])=>v);
    const canCopy=compatibleScope(plan,data.definition);
    const note={matched:'本页内容与服务器草稿一致。',local:'当前更改仅保留在本页。返回后可保存草稿。',
      remote:'服务器草稿已更新。请重新打开以读取最新版本。',
      conflict:canCopy?'其他窗口已更新草稿。本地更改保留在本页，原应用未被覆盖。':'本体来源或关系已变化，不能直接覆盖或复制。请先核对来源。'};
    return [h('div',{class:'mx-comparison'},[
      describe('本页',plan,editor.dirty.value?'未保存':editor.head.value.slice(0,7)),
      describe('服务器草稿',data.definition,data.head.slice(0,7))]),
      differences.length?h('p','差异项　'+differences.join('、')):null,
      h('p',{role:state==='conflict'?'alert':'status'},note[state]),release(data),
      state==='conflict'&&canCopy?recovery():null];
  }
  return ()=>h('dialog',{class:'mx-versions',ref:dialog,'aria-label':'核对版本',onCancel:e=>{e.preventDefault();close()}},[
    h('style',styles),h('header',[h('h2','核对版本'),
      btn('重新核对',()=>{editor.recovering.value=false;editor.copyName.value=null;editor.review()},editor.checking.value||editor.saving.value)]),
    editor.checking.value?h('p',{role:'status'},'正在核对草稿、发布提交和正式投影…'):null,
    ...(editor.versions.value?comparison(editor.versions.value):[]),
    editor.problem.value?h('p',{role:'alert'},editor.problem.value):null,
    h('footer',[btn('返回编辑',close,editor.saving.value),
      ['conflict','remote'].includes(editor.comparison.value)?
        btn(editor.dirty.value?'放弃本地修改并重开':'重开最新草稿',editor.reopen,editor.saving.value):null])]);
}});
