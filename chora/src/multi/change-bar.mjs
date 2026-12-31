import {defineComponent,h,ref,onMounted,onBeforeUnmount,nextTick} from 'vue';
import {examples,layerSuggestion} from './change-request.mjs';
import {applyRevision} from './revise.mjs';
import {toolLabel} from './tool-icons.mjs';
import {SuggestionDialog} from './suggestions.mjs';

export const ChangeBar=defineComponent({
  props:['state','editor','draft','blocked','busy'],emits:['close'],setup(props,{emit,slots}){
    const input=ref(null),text=ref(''),error=ref(''),pending=ref(null);
    const focus=()=>nextTick(()=>input.value?.focus());
    onMounted(focus);
    function fill(value){text.value=value;error.value='';focus()}
    function submit(){
      const request=text.value.trim();
      if(!request||pending.value||props.busy||props.blocked)return;
      error.value='';
      try{
        if(props.editor){
          pending.value={request,local:layerSuggestion(props.state.p,request)};
        }else{
          applyRevision(props.state,request);
          props.state.message.value='已修改当前视图，尚未保存。';
          fill('');
        }
      }catch(e){error.value=e.message}
    }
    function key(e){
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Escape'){e.preventDefault();emit('close')}
      if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!e.repeat)submit()}
    }
    return ()=>{
      const ai=!!props.editor,ideas=examples(props.state.p,ai);
      const blocked=props.blocked||props.busy;
      return h('section',{class:'mx-request','aria-label':ai?'描述修改需求':'快捷修改'},[
        h('div',{class:'mx-prompt'},[
          h('textarea',{ref:input,rows:2,maxlength:1000,'aria-label':'修改要求',value:text.value,
            placeholder:'描述你想修改的内容'+(ideas.length?'，例如'+ideas[0][1]:''),
            onInput:e=>{text.value=e.target.value;error.value=''},onKeydown:key}),
          h('button',{type:'button',class:'mx-primary mx-send','aria-label':'发送修改要求',title:'发送修改要求（Enter）',
            disabled:!!blocked||!!pending.value||!text.value.trim(),onClick:submit},toolLabel('send','发送'))]),
        h('div',{class:'mx-ideas'},[
          ...ideas.map(([name,value])=>h('button',{type:'button',key:name,title:value,onClick:()=>fill(value)},name)),
          h('small',ai?'回车发送，Shift + 回车换行。确认后才应用。':props.state.adapters?.studio?'输入图层名称和想改的内容，按回车预览。可撤销，不会自动保存。':'可调整颜色、显隐和组件。保存为应用后可使用 AI 修改。')]),
        props.blocked?h('p',{role:'status'},props.blocked):null,
        error.value?h('p',{role:'alert'},error.value):null,
        typeof CHORA_INDEPENDENT!=='undefined'&&CHORA_INDEPENDENT?null:pending.value?h(SuggestionDialog,{state:props.state,editor:props.editor,initialText:pending.value.request,
          local:pending.value.local,draft:props.draft,onClose:()=>{pending.value=null;focus()},onApplied:()=>emit('close')},slots):null
      ]);
    };
  }
});

export const MoreActions=defineComponent({setup(_, {slots}){
  const root=ref(null),open=ref(false);
  function outside(e){if(!root.value?.contains(e.target))open.value=false}
  function close(){open.value=false;root.value?.querySelector('button')?.focus()}
  onMounted(()=>document.addEventListener('pointerdown',outside));
  onBeforeUnmount(()=>document.removeEventListener('pointerdown',outside));
  function navigate(e){
    if(e.key==='Escape'){if(open.value){e.preventDefault();e.stopPropagation();close()}return}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
    e.preventDefault();
    open.value=true;
    nextTick(()=>{
      const entries=Array.from(root.value?.querySelectorAll('.mx-more-list :is(a[href],button:enabled)')??[])
        .filter(el=>el.getClientRects().length);
      const i=entries.indexOf(e.target),n=entries.length;
      if(n)entries[e.key==='Home'?0:e.key==='End'?n-1:e.key==='ArrowUp'?(i<0?n-1:(i+n-1)%n):(i+1)%n].focus();
    });
  }
  return ()=>h('div',{ref:root,class:'mx-more',onKeydown:navigate,
    onFocusout:e=>{if(e.relatedTarget&&!root.value.contains(e.relatedTarget))open.value=false}},[
    h('button',{type:'button','aria-label':'更多操作',title:'更多操作','aria-expanded':open.value,
      onClick:()=>open.value=!open.value},'•••'),
    h('div',{class:'mx-more-list',hidden:!open.value,onClick:e=>{if(e.target.closest('button,a'))close()}},slots.default?.())
  ]);
}});
