import {gunzipSync,strFromU8} from 'fflate';
import {packed} from './fleet-assets.mjs';
const bytes=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
let cached;
export function fleet(){
  if(!packed)return null;
  if(cached)return cached;
  const meshes=JSON.parse(strFromU8(gunzipSync(bytes(packed))));
  const geometry=({indices,...attributes})=>({indices:new Uint16Array(bytes(indices).buffer),
    attributes:Object.fromEntries(Object.entries(attributes).map(([key,value])=>
      [key,{size:3,value:new Float32Array(bytes(value).buffer)}]))});
  cached=Object.fromEntries(Object.entries(meshes).map(([name,data])=>[name,geometry(data)]));
  return cached;
}
