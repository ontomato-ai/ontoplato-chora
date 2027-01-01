import {hydrate} from './scene-asset.mjs';
import {editScene,initial} from './scene-store.mjs';
import {resolveSpec} from '../../geo-agent/personal-map.mjs';
import {describe} from '../../portable/new-map.mjs';

const prefix='chora-scene-frames/';
export function bindings(scene){
  return [scene,...(scene.extra??[])].map(s=>s.binding);
}
export async function capture(files,scene){
  const path=prefix+crypto.randomUUID()+'.gz';
  const data=JSON.stringify([scene,...(scene.extra??[])].map(({extra,labels,...s})=>s));
  const stream=new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  const blob=await new Response(stream).blob();
  await files.writeFile(path,blob,{ifNoneMatch:'*',mime:'application/gzip'});
  return path;
}
export async function snapshot(api,files,version){
  if(!/^chora-scene-frames\/[a-f0-9-]{36}\.gz$/.test(version.snapshot))throw Error('当前版本没有历史快照，请先保存新版本。');
  const sources=[version.binding,...version.extra??[]];
  for(const b of sources){
    const spec=await resolveSpec(api,{kind:'ontology',type:b.type,x:b.x,y:b.y});
    const fields=new Set((await describe(api,spec.type)).attrs.map(a=>a.name));
    if(spec.type!==b.type||[b.x,b.y,...Object.values(b.fields)].some(k=>!fields.has(k)))throw Error('来源权限或字段有变化，无法打开快照。');
  }
  const {data}=await files.readFile(version.snapshot);
  const records=JSON.parse(await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  if(records.length!==sources.length||records.some((s,i)=>!s.binding.hash||s.binding.hash!==sources[i].hash))
    throw Error('快照来源与版本不一致。');
  const [head,...extra]=records;
  return {...head,extra,historical:true,selection:'历史快照'};
}
export async function loadSources(api,items,live=true){
  const loaded=[];
  for(const b of items)loaded.push(await hydrate(api,live?{...b,hash:undefined}:b));
  const [head,...extra]=loaded;
  return {...head,extra,selection:live?'实时本体':'已核验本体'};
}
export function composition(scene,config){
  const primary=editScene(scene,config);
  const others=(scene.extra??[]).map(s=>editScene(s,{...initial(s),duration:primary.duration}));
  return {...primary,extra:others};
}
export async function openVersion(api,files,v,history){
  return history?snapshot(api,files,v):loadSources(api,[v.binding,...v.extra??[]]);
}
export async function acl(action,params={}){
  const encoded=typeof CHORA_SCENE_PIN==='string'?CHORA_SCENE_PIN:'';
  const {pin,origin,endpoint}=encoded&&!encoded.includes('_')?JSON.parse(atob(encoded)):{};
  if(!pin||location.origin!==origin||!endpoint)throw Error('本实例未绑定长期授权服务。');
  const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function request(body,tk){
    const r=await fetch(endpoint,{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',
      headers:{'content-type':'application/json',...tk?{tk}:{}},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('无权访问、授权已撤销或当前用户无法访问工作区。');
    return r.json();
  }
  const challenge=crypto.randomUUID();
  const {proof}=await request({action:'verify',challenge});
  const key=await crypto.subtle.importKey('spki',decode(pin),'Ed25519',false,['verify']);
  if(!await crypto.subtle.verify('Ed25519',key,decode(proof),new TextEncoder().encode('chora:'+challenge)))throw Error('授权服务身份核验失败');
  return request({...params,action},localStorage.getItem('data_agent_token'));
}
