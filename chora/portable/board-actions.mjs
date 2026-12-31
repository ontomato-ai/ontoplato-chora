import {inject,defineComponent,h,Teleport,shallowRef,onMounted,onBeforeUnmount,ref} from 'vue';
import {MoreActions} from '../src/multi/change-bar.mjs';
import {appsLabel} from './library.mjs';

export const BoardActions=defineComponent({
 props:['share','workspace','preview','mapUrl','legacy','title','href','home','edit','revision','refresh'],
 setup(props,{slots,expose}){
   expose({editDraft(ref){
     if(!/^(?:live|board|preview)-[a-f0-9]{32}$/.test(ref))return;
     const draft=ref.replace(/^[^-]+-/,'draft-');
     if(props.edit?.endsWith('?sourceRef='+draft))return draft;
   }});
   const inPlace=inject('chora-live-refresh',null);
   const standalone=new URLSearchParams(location.hash.split('?')[1]).get('standalone')==='1'
     && (props.workspace?!!props.mapUrl:props.href?.endsWith('&standalone=1'));
   const previous=document.title;
   onMounted(()=>{if(standalone)document.title=props.title});
   onBeforeUnmount(()=>{if(standalone&&document.title===props.title)document.title=previous});
   const url=props.mapUrl||location.origin+location.pathname+'#'+props.href;
   const status=ref('');
   async function copy(){
     try{
       await navigator.clipboard.writeText(url);
       status.value='已复制链接';
     }catch{
       status.value='请手动复制链接';
     }
   }
   const host=shallowRef(null),sharing=ref(false);
   return ()=>props.workspace?[h('span',{hidden:true,onVnodeMounted:v=>{
     host.value=v.el.closest('.chora-home')?.querySelector('.chora-board-tools');
   }}),host.value?h(Teleport,{to:host.value},[
     h('button',{onClick:inPlace&&!props.preview?inPlace:props.refresh,title:'刷新数据','aria-label':'刷新数据'},'↻'),
     standalone?null:h(MoreActions,null,{default:()=>[
       h('small',(props.preview?'草稿预览':props.legacy?'旧版预览':'已发布')+' v'+props.revision),
       props.preview?null:h('a',{href:url,target:'_blank',rel:'noopener'},props.workspace?'新标签页打开 ↗':'独立打开 ↗'),
       props.preview?null:h('button',{onClick:copy},'复制链接'),
       props.share?h('button',{onClick:()=>sharing.value=true},'管理共享'):null,
       props.edit?h('a',{href:'#'+props.edit,'data-chora-edit':'true'},'进入编辑'):null
     ]}),
     sharing.value?h(props.share(),{onClose:()=>sharing.value=false}):null,
     status.value?h('span',{role:'status'},status.value):null,
     status.value==='请手动复制链接'?h('input',{readonly:true,value:url,'aria-label':'地图链接',onFocus:e=>e.target.select()}):null
   ]):null]:[
     standalone?null:h('a',{href:'#'+props.home},props.workspace?'我的地图':appsLabel),
     h('small',(props.workspace?(props.preview?'草稿预览 v':props.legacy?'旧版预览 v':'已发布 v'):'应用 v')+props.revision),
     h('button',{onClick:props.refresh},'刷新数据'),
     props.preview?null:h('button',{onClick:copy},props.workspace?'复制链接':'复制应用链接'),
     ...slots.default(),
     props.edit?h(MoreActions,null,{default:()=>h('a',{href:'#'+props.edit,
       target:standalone?'_blank':null,rel:'noopener'},'进入编辑')}):null,
     status.value?h('small',{role:'status'},status.value):null,
     status.value==='请手动复制链接'?h('input',{readonly:true,value:url,'aria-label':props.workspace?'地图链接':'应用链接',
       onFocus:e=>e.target.select()}):null
   ];
 }
});
