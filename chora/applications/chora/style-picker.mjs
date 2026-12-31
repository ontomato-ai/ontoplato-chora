import {defineComponent,h,ref,onMounted} from 'vue';
import {recommend} from './metric-answer.mjs';
import {BaseRoles} from './base-roles.mjs';
import {looks} from '../../portable/beautify.mjs';
import {styleLibrary} from './style-library.mjs';

export const StylePicker=defineComponent({
 props:['api','files','app','recipe','choose','close'],
 setup(props){
   const store=styleLibrary(props.files,props.api,props.app);
   const dialog=ref(),shared=ref(false),list=ref(),busy=ref(false),message=ref(''),name=ref(''),query=ref(''),confirm=ref('');
   const button=(label,fn,attrs={})=>h('button',{type:'button',disabled:busy.value,onClick:fn,...attrs},label);
   async function run(fn){
     if(busy.value)return;
     busy.value=true;message.value='';confirm.value='';
     try{await fn()}catch(e){message.value=e.status===412?'模板已变化，请刷新。':e.message}
     finally{busy.value=false}
   }
   function load(team){
     return run(async()=>{
       shared.value=team;list.value=null;query.value='';
       list.value=await store.read(team);
     });
   }
   function update(fn){
     return run(async()=>{
       const next=fn(list.value.items);
       list.value=await store.save(shared.value,list.value,next);
       message.value='已同步到平台';name.value='';
     });
   }
   async function choose(item){
     await run(async()=>{
       const fresh=await store.read(shared.value);
       if(fresh.revision!==list.value.revision)throw Error('模板库已变化，请刷新。');
       props.choose(item.style);props.close();
     });
   }
   function row({item,why}){
     const {theme,width,height}=item.style;
     return h('li',{key:item.name},[
       h('i',{style:{background:'linear-gradient(to right,'+looks[theme].color+' '+width/10+'%,var(--edge,#ddd) '+width/10+'%)'}}),
       h('div',[h('strong',item.name),why?h('small',{class:'cr-match'},why):null,h('small',looks[theme].name+' · 地图 '+width/10+'% × '+height+' px')]),
       list.value.editable?button(item.favorite?'取消常用':'设为常用',()=>update(items=>items.map(v=>v===item?{...v,favorite:!v.favorite}:v))):null,
       button('试用',()=>choose(item),{class:'mx-primary'}),
       list.value.editable?button(confirm.value===item.name?'确认移除':'移除',()=>confirm.value===item.name?
          update(items=>items.filter(v=>v!==item)):confirm.value=item.name):null
     ]);
   }
   function contents(){
     let design;
     try{design=props.recipe()}catch(e){return h('div',e.message)}
     const shown=list.value.items.filter(i=>i.name.includes(query.value.trim())).sort((a,b)=>Number(b.favorite)-Number(a.favorite));
     return [
       list.value.editable?h('div',{class:'ft-choice'},[
         h('input',{'aria-label':'模板名称',maxlength:50,placeholder:'为当前设计命名',value:name.value,onInput:e=>name.value=e.target.value}),
         button(shared.value?'存入团队库':'存入我的模板',()=>update(items=>[{name:name.value.trim(),style:props.recipe(),favorite:false},...items]),
           {disabled:busy.value||!name.value.trim()})
       ]):null,
       list.value.items.length?h('input',{type:'search','aria-label':'搜索模板',placeholder:'搜索模板',value:query.value,onInput:e=>query.value=e.target.value}):null,
       shown.length?h('ul',recommend(shown,design).map(row)):h('p',query.value?'没有匹配的模板':'暂无模板'),
       shared.value&&list.value.editable&&list.value.revision?h('details',[h('summary','管理团队读取权限'),h(BaseRoles,{api:props.api,app:props.app,styles:true})]):null
     ];
   }
   onMounted(()=>{dialog.value.showModal();load(false)});
   return ()=>h('dialog',{ref:dialog,class:'cr-library','aria-label':'设计模板库',onCancel:e=>{e.preventDefault();e.stopPropagation();if(!busy.value)props.close()}},[
     h('div',{class:'ft-choice'},[h('strong','设计模板库'),button('我的模板',()=>load(false),{'aria-pressed':!shared.value}),
       button('团队模板',()=>load(true),{'aria-pressed':shared.value}),button('刷新',()=>load(shared.value)),button('关闭',props.close)]),
     h('small','复用配色和地图比例，保留当前地图的数据、判断标准和联动。试用后确认才能应用。'),
     h('div',{role:'status'},busy.value?'正在同步…':message.value),
     list.value?contents():null
   ]);
 }
});
