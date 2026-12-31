import {defineComponent,h,onBeforeUnmount,onMounted,ref,watchEffect} from 'vue';
import {mountOfficial} from '../package/dist/chora-react.mjs';

export const OfficialSurface=defineComponent({props:['type','options','accent'],setup(props){
  const host=ref(null);let view,stop;
  onMounted(()=>{
    view=mountOfficial(host.value,props.type);
    stop=watchEffect(()=>view.render(props.options,props.accent));
  });
  onBeforeUnmount(()=>{stop?.();view?.unmount()});
  return ()=>h('div',{ref:host,'data-chora-widget':props.type});
}});
