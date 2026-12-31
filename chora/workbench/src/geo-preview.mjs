import {choraPlan} from '../../package/dist/chora.mjs';
import {createApp,h,provide,ref,onBeforeUnmount} from 'vue';
import {Composer} from '../../src/multi/page.mjs';
import {baseStyle} from '../../src/base.mjs';

// Geo attachments include their selected boundaries. Never bundle a domain catalogue here.
const {datasets,...plan}=choraPlan(JSON.parse(document.querySelector('#composition').textContent));
if(plan.version!=='chora-map-v1'||!datasets)throw Error('缺少地图快照');
document.body.classList.add('mx-preview');
createApp({setup(){
  provide('choraPreviewMapStyle',baseStyle(true));
  const editing=ref(false);
  function mode(event){
    if(window.parent!==window&&event.source===window.parent&&event.data?.kind==='chora-preview-mode')
      editing.value=event.data.editing===true;
  }
  window.addEventListener('message',mode);
  onBeforeUnmount(()=>window.removeEventListener('message',mode));
  return ()=>h(Composer,{class:'mx-report',plan,snapshot:datasets,previewEditing:editing.value});
}}).mount('#app');
