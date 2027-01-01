import {h,ref,shallowRef} from 'vue';
import {sourceChoices} from './source-catalogue.mjs';
import {describe,suggest} from '../../portable/new-map.mjs';
import {detectFields} from '../../src/multi/scene-fields.mjs';
import {loadSources} from './scene-runtime.mjs';
import {hydrate,grant,shared} from './scene-asset.mjs';

const button=(text,onClick)=>h('button',{type:'button',onClick},text);
const select=(title,value,options,update)=>h('label',[title,h('select',{value,onChange:e=>update(e.target.value)},
  [h('option',{value:''},'请选择'),...options.map(([k,v])=>h('option',{value:k},v))])]);
export function mapping(api,run,show){
  const options=shallowRef([]),columns=shallowRef([]),draft=ref(),mode=ref('samples');
  function choose(type){
    draft.value=null;
    if(!type)return;
    run('读取本体字段…',async()=>{
      const {attrs}=await describe(api,type);
      columns.value=attrs.map(a=>[a.name,a.name+' · '+(a.attrDesc||a.name)]);
      const fields=detectFields(Object.fromEntries(attrs.map(a=>[a.name,a.attrDesc])));
      mode.value=fields.atsec&&!fields.samples?'events':'samples';
      draft.value={type,x:suggest(attrs,'x'),y:suggest(attrs,'y'),fields};
    });
  }
  const names={samples:'轨迹采样列',title:'事件标题',atsec:'演示秒',whenlabel:'报道时间',detail:'事件说明',source:'资料来源',url:'来源链接',camera:'镜头数组',illustrations:'示意对象',duration:'时长秒',freeze:'冻结秒',stats:'统计数组'};
  function apply(){
    run('按映射读取数据…',async signal=>{
      const {type,x,y,fields}=draft.value;
      if(!x||!y||x===y)throw Error('请分别指定经度和纬度。');
      const selected=Object.fromEntries(Object.entries(fields).filter(([k,v])=>v&&(mode.value==='samples')===(k==='samples')));
      const result=await hydrate(api,{type,x,y,fields:selected});
      signal.throwIfAborted();
      show(result);
    });
  }
  return ()=>h('details',{onToggle:e=>{
    if(e.target.open&&!options.value.length)run('读取目录…',async()=>{options.value=(await sourceChoices(api)).map(c=>[c.id,c.name])});
  }},[h('summary','从本体创建 · 字段映射'),
    select('数据来源',draft.value?.type??'',options.value,choose),
    draft.value&&h('div',{class:'sc-row'},[
      select('场景类型',mode.value,[['samples','轨迹采样'],['events','事件记录']],v=>{if(v)mode.value=v}),
      ...['x','y'].map(k=>select(k==='x'?'经度':'纬度',draft.value[k]??'',columns.value,v=>draft.value[k]=v)),
      ...Object.entries(names).filter(([k])=>(k==='samples')===(mode.value==='samples')).map(([k,label])=>
        select(label,draft.value.fields[k]??'',columns.value,v=>draft.value.fields[k]=v)),
      button('按映射生成',apply)
    ])]);
}

export function sharingControls(api,files,run,active,index,preview){
  const access=shallowRef(),code=ref('');
  async function issue(){
    if(access.value)await revoke();
    access.value=await grant(files,active.value.versions[index.value]);
  }
  async function revoke(){
    await files.revokeResourceAccess(access.value.id);
    access.value=null;
  }
  function receive(){
    run('核验共享版本…',async signal=>{
      const entry=await shared(code.value.trim(),signal);
      const scene=await loadSources(api,[entry.binding,...entry.extra??[]],false);
      signal.throwIfAborted();
      preview(scene,entry.config);
      code.value='';
    });
  }
  return ()=>h('details',[
    h('summary','分享授权 · 只读'),
    h('p','授权码持有者可读取该版本配置与备注。播放另需本体权限。关闭工作区或到期后可能失效。'),
    active.value?.version===2&&button('授权当前版本',()=>run('创建授权…',issue)),
    access.value&&h('div',{class:'sc-row'},[
      h('small','截止 '+new Date(access.value.expires).toLocaleString()),
      button('复制授权码',()=>run('复制中…',()=>navigator.clipboard.writeText(access.value.code))),
      button('撤销授权',()=>run('撤销中…',revoke))]),
    h('input',{type:'password',autocomplete:'off',placeholder:'粘贴场景授权码',value:code.value,onInput:e=>code.value=e.target.value}),
    button('查看共享场景',receive)
  ]);
}
