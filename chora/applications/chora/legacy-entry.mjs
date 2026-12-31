// The retired panel keeps its original map member as a fallback for older hosts.
export function legacyTarget(path,ref,standalone){
  if(!/^\/applications\/app-[a-z0-9-]{1,60}\/workbench$/.test(path))return null;
  if(ref==null||ref==='')return path+'?sourceRef=apps';
  if(typeof ref!=='string')return null;
  const stored=/^(?:apps|(?:apps|draft|live|board|preview|compare)-[a-f0-9]{32})$/.test(ref);
  const artifact=/^[\w-]+\.[\w-]+\.[a-f0-9]{8}-[a-f0-9]{3}\.[a-f0-9]{64}$/.test(ref);
  if(!stored&&!artifact)return null;
  const full=standalone&&/^(live|board)-/.test(ref);
  return path+'?sourceRef='+ref+(full?'&standalone=1':'');
}
export function compatibilityContent(path){
  if(!legacyTarget(path,null))throw Error('请核对地图应用地址。');
  const html='<div id="app"><div v-if="fallback"><a v-if="destination" :href="destination">打开地图应用</a><projection slot="map"></projection></div><span v-else>正在打开地图应用…</span></div>';
  const module=`import {ref,onMounted} from 'vue';
import {mountPanel,usePanelContext} from '@ontomato/sdk/panel';
${legacyTarget.toString()}
await mountPanel({
  setup(){
    const {instance,navigate}=usePanelContext();
    const fallback=ref(false);
    const query=new URLSearchParams(location.hash.split('?')[1]);
    const path=legacyTarget(${JSON.stringify(path)},instance.state.values.value.sourceRef,query.get('standalone')==='1');
    onMounted(async()=>{
      if(!path||!navigate){fallback.value=true;return}
      try{await navigate(path)}catch{fallback.value=true}
    });
    return {fallback,destination:path?'#'+path:null};
  }
});`;
  return {html,module};
}
