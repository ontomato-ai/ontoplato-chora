const prefix='/api/data-query/platform/applications/';
export function spatialDefinition(title,type,mapping,workflow){
  const fields=workflow?.mapping??mapping;
  const source={id:'records',name:title,key:'$row',x:fields.longitude,y:fields.latitude,
    ...(workflow?{kind:'workflow',workflow}:{kind:'ontology',type,validPoints:true})};
  const layer={id:'points',type:'Point',name:'位置',map:'map',source:'records',
    label:fields.label||'$row',infoTitle:fields.label||'$row'};
  const nodes=[];
  if(fields.category){
    layer.category=fields.category;
    nodes.push({id:'categories',component:'ChoraPie',source:'records',name:'分类占比',side:'right',config:{dimension:fields.category}});
  }
  if(fields.time){
    source.time=fields.time;
    nodes.push({id:'times',component:'ChoraTimeSeries',source:'records',name:'分时记录数 · 北京时间',config:{dimension:fields.time,stepSize:'hour'}});
  }
  return {version:'chora-map-v1',title,sources:[source],maps:[{id:'map',source:'records',background:'positron'}],
    layers:[layer],nodes,relations:[],links:[],filterBindings:[]};
}

export function resources(key, name, type, mapping, workflow){
  const id='app-spatial-'+key, panelId='spatial-panel-'+key, projectionId='spatial-map-'+key;
  const path='/applications/'+id+'/desk';
  const projection={name,visibility:'private',description:'空间分析模板',componentId:'chora:ChoraMap',
    inputs:{},outputs:{},operations:{},config:{mapping,definition:JSON.stringify(spatialDefinition(name,type,mapping,workflow))},data:workflow?{}:{records:{source:{type:{kind:'PlatformObjectType',id:'platform:ObjectType'}},
    read:'instances',params:{className:{literal:type}}}}};
  const panel={name,visibility:'private',description:'空间分析地图',content:{
    html:'<div id="app"><projection slot="map"></projection></div>',
    module:'import {mountPanel} from "@ontomato/sdk/panel"; await mountPanel({});'},
    manifest:{state:{},members:{map:{target:{projectionId}}}}};
  const application={entry:{path,renderer:'panels'},panelUses:[{id:'map',pageKey:'spatial-'+key,path,panelId,names:{zh:name,en:name},inputs:{}}],
    initialOpenEntryIds:[],declaration:{names:{zh:name,en:name},descriptions:{},icon:'layers',groups:[]}};
  return {id,path,panelId,projectionId,projection,panel,application};
}

export async function request(path,method='GET',body,{signal,text=false,binary=false,ifMatch,idempotencyKey,onHeaders}={}){
  if(ifMatch!==undefined&&!(method==='DELETE'&&/^\/api\/data-query\/platform\/triggers\/[\w-]+$/.test(path)&&Number.isSafeInteger(ifMatch)&&ifMatch>0))throw Error('任务版本异常');
  const timeout=AbortSignal.timeout(path.startsWith('/api/dashboards/')?120000:path==='/api/data-query/action/execute'?90000:30000);
  const dashboardList=method==='GET'&&path==='/api/dashboards';
  const response=await fetch(path,{method,redirect:dashboardList?'manual':'error',signal:signal?AbortSignal.any([signal,timeout]):timeout,
    headers:{tk:localStorage.getItem('data_agent_token')||'','Content-Type':'application/json',
      ...ifMatch?{'If-Match':'"'+ifMatch+'"','X-Requested-With':'XMLHttpRequest'}:{},
      ...idempotencyKey?{'Idempotency-Key':idempotencyKey,'X-Requested-With':'XMLHttpRequest'}:{}},
    body:body===undefined?undefined:JSON.stringify(body)});
  if(dashboardList&&(response.type==='opaqueredirect'||[301,302,303,307,308].includes(response.status))){
    throw Object.assign(Error('仪表盘目录已重定向，请核对应用入口。'),{code:'DASHBOARD_LIST_REDIRECT'});
  }
  if(ifMatch&&response.status===204)return {success:true};
  if(binary&&response.ok)return response.blob();
  if(text&&response.ok)return response.text();
  onHeaders?.();
  const result=await response.json().catch(()=>null);
  if(!response.ok||!result||result.success===false){
    const resource=path.startsWith('/api/product-projections/')?'地图投影':path.startsWith('/api/product-panels/')?'地图面板':path.includes('/platform/applications/')?'应用入口':'本体对象或字段';
    const error=new Error(response.status===403?'当前账号没有'+(method==='GET'?'读取':'写入')+resource+'的权限':'平台请求失败（HTTP '+response.status+'）');
    error.status=response.status;error.code=result?.error?.code??result?.code;throw error;
  }
  return result;
}

export async function createSpatialMap(spec,api=request){
  // Keep the same IDs through retries, including when a successful response was lost.
  for(const [kind,id,body] of [['projection',spec.projectionId,spec.projection],['panel',spec.panelId,spec.panel]]){
    const route='/api/product-'+kind+'s/'+id;
    let previous;
    try{previous=(await api(route))[kind]}catch(e){if(e.status!==404)throw e}
    if(previous){
      const same=kind==='projection'?previous.componentId===body.componentId &&
        sameConfig(previous.data,body.data)&&sameConfig(previous.config,body.config):
        previous.manifest?.members?.map?.target?.projectionId===spec.projectionId;
      if(!same||previous.name!==body.name)throw Error('已有同标识资源与本次地图不一致');
    }else{
      const saved=await api(route,'PUT',{...body,revision:0});
      if(saved[kind]?.id!==id)throw Error('平台未确认'+kind+'已保存');
    }
  }
  const record=async()=>{try{return (await api(prefix+'catalogue/'+spec.id)).data}catch(e){if(e.status===404)return null;throw e}};
  if(!await record())await api(prefix+spec.id+'/panel-uses?create=true','PUT',spec.application);
  const saved=await record();
  if(!saved?.panelUses?.some(p=>p.path===spec.path&&p.panelId===spec.panelId))throw Error('应用入口回读失败，请重试');
  return spec.path;
}

export function coordinates(fields,mapping){
  const pair=[fields[mapping.longitude],fields[mapping.latitude]].map(value=>
    typeof value==='number'||(typeof value==='string'&&value.trim())?Number(value):NaN);
  return pair.every(Number.isFinite)&&Math.abs(pair[0])<=180&&Math.abs(pair[1])<=90?pair:null;
}

export function sameConfig(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&sameConfig(a[k],b[k]));
}

// The first migration batch predated the explicit background property.
// Recreate that exact serialization only when checking its original revision.
export function migratedSpatialDefinition(base,format){
  const plan=spatialDefinition(base.name,base.data.records.params.className.literal,base.config.mapping,base.config.workflow);
  if(format==='implicit-background')delete plan.maps[0].background;
  else if(format!=='explicit-background')throw Error('未知迁移格式，请核对初始备份');
  return plan;
}
