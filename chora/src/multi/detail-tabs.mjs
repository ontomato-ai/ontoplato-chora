import {defineComponent,h,ref} from 'vue';
import {uid} from './model.mjs';

// Keep each table mounted so a tab switch never resets its page or opens a new reader.
export const DetailTabs=defineComponent({
  props:['items','preferred','panel'],
  setup(props,{slots}){
    const active=ref(null),prefix=uid('details');
    const tab=id=>prefix+'-tab-'+id,body=id=>prefix+'-body-'+id;
    function move(e,index){
      const list=props.items,size=list.length;
      const next={ArrowLeft:(index+size-1)%size,ArrowRight:(index+1)%size,Home:0,End:size-1}[e.key];
      if(!Number.isInteger(next))return;
      e.preventDefault();
      active.value=list[next].id;
      e.currentTarget.parentElement.children[next].focus();
    }
    return ()=>{
      const selected=props.items.find(t=>t.id===active.value)??props.items.find(t=>t.id===props.preferred)??props.items[0];
      const tabs=props.items.map((t,i)=>h('button',{
        type:'button',key:t.id,role:'tab',id:tab(t.id),'aria-controls':body(t.id),
        'aria-selected':t===selected,tabindex:t===selected?0:-1,
        onClick:()=>active.value=t.id,onKeydown:e=>move(e,i)
      },[t.name,t.count==null?null:h('span',t.count)]));
      return h('section',{class:'mx-details','data-panel':props.panel.id},[
        h('div',{role:'tablist','aria-label':props.panel.name||'业务明细'},tabs),
        ...props.items.map(t=>h('div',{key:t.id,id:body(t.id),role:'tabpanel',
          tabindex:0,'aria-labelledby':tab(t.id),hidden:t!==selected},slots.default(t)))
      ]);
    };
  }
});
