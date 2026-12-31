import {readRows} from "./read-rows.mjs";
import {readDeviceActions} from "../package/dist/device-actions.mjs";
import {defineComponent,h,ref,onMounted,onBeforeUnmount} from 'vue';


function sameLayout(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&sameLayout(a[k],b[k]));
}
const localized=()=>document.documentElement.lang||localStorage.getItem('app-locale')||'zh-CN';
// Only migrated desks expose their original tools, bound to the current SDK member.
export function deviceToolsFor(member){
  const {config,data}=member.projection;
  if(config?.deviceTools!==true||!data?.devices||!data?.typeStyle)return null;
  return h(DeviceTools,{member});
}
const DeviceTools=defineComponent({props:['member'],setup(props){
  const member=props.member,frame=ref(null),locale=ref(localized()),dialog=ref(null),open=ref(false);
  const url=new URL('./site/devices.html',import.meta.url);
  const type=member.projection.data.devices.params.className.literal;
  function send(kind,payload){frame.value?.contentWindow?.postMessage({kind,...payload},url.origin)}
  function changeLocale(){locale.value=localized();send('platform-locale',{locale:locale.value})}
  async function read(params,port='devices'){
    const result=await member.data.read(port,params);
    if(result.status!=='ready'||!Array.isArray(result.value?.rows))throw Error('read');
    return result.value;
  }
  const coord=value=>{
    if(typeof value==='number')return Number.isFinite(value)?value:null;
    if(typeof value!=='string'||!value.trim())return null;
    const number=Number(value);
    return Number.isFinite(number)?number:null;
  };
  const fields=row=>({id:row.primaryKey,name:row.fields.name,longitude:coord(row.fields.longitude),latitude:coord(row.fields.latitude),icon:row.fields.map_icon||null,status:row.fields.alarm_state});
  async function all(port,project){
    return (await readRows(params=>read(params,port))).map(project);
  }
  let layoutRevision=0;
  async function personalLayoutPath(scope='personal'){
    const viewer=JSON.parse(localStorage.getItem('data_agent_user')||'null');
    const userId=viewer?.userId??viewer?.id;
    if(!userId||!viewer.domainId||!member.projection.id)throw Error('missing viewer');
    const bytes=new TextEncoder().encode(JSON.stringify([viewer.domainId,userId,member.projection.id]));
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    return '/api/product-projections/device-map-'+scope+'-'+hash.slice(0,32);
  }
  async function owner(path,method,body){
    const response=await fetch(path,{method,redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{tk:localStorage.getItem('data_agent_token')||'','Content-Type':'application/json'},
      ...(body!==undefined?{body:JSON.stringify(body)}:{})});
    const value=await response.json();
    if(!response.ok||value.success===false){const err=Error('owner read/write failed');err.status=response.status;err.code=value.code;throw err}
    return value;
  }
  const deviceActions=id=>readDeviceActions(id,type,read,owner);
  async function handle(event){
    if(event.origin!==url.origin||event.source!==frame.value?.contentWindow)return;
    const {kind,request,id}=event.data||{};
    if(!['device-list','device-detail','device-actions','panel-layout','save-layout','read-bookmark','save-bookmark','save-icon','load-map','save-map'].includes(kind)||!Number.isSafeInteger(request))return;
    try{
      if(kind==='device-actions'){
        if(typeof id!=='string'||!id)throw Error('invalid object');
        send(kind,{request,id,...await deviceActions(id)});return;
      }
      if(kind==='read-bookmark'||kind==='save-bookmark'){
        const path=await personalLayoutPath('bookmark');
        if(kind==='save-bookmark'){
          const {componentId,inputs,outputs,operations,data}=member.projection;
          await owner(path,'PUT',{name:'设备地图书签',description:'个人地图位置与筛选条件',visibility:'private',
            revision:event.data.revision,componentId,inputs,outputs,operations,data,config:{bookmark:event.data.bookmark}});
        }
        try{
          const {projection}=await owner(path,'GET');
          if(kind==='save-bookmark'&&!sameLayout(projection.config.bookmark,event.data.bookmark))throw Error('bookmark read-back');
          send(kind,{request,bookmark:projection.config.bookmark,revision:projection.revision});
        }catch(e){if(kind!=='read-bookmark'||e.status!==404)throw e;send(kind,{request,bookmark:null,revision:0})}
        return;
      }
      if(kind==='panel-layout'){
        try{
          const {projection}=await owner(await personalLayoutPath(),'GET');
          layoutRevision=projection.revision;
          send(kind,{request,design:projection.config.panelDesign});
        }catch(e){if(e.status!==404)throw e;layoutRevision=0;send(kind,{request,design:null})}
        return;
      }
      if(kind==='save-layout'){
        const path=await personalLayoutPath(),design=event.data.design;
        const {componentId,inputs,outputs,operations,data}=member.projection;
        await owner(path,'PUT',{name:'我的设备地图',description:'个人设备地图布局；对象按访问者身份实时读取。',visibility:'private',revision:layoutRevision,
          componentId,inputs,outputs,operations,data,config:{panelDesign:design}});
        const fresh=(await owner(path,'GET')).projection;
        if(!sameLayout(fresh.config.panelDesign,design))throw Error('read-back');
        layoutRevision=fresh.revision;send(kind,{request});return;
      }
      const iconActions=member.projection.config?.iconActions||{};
      if(kind==='load-map'||kind==='save-map'){
        const action=member.projection.config?.mapConfigAction;
        if(!action)throw Error('unbound');
        if(kind==='save-map'){
          const {previous,revision,config}=event.data;
          if(typeof config!=='string'||config.length>250000||typeof previous!=='string'||typeof revision!=='string')throw Error('invalid');
          const response=await fetch('/api/data-query/action/execute',{method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
            headers:{tk:localStorage.getItem('data_agent_token')||''},body:new URLSearchParams({id:action,param:JSON.stringify({target_id:type,config_json:config,previous_revision:previous,revision})})});
          if(!response.ok||!(await response.json()).success)throw Error('save');
        }
        const styleType=member.projection.data.typeStyle.params.className.literal;
        const detail=await fetch('/api/data-query/data/queryInfoByNode',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
          headers:{tk:localStorage.getItem('data_agent_token')||'','Content-Type':'application/json'},
          body:JSON.stringify({class:styleType,id:styleType+':'+type})});
        if(!detail.ok)throw Error('read');
        const result=await detail.json();
        const fields=result.success&&result.data?.data;
        if(!fields?.map_revision)throw Error('missing map metadata');
        const config=fields.map_config||null,revision=fields.map_revision;
        if(kind==='save-map'&&(config!==event.data.config||revision!==event.data.revision)){
          send(kind,{request,conflict:true});return;
        }
        send(kind,{request,config,revision});return;
      }
      if(kind==='save-icon'){
        const {scope,key}=event.data;
        if(!['device','type'].includes(scope)||!iconActions[scope]||typeof id!=='string'||!id||(scope==='type'&&id!==type))throw Error('target');
        const params={id:iconActions[scope],param:JSON.stringify({target_id:id,icon_key:key})};
        const response=await fetch('/api/data-query/action/execute',{
          method:'POST',body:new URLSearchParams(params),redirect:'error',signal:AbortSignal.timeout(45000),
          headers:{tk:localStorage.getItem('data_agent_token')||'','Accept-Language':localized()}
        });
        if(!response.ok||!(await response.json()).success)throw Error('save');
        const page=await read({size:2,filters:[{field:'id',operator:'eq',value:id}]},scope==='type'?'typeStyle':'devices');
        const row=page.rows.find(r=>r.primaryKey===id),value=row?.fields.map_icon||null;
        if(!row||value!==(key==='inherit'?null:key))throw Error('read-back');
        send(kind,{request,scope,id,value});return;
      }
      if(kind==='device-detail'){
        if(typeof id!=='string'||!id)return;
        const page=await read({size:2,filters:[{field:'id',operator:'eq',value:id}]});
        const row=page.rows.find(r=>r.primaryKey===id);
        send(kind,{request,type,row:row?fields(row):null});return;
      }
      const rows=await all('devices',fields);
      let inspections=null;
      try{inspections=await all('inspections',row=>({id:row.primaryKey,device:row.fields.pump_id,time:row.fields.created_at,note:row.fields.note,order:row.fields.order_id}))}
      catch{/* An unavailable inspection binding leaves current device access intact. */}
      let typeIcon=null;
      try{const page=await read({size:2,filters:[{field:'id',operator:'eq',value:type}]},'typeStyle');typeIcon=page.rows.find(r=>r.primaryKey===type)?.fields.map_icon||null}
      catch{/* The device list remains usable without the optional style source. */}
      send(kind,{request,type,rows,inspections,typeIcon,iconActions});
    }catch{send(kind,{request,id,type,failed:true})}
  }
  const observer=new MutationObserver(changeLocale);
  onMounted(()=>{window.addEventListener('message',handle);observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']})});
  onBeforeUnmount(()=>{window.removeEventListener('message',handle);observer.disconnect()});
  const src=new URL(url);src.searchParams.set('lang',locale.value);
  function close(){dialog.value?.close();open.value=false}
  return ()=>[
    h('button',{type:'button',onClick:()=>{open.value=true;dialog.value.showModal()}},
      locale.value.startsWith('zh')?'设备工具与原有书签':'Device tools and bookmarks'),
    h('dialog',{ref:dialog,onClose:close,'aria-label':'设备工具',style:'width:96vw;height:94dvh;border:none;padding:10px'},[
      h('button',{type:'button',onClick:close},locale.value.startsWith('zh')?'返回地图':'Back to map'),
      open.value?h('iframe',{ref:frame,src:src.href,title:locale.value.startsWith('zh')?'本体设备地图':'Ontology device map',
        style:'display:block;width:100%;height:calc(100% - 40px);border:0'}):null
    ])
  ];
}});
