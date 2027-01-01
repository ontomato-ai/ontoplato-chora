import {regionControl} from './region-control.mjs';
import {regionKeys,byteLimit} from './detail-region.mjs';

const installed=new WeakSet(),regions=new Map();
const attribution='<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org" target="_blank" rel="noopener">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
export async function readRegion(file){
 const invalid=()=>Error('区域包不完整或格式错误，请重新准备');
 // 4/3 base64 plus bounded JSON metadata.
 if(file.size>Math.ceil(byteLimit*4/3)+512000)throw invalid();
 const text=await file.text(),body=text.slice(65);
 const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body)));
 if(text.slice(0,65)!==Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')+'\n')throw invalid();
 const {format,bounds,min,max,tiles}=JSON.parse(body);
 if(format!=='openfreemap-xyz-1'||!tiles||typeof tiles!=='object'||Array.isArray(tiles))throw invalid();
 const keys=regionKeys(bounds,min,max);
 if(keys.length!==Object.keys(tiles).length)throw invalid();
 let bytes=0;
 for(const key of keys){
   const value=tiles[key];
   if(typeof value!=='string'||!/^[A-Za-z0-9+/]*={0,2}$/.test(value)||value.length%4)throw invalid();
   bytes+=value.length/4*3-(value.endsWith('==')?2:value.endsWith('=')?1:0);
   if(bytes>byteLimit)throw invalid();
 }
 return {bounds,min,max,tiles};
}

export async function detailTile({url},{signal}){
 signal.throwIfAborted();
 const [,id,key]=/^choraregion:\/\/([a-f0-9-]+)\/(\d+\/\d+\/\d+)$/.exec(url)??[];
 const pack=regions.get(id),value=pack?.tiles[key];
 if(typeof value!=='string'&&!(value instanceof Uint8Array))throw Error('离线区域未准备该瓦片');
 const bytes=value instanceof Uint8Array?value:Uint8Array.from(atob(value),c=>c.charCodeAt(0));
 if(!pack.gzip)return {data:bytes.buffer};
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'),{signal});
 const reader=stream.getReader(),parts=[];
 let size=0;
 try{
   while(true){
     const chunk=await reader.read();
     if(chunk.done)break;
     if((size+=chunk.value.length)>byteLimit){await reader.cancel();throw Error('瓦片超过解码上限')}
     parts.push(chunk.value);
   }
 }finally{reader.releaseLock()}
 return {data:await new Blob(parts).arrayBuffer()};
}

export function useRegion(lib,pack){
 if(!installed.has(lib)){
   lib.addProtocol('choraregion',detailTile);
   installed.add(lib);
 }
 const id=crypto.randomUUID();
 regions.set(id,pack);
 const {bounds,min,max}=pack;
 const source={type:'vector',tiles:['choraregion://'+id+'/{z}/{x}/{y}'],bounds,minzoom:min,maxzoom:max,attribution};
 const [w,s,e,n]=bounds;
 return {
   source,dispose:()=>regions.delete(id),
   focus:map=>map.jumpTo({center:[(w+e)/2,(s+n)/2],zoom:max,bearing:0,pitch:0}),
   message(map){
     const b=map.getBounds();
     const covered=map.getZoom()>=min&&b.getWest()>=w&&b.getEast()<=e&&b.getSouth()>=s&&b.getNorth()<=n;
     return covered?'离线底图 · '+min+'–'+max+' 级':'超出离线覆盖 · 点击定位返回';
   }
 };
}

export function regionButtons(map,lib,root,button,activate,store,canSwitch){
 const file=document.createElement('input'),status=document.createElement('div');
 file.type='file';file.accept='.chora';file.hidden=true;
 status.setAttribute('role','alert');
 status.style.cssText='background:white;max-width:220px;padding:4px';
 status.hidden=true;root.prepend(status,file);
 let region,epoch=0;
 const network=store&&regionControl(map,root,button,store,apply,canSwitch);
 function apply(pack,focusMap){
   if(!pack){release();activate();return}
   const next=useRegion(lib,pack);
   if(focusMap)network?.reset(true);
   release();region=next;
   focus.hidden=online.hidden=false;
   activate(region.source);
   if(focusMap)region.focus(map);
   refresh();
 }
 const choose=button('离线包',()=>file.click());
 choose.title='打开可信的 OpenFreeMap 区域包（.chora），仅当前地图使用';
 const focus=button('定位',()=>region.focus(map));
 const online=button('退出离线',()=>{reset(true);activate()});
 function refresh(){
   status.hidden=!region;
   status.textContent=region?.message(map)??'';
 }
 function reset(manual=false){network?.reset(manual);release()}
 function release(){
   epoch++;
   region?.dispose();region=null;
   focus.hidden=online.hidden=true;
   refresh();
 }
 reset();
 map.on('remove',reset);
 map.on('moveend',()=>{if(region)refresh()});
 file.onchange=async()=>{
   const selected=file.files[0];
   if(!selected)return;
   file.value='';
   network?.reset(true);
   const token=++epoch;
   try{
     const pack=await readRegion(selected);
     if(token!==epoch)return;
     apply(pack,true);
   }catch{
     if(token===epoch){
       status.textContent='无法打开，请检查区域包及浏览器安全环境';
       status.hidden=false;
     }
   }
 };
 reset.network=network;
 return reset;
}
