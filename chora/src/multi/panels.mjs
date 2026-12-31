import {defineComponent,h} from 'vue';

function panel(name,style){
  return defineComponent({name,props:['spec'],setup(props,{slots}){
    return ()=>h('section',{class:['mx-panel',style],'data-panel':props.spec?.id,
      style:{'--columns':props.spec?.columns||1}},[
      props.spec?.name?h('h4',props.spec.name):null,h('div',{class:'mx-panel-body'},slots.default?.())]);
  }});
}
export const ChoraDockPanel=panel('ChoraDockPanel','mx-dock');
export const ChoraControlBar=panel('ChoraControlBar','mx-bar');
export const ChoraWidgetPanel=panel('ChoraWidgetPanel','mx-grid');
export const ChoraFloatingPanel=panel('ChoraFloatingPanel','mx-float');
