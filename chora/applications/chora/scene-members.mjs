import {h,ref,shallowRef} from 'vue';
import {acl} from './scene-runtime.mjs';
export function accessPanel(active,index,run,open){
  const directory=shallowRef(),kind=ref('user'),target=ref('');
  const reload=async()=>{directory.value=await acl('list')};
  const button=(name,operation,disabled=false)=>h('button',{disabled,onClick:()=>run('核验授权…',operation)},name);
  return ()=>h('details',{onToggle:e=>{if(e.target.open)run('核验授权…',reload)}},[
    h('summary','长期授权与收到的场景'),
    directory.value&&h('div',[
      h('small','候选来自当前域已访问授权服务的成员和角色。只读授权固定到所选版本，接收方按自己的本体权限读取。'),
      active.value?.version===2&&h('div',{class:'sc-row'},[
        h('select',{'aria-label':'授权方式',value:kind.value,onChange:e=>{kind.value=e.target.value;target.value=''}},
          [h('option',{value:'user'},'按用户'),h('option',{value:'role'},'按角色名称')]),
        h('select',{'aria-label':'授权对象',value:target.value,onChange:e=>target.value=e.target.value},[
          h('option',{value:''},'选择授权对象'),...(kind.value==='user'?directory.value.users:directory.value.roles.map(s=>[s,s])).map(([id,name])=>h('option',{value:id},name))]),
        button('授予长期查看',async()=>{await acl('grant',{kind:kind.value,target:target.value,path:active.value.path,index:index.value});await reload()},!target.value)]),
      ...directory.value.grants.map(g=>h('div',{class:'sc-row'},[
        h('small',g.label+' V'+g.version+' · '+(g.kind==='user'?directory.value.users.find(([id])=>id===g.target)?.[1]??g.target:g.target)),
        button('撤销长期授权',async()=>{await acl('revoke',{id:g.id});await reload()})])),
      h('h3','收到的场景'),
      ...directory.value.inbox.map(g=>button(g.label+' V'+g.version,()=>open(g.id))),
      !directory.value.inbox.length&&h('small','暂无收到的场景'),button('重新核验',reload)
    ])
  ]);
}
