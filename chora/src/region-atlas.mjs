import {regionKeys,byteLimit} from './detail-region.mjs';
import {planet} from './base.mjs';

const nasa='https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/';
const terrain='https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
const prefix='chora-atlas-v1-',installed=new WeakSet(),active=new WeakMap();
export const credit='NASA Earth Observatory · Blue Marble / GIBS';
const url=(id,path)=>location.origin+'/chora-local/'+id+'/'+path;
const valid=id=>/^[a-f0-9-]{36}$/.test(id);
export function planAtlas(bounds,min,max){
  const vector=regionKeys(bounds,min,max);
  const dem=regionKeys(bounds,Math.min(min,12),Math.min(max,12));
  const image=regionKeys(bounds,2,8);
  const keys=[...vector.map(k=>'v/'+k),...dem.map(k=>'d/'+k),...image.map(k=>'i/'+k),
    ...['0/0/0','1/0/0','1/0/1','1/1/0','1/1/1'].map(k=>'i/'+k)];
  if(keys.length>360)throw Error('超过 360 张，请缩小范围或降低级别');
  return {vector:vector.length,dem:dem.length,image:image.length+5,keys};
}
async function request(address,signal){
  const response=await fetch(address,{signal:AbortSignal.any([signal,AbortSignal.timeout(16000)]),
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if(!response.ok)throw Error('下载失败 HTTP '+response.status);
  return response;
}
function tileURL(key,template){
  const [kind,z,x,y]=key.split('/');
  if(kind==='i')return nasa+z+'/'+y+'/'+x+'.jpeg';
  if(kind==='d')return terrain+z+'/'+x+'/'+y+'.png';
  return template.replace('{z}',z).replace('{x}',x).replace('{y}',y);
}
export async function downloadAtlas(scope,box,signal,progress){
  const plan=planAtlas(box.bounds,box.min,box.max);
  const {tiles}=await (await request(planet,signal)).json();
  const template=tiles?.[0];
  if(!/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(template))
    throw Error('矢量底图目录格式已变化');
  const id=crypto.randomUUID(),name=prefix+id;
  const cache=await caches.open(name),controller=new AbortController();
  let next=0,count=0,bytes=0;
  const stop=AbortSignal.any([signal,controller.signal]);
  async function worker(){
    while(next<plan.keys.length){
      stop.throwIfAborted();
      const key=plan.keys[next++];
      const response=await request(tileURL(key,template),stop);
      const type=response.headers.get('content-type')??'';
      if(!(key[0]==='v'?/protobuf|mapbox-vector-tile|octet-stream/:/^image\/(png|jpeg)/).test(type))
        throw Error('瓦片格式异常 '+key);
      const data=await response.arrayBuffer();
      bytes+=data.byteLength;
      if(!data.byteLength||bytes>byteLimit)throw Error('瓦片为空或区域超过 50 MB');
      stop.throwIfAborted();
      await cache.put(url(id,key),new Response(data,{headers:{'content-type':type}}));
      progress(++count,plan.keys.length,bytes);
    }
  }
  const jobs=Array.from({length:4},()=>worker());
  try{
    await Promise.all(jobs);
    signal.throwIfAborted();
    const row={...box,id,bytes,count,stamp:Date.now()};
    localStorage.setItem(prefix+scope+'-'+id,JSON.stringify(row));
    return row;
  }catch(error){
    controller.abort();
    await Promise.allSettled(jobs);
    await caches.delete(name);
    throw error;
  }
}
export function atlasShelf(scope){
  const base=prefix+scope+'-',key=base+'current';
  function rows(){
    const items=[];
    for(const k of Object.keys(localStorage)){
      if(!k.startsWith(base)||!valid(k.slice(base.length)))continue;
      const row=JSON.parse(localStorage.getItem(k));
      if(k!==base+row.id||!valid(row.id))continue;
      planAtlas(row.bounds,row.min,row.max);
      items.push(row);
    }
    return items.sort((a,b)=>b.stamp-a.stamp);
  }
  return {rows,current:()=>rows().find(r=>r.id===localStorage.getItem(key)),
    select:row=>row?localStorage.setItem(key,row.id):localStorage.removeItem(key),
    async remove(row){
      if(!rows().some(r=>r.id===row.id))throw Error('找不到该区域');
      await caches.delete(prefix+row.id);
      for(const address of ready.keys())if(address.startsWith('choraatlas://'+row.id+'/'))ready.delete(address);
      if(localStorage.getItem(key)===row.id)localStorage.removeItem(key);
      localStorage.removeItem(base+row.id);
    }};
}
// Bound predictive reads to the selected package. Keep a short queue of
// independent buffers that can be transferred once to MapLibre.
const ready=new Map();
export async function warmAtlas(row,[z,x,y],signal){
  const key=[z,x,y].join('/');
  if(!regionKeys(row.bounds,z,z).includes(key))return;
  const address='choraatlas://'+row.id+'/i/'+key;
  if(ready.has(address))return;
  const {data}=await atlasTile({url:address},{signal});
  signal.throwIfAborted();
  if(ready.size>=4)ready.delete(ready.keys().next().value);
  ready.set(address,data);
}
export async function atlasTile({url:address},{signal}){
  const [,id,key]=/^choraatlas:\/\/([a-f0-9-]+)\/([vid]\/\d+\/\d+\/\d+)$/.exec(address)??[];
  if(!valid(id))throw Error('区域地址错误');
  signal.throwIfAborted();
  if(ready.has(address)){
    const data=ready.get(address);
    ready.delete(address);
    return {data};
  }
  const response=await caches.match(url(id,key),{cacheName:prefix+id});
  if(!response)throw Error('超出覆盖或本机缓存已清除，请重新下载区域');
  const data=await response.arrayBuffer();
  signal.throwIfAborted();
  return {data};
}
export function registerAtlas(lib){
  if(installed.has(lib))return;
  lib.addProtocol('choraatlas',atlasTile);
  installed.add(lib);
}
export function atlasFor(map){return active.get(map)}
export function setAtlas(map,row){
  if(row)active.set(map,row);else active.delete(map);
  map.fire('chora-atlas');
}
export function atlasSource(row,kind){
  const image=kind==='i',vector=kind==='v',max=vector?row.max:Math.min(row.max,12);
  const source={tiles:['choraatlas://'+row.id+'/'+kind+'/{z}/{x}/{y}'],bounds:row.bounds,
    minzoom:image?2:Math.min(row.min,max),maxzoom:image?8:max};
  if(vector)return {...source,type:'vector',attribution:'© OpenFreeMap · OpenMapTiles · <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'};
  return image?{...source,type:'raster',tileSize:256,attribution:credit}:
    {...source,type:'raster-dem',tileSize:256,encoding:'terrarium',attribution:'<a href="https://registry.opendata.aws/terrain-tiles/">Terrain Tiles · Mapzen</a>'};
}
