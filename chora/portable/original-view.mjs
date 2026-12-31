import {defineComponent,h,onBeforeUnmount,onMounted,ref,shallowRef} from 'vue';
import {readAttachment} from './attachment.mjs';

// Same isolation as the host's HTML attachment viewer. Only mounted on demand.
export const OriginalView=defineComponent({
 props:['source','api','title'],emits:['close'],setup(props,{emit}){
   const dialog=ref(),html=shallowRef(''),issue=ref('');
   const controller=new AbortController();
   const download=ref('');
   const filename=(props.title||'Chora 地图').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').slice(0,60)+'.html';
   onMounted(async()=>{
     dialog.value.showModal();
     try{
       const {text}=await readAttachment(props.api(controller.signal),props.source,true);
       if(!controller.signal.aborted){
         html.value=text;
         download.value=URL.createObjectURL(new Blob([text],{type:'text/html;charset=utf-8'}));
       }
     }catch{
       if(!controller.signal.aborted)issue.value='无法核对原始附件。请检查会话访问权限和附件是否仍可用。';
     }
   });
   onBeforeUnmount(()=>{controller.abort();if(download.value)URL.revokeObjectURL(download.value);dialog.value?.close()});
   return ()=>h('dialog',{class:'ce-original',ref:dialog,'aria-label':'原始地图预览',onClose:()=>emit('close')},[
     h('header',[h('strong','原始地图预览'),h('small','生成时的内容，未包含后续编辑'),
       download.value?h('a',{href:download.value,download:filename},'下载 HTML'):null,
       h('button',{type:'button',autofocus:true,onClick:()=>dialog.value.close()},'关闭预览')]),
     issue.value?h('p',{role:'alert'},issue.value):html.value?
       h('iframe',{title:'原始地图附件',sandbox:'allow-scripts',referrerpolicy:'no-referrer',srcdoc:html.value}):
       h('p',{role:'status'},'正在核对原始附件…')
   ]);
 }
});
