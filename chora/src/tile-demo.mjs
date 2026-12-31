import {createApp,h,provide,ref} from 'vue';
import {ChoraTileMap} from './tile-member.mjs';
import {scales} from './style-values.mjs';
const app=createApp({setup(){
  const inputs=ref({palette:'Sunset'});
  provide('metricMember',{inputs,projection:{config:{source:'sample'}}});
  provide('choraTileStylesheet',new URL('libre.css',location.href).href);
  return ()=>h('div',[
    h('label',['CARTO 色板 ',h('select',{value:inputs.value.palette,onChange:e=>inputs.value.palette=e.target.value},
      Object.keys(scales).map(name=>h('option',{value:name},name)))]),
    h(ChoraTileMap)]);
}});
app.mount('main');
window.addEventListener('pagehide',e=>{if(!e.persisted)app.unmount()},{once:true});
