import {defineComponent,h,onBeforeUnmount,onMounted,ref,watch} from 'vue';

const paths={
 '标准':'M4 6h16M4 12h10M4 18h6M16 17l2 2 4-5',
 '数据':'M4 5c0-4 16-4 16 0s-16 4-16 0v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0',
 '管理':'M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7zM13 15h4v4h-4z',
 '选中':'M5 12l4 4L19 6','展开':'M6 9l6 6 6-6',
 '继续编辑':'M4 16L16 4l4 4L8 20H4z M13 7l4 4',
 '新标签页打开 ↗':'M13 4H5v16h15v-8 M12 12L21 3M15 3h6v6',
 '管理共享':'M4 20v-2a6 6 0 0 1 12 0v2 M14 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0 M20 8v6 M17 11h6',
 '预览':'M2 12Q12 -4 22 12Q12 28 2 12Z M15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
 '旧版预览 ↗':'M13 4H5v16h15v-8 M12 12L21 3M15 3h6v6',
 '重命名':'M4 16L16 4l4 4L8 20H4z M13 7l4 4',
 '复制':'M9 9h12v12H9z M5 15H3V3h12v2',
 '另存为模板':'M3 3h18v18H3z M3 9h18 M10 9v12',
 '删除草稿':'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
 '取消发布':'M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5'
};
const icon=label=>h('svg',{width:16,height:16,viewBox:'0 0 24 24','aria-hidden':true,fill:'none',stroke:'currentColor','stroke-width':2,'stroke-linejoin':'round','stroke-linecap':'round'},
 label?[h('path',{d:paths[label]})]:[5,12,19].map(cx=>h('circle',{cx,cy:12,r:1,fill:'currentColor'})));

export const CardMenu=defineComponent({
 props:['title','items','show','picker','selected'],
 setup(props){
   const trigger=ref(null),popup=ref(null),open=ref(false);
   function close(){
     if(open.value)popup.value?.hidePopover();
   }
   function keys(e){
     if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();trigger.value.focus();return}
     if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
     e.preventDefault();e.stopPropagation();
     const items=[...popup.value.children],i=items.indexOf(e.target);
     const step=e.key==='ArrowUp'?-1:1;
     items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+step+items.length)%items.length]?.focus();
   }
   function toggle(event){
     event.preventDefault();
     if(open.value)return close();
     const box=trigger.value.getBoundingClientRect(),menu=popup.value;
     menu.showPopover();
     const below=innerHeight-box.bottom-4,above=box.top-4;
     const flip=below<menu.scrollHeight&&above>below;
     Object.assign(menu.style,{left:Math.max(8,box.right-menu.offsetWidth)+'px',
       top:flip?'auto':box.bottom+4+'px',bottom:flip?innerHeight-box.top+4+'px':'auto',
       maxHeight:Math.max(0,(flip?above:below)-8)+'px'});
     if(event.detail===0)(menu.querySelector('[aria-checked=true]')||menu.firstElementChild)?.focus();
   }
   function dismiss(e){if(e.target!==popup.value)close()}
   function listen(active){
     open.value=active;
     const method=active?'addEventListener':'removeEventListener';
     window[method]('scroll',dismiss,true);
     window[method]('resize',close);
   }
   onMounted(()=>{trigger.value.popoverTargetElement=popup.value});
   watch(()=>props.show,close);
   onBeforeUnmount(()=>listen(false));
   return ()=>{
     const active=props.items.some(x=>x.label===props.selected);
     return h('div',{class:props.picker?'ce-property-menu':'chora-card-actions'},[
       h('button',{ref:trigger,type:'button',class:['chora-more',{'is-selected':active}],
         'aria-label':props.picker?'更多属性':'更多操作 · '+props.title,'aria-haspopup':'menu',
         title:props.picker?'更多属性':'更多操作','aria-expanded':open.value,onClick:toggle,
         onKeydown:e=>{if(e.key==='ArrowDown'&&!open.value)toggle(e)}},
         props.picker?[active?props.selected:'更多',icon('展开')]:icon()),
       h('div',{ref:popup,popover:'auto',role:'menu','aria-label':props.title,class:'chora-card-menu',
         onBeforetoggle:e=>listen(e.newState==='open'),
         onFocusout:e=>{if(e.relatedTarget&&!e.currentTarget.parentElement.contains(e.relatedTarget))close()},
         onKeydown:keys},
         props.items.map(({label,href,click,danger,external,edit,absolute})=>h(href?'a':'button',{
           key:label,role:props.picker?'menuitemradio':'menuitem','aria-checked':props.picker?props.selected===label:undefined,
           class:{danger},...(href?{href:absolute?href:'#'+href,'data-chora-edit':edit?'true':undefined,target:external?'_blank':null,rel:external?'noopener':null}:{type:'button'}),
           onClick:()=>{close();trigger.value.focus();click?.()}
         },[icon(label),label,props.selected===label?icon('选中'):null])))
     ]);
   };
 }
});
