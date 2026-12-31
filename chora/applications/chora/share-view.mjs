import {inject,defineComponent,h,ref,shallowRef,onMounted} from 'vue';
import {sharing} from './sharing.mjs';
import {workspaceLocation} from './maps.mjs';

const btn=(label,onClick,disabled=false)=>h('button',{type:'button',onClick,disabled},label);
const choice=(name,value,items,change,disabled)=>h('label',[name,h('select',{'aria-label':name,value,disabled,onChange:e=>change(e.target.value)},
 items.map(([id,label])=>h('option',{value:id},label)))]);
const modes={view:'仅查看',analysis:'查看和分析',none:'撤销共享'};
const current=r=>r.analysis?'查看和分析':r.view?'仅查看':'未直接共享';
export const ShareDialog=defineComponent({
 props:['api','agent','mapKey','title'],emits:['close'],
 setup(props,{emit}){
   const service=sharing(props.api,workspaceLocation().app,props.agent,props.mapKey,inject('chora-installation',null));
   const dialog=ref(null),busy=ref(false),note=ref(''),error=ref(''),query=ref('');
   const recipients=ref([]),list=shallowRef(null),targets=shallowRef([]),checked=shallowRef(null);
   const organization=ref(''),kind=ref('members'),mode=ref('view');
   function reset(){checked.value=null;error.value='';note.value=''}
   async function execute(fn){
     if(busy.value)return;
     busy.value=true;error.value='';
     try{await fn()}catch(e){error.value=e.message+' 已完成项可能保留，请重新检查。';checked.value=null}
     finally{busy.value=false}
   }
   onMounted(()=>{
     dialog.value.focus();
     void execute(async()=>{list.value=await service.directory();recipients.value=await service.recipients(list.value)});
   });
   function select(item){
     reset();
     if(kind.value==='organizations'){
       organization.value=organization.value===item.id?'':item.id;
       targets.value=organization.value?list.value.members.filter(m=>item.ids.includes(m.id)):[];
     }else targets.value=targets.value.includes(item)?targets.value.filter(t=>t!==item):[...targets.value,item];
   }
   async function inspect(){
     const results=[];
     for(const target of targets.value)results.push({target,state:await service.review(target)});
     return results;
   }
   function preview(){
     reset();
     return execute(async()=>{checked.value=await inspect()});
   }
   function apply(){
     return execute(async()=>{
       const latest=await service.directory();
       if(kind.value==='all'||kind.value==='organizations'){
         const unit=latest.organizations.find(o=>o.id===organization.value);
         const ids=latest.members.filter(m=>kind.value==='all'||unit?.ids.includes(m.id)).map(m=>m.id);
         if(JSON.stringify(ids)!==JSON.stringify(targets.value.map(m=>m.id)))throw Error('成员名单已变化。');
       }
       const again=await inspect();
       if(latest.revision!==list.value.revision||JSON.stringify(again)!==JSON.stringify(checked.value))
         throw Error('地图或权限已变化，请关闭后重新打开。');
       let done=0;
       for(const target of targets.value){
         await service.setAccess(target,mode.value);
         note.value='已核对 '+(++done)+' / '+targets.value.length+' 项';
       }
       checked.value=await inspect();
       recipients.value=await service.recipients(latest);
       note.value='已完成并回读 · '+modes[mode.value]+' '+done+' 项';
     });
   }
   function details({target,state:r}){
     const names=r.ids?.map(id=>list.value.members.find(m=>m.id===id)?.name);
     return h('section',{key:target.id},[
       h('strong',target.name+' · '+current(r)),
       names?h('p','当前覆盖其他成员 '+names.length+' 人 · '+names.join('、')+'。权限随角色成员变化。'):[
         h('p','入口 '+(r.entry?'可用':'缺权')+' · 正式地图 '+(r.map?'已授权':'未授权')+' · 智能体 '+(r.agent?'已授权':'未授权')),
         h('p',r.gaps?'展示依赖待补 '+r.gaps+' 项':'展示依赖已齐备'),
         h('p',r.missing.length?'请核对数据字段权限 · '+r.missing.join('、'):'已核对字段，实际可见行取决于成员权限'),
         !r.view&&!r.analysis&&r.map?h('strong','其他授权来源仍允许访问此地图'):null
       ]
     ]);
   }
   function body(){
     const directory=list.value;
     const choices=(directory[kind.value]??[]).filter(t=>t.name.includes(query.value));
     const names=new Set(),duplicates=new Set();
     for(const t of choices){if(names.has(t.name))duplicates.add(t.name);names.add(t.name)}
     return [
       h('p',recipients.value.length?'本页共享 · '+recipients.value.map(r=>r.name+'（'+(r.analysis?'查看和分析':'仅查看')+'）').join('、'):'还没有直接共享。成员已有的角色权限仍然有效。'),
       choice('共享对象',kind.value,[['members','指定成员'],['roles','普通角色'],['organizations','组织直属成员（当前名单）'],['all','本域当前全员（当前名单）']],value=>{
         kind.value=value;organization.value='';targets.value=value==='all'?directory.members:[];query.value='';reset();
       },busy.value),
       kind.value==='all'?null:h('input',{type:'search',placeholder:'搜索名称','aria-label':'搜索共享对象',value:query.value,disabled:busy.value,onInput:e=>query.value=e.target.value}),
       kind.value==='all'?null:h('div',{class:'cs-targets'},choices.length?choices.map(t=>h('label',{key:t.id},[
         h('input',{type:'checkbox',disabled:busy.value,checked:kind.value==='organizations'?organization.value===t.id:targets.value.includes(t),onChange:()=>select(t)}),t.name+(duplicates.has(t.name)?' · '+t.id:'')
       ])):'没有匹配对象'),
       h('small',{role:'status'},targets.value.length?'已选 '+targets.value.length+' 项 · '+targets.value.map(t=>t.name).join('、'):'请选择共享对象'),
       choice('访问权限',mode.value,Object.entries(modes),v=>{mode.value=v;reset()},busy.value),
       h('p','复制链接不会增加访问权限。地图数据按成员已有的数据权限展示。'),
       mode.value==='analysis'?h('p','同时授予地理 Chora 使用权，成员可使用该智能体。'):null,
       mode.value==='none'?h('p','只移除此处设置的共享，其他角色的授权仍然有效。'):null,
       checked.value?.map(details)
     ];
   }
   return ()=>h('section',{ref:dialog,tabindex:-1,class:'chora-share ce-inline-review','aria-label':'管理共享',onCancel:e=>{if(busy.value)e.preventDefault()},onClose:()=>emit('close')},[
     h('h3','管理共享'),h('p',props.title),list.value?body():null,
     h('p',{role:'status'},busy.value?'正在核对… '+note.value:note.value),
     error.value?h('p',{role:'alert'},error.value):null,
     h('footer',[btn('关闭',()=>emit('close'),busy.value),btn('检查访问',preview,busy.value||!targets.value.length),
       checked.value&&!note.value?btn('确认'+modes[mode.value],apply,busy.value):null])
   ]);
 }
});
