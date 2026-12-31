import {defineComponent,h,onBeforeUnmount,ref} from 'vue';

export const PublishProgress=defineComponent({
 props:{label:String},
 setup(props){
   const start=performance.now();
   const elapsed=ref(0);
   const timer=setInterval(()=>{elapsed.value=Math.floor((performance.now()-start)/1000)},1000);
   onBeforeUnmount(()=>clearInterval(timer));
   return ()=>h('div',{class:'ce-publish-progress'},[
     h('progress',{'aria-label':'发布进度'}),
     h('span',{role:'status','aria-live':'polite'},props.label),
     h('time',{'aria-label':'已用时间'},elapsed.value+' 秒')
   ]);
 }
});
