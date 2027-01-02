import {gunzipSync} from 'fflate';
export function unpackAsset(encoded){
 const raw=atob(encoded),bytes=new Uint8Array(raw.length);
 for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
 return gunzipSync(bytes);
}
