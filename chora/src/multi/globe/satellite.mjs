// Only anonymous, canonical World Imagery XYZ responses can enter this cache.
export const imageryURL='chorasat://world/';
const origin='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
const name='chora-world-imagery-v1',limit=384;
const installed=new WeakSet();
let warned=false,trim=Promise.resolve();
function warning(){
  if(!warned)console.warn('卫星影像缓存不可用，继续使用在线影像');
  warned=true;
}
function address(url){
  const match=/^chorasat:\/\/world\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})$/.exec(url);
  if(!match)throw Error('卫星瓦片地址无效');
  const [z,y,x]=match.slice(1).map(Number);
  if(z>18||Math.max(y,x)>=2**z)throw Error('卫星瓦片超出范围');
  return origin+z+'/'+y+'/'+x;
}
function lifetime(response){
  const rule=response.headers.get('cache-control')??'';
  if(/no-store|no-cache|private/i.test(rule))return 0;
  const seconds=Number(rule.match(/(?:^|,)\s*max-age=(\d+)/i)?.[1]??0);
  return Math.max(0,Math.min(86400,seconds-Number(response.headers.get('age')??0)));
}
async function store(cache,key,data,type,expires){
  const headers={'Content-Type':type,'X-Chora-Expires':String(expires)};
  await cache.put(key,new Response(data,{headers}));
  trim=trim.then(async()=>{
    const keys=await cache.keys();
    for(const extra of keys.slice(0,Math.max(0,keys.length-limit)))await cache.delete(extra);
  }).catch(warning);
  await trim;
}
// Warm only the four public world quadrants, never a business location.
// Each consumer gets an independent buffer because MapLibre may transfer it.
const warming=new Map();
export function warmWorld(signal){
  for(const path of ['1/0/0','1/0/1','1/1/0','1/1/1']){
    const url=imageryURL+path;
    if(warming.has(url))continue;
    const task=read(url,signal).catch(()=>null).finally(()=>warming.delete(url));
    warming.set(url,task);
  }
}
export async function satellite({url},{signal}){
  if(warming.has(url)){
    const result=await warming.get(url);
    signal.throwIfAborted();
    if(result)return {...result,data:result.data.slice(0)};
  }
  return read(url,signal);
}
async function read(url,signal){
  const key=address(url);
  signal.throwIfAborted();
  let cache;
  try{
    cache=await globalThis.caches?.open(name);
    const hit=await cache?.match(key);
    if(hit){
      const remaining=Number(hit.headers.get('X-Chora-Expires'))-Date.now();
      if(remaining>0)return {data:await hit.arrayBuffer(),expires:new Date(Date.now()+remaining).toUTCString()};
      await cache.delete(key);
    }
  }catch{warning()}
  signal.throwIfAborted();
  const response=await fetch(key,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  const type=response.headers.get('content-type')??'';
  if(response.status!==200||!/^image\/(jpeg|png|webp)\b/i.test(type))throw Error('卫星影像响应异常 '+response.status);
  const data=await response.arrayBuffer(),ttl=lifetime(response);
  signal.throwIfAborted();
  if(cache&&ttl&&data.byteLength&&data.byteLength<=1024*1024)
    void store(cache,key,data,type,Date.now()+ttl*1000).catch(warning);
  return {data,cacheControl:response.headers.get('cache-control')};
}
export function installSatellite(lib){
  if(installed.has(lib))return;
  lib.addProtocol('chorasat',satellite);
  installed.add(lib);
}
