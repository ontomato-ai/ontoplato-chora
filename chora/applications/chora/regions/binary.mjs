import {regionKeys,byteLimit} from '../../../src/detail-region.mjs';

// Versioned header followed by individually compressed MVTs in canonical XYZ order.
export async function encodeRegion(pack){
 const {bounds,min,max,version,bytes}=pack;
 const keys=regionKeys(bounds,min,max);
 const parts=keys.map(k=>Uint8Array.from(atob(pack.tiles[k]),c=>c.charCodeAt(0)));
 const sizes=parts.map(p=>p.length);
 const header=JSON.stringify({format:1,bounds,min,max,version,bytes,sizes})+'\n';
 const blob=new Blob([header,...parts],{type:'application/octet-stream'});
 if(blob.size>byteLimit)throw Error('文件太大，请缩小范围');
 return blob;
}
export async function checksum(blob){
 const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function decodeRegion(blob,spec){
 const invalid=()=>Error('区域包格式或范围已变化');
 const buffer=new Uint8Array(await blob.arrayBuffer());
 const split=buffer.subarray(0,4096).indexOf(10);
 if(split<1||buffer.length>byteLimit)throw invalid();
 const h=JSON.parse(new TextDecoder().decode(buffer.subarray(0,split)));
 if(h.format!==1||h.min!==spec.min||h.max!==spec.max||JSON.stringify(h.bounds)!==JSON.stringify(spec.bounds)||
    !/^[a-z0-9_-]{1,96}$/i.test(h.version)||!Number.isInteger(h.bytes)||h.bytes<1||h.bytes>byteLimit)throw invalid();
 const keys=regionKeys(h.bounds,h.min,h.max);
 if(!Array.isArray(h.sizes)||keys.length!==h.sizes.length||keys.length>120)throw invalid();
 let offset=split+1;
 const tiles={};
 for(const [i,key] of keys.entries()){
   const size=h.sizes[i];
   if(!Number.isInteger(size)||size<18||buffer[offset]!==31||buffer[offset+1]!==139||offset+size>buffer.length)throw invalid();
   tiles[key]=buffer.subarray(offset,offset+size);
   offset+=size;
 }
 if(offset!==buffer.length)throw invalid();
 return {bounds:h.bounds,min:h.min,max:h.max,version:h.version,tiles,gzip:true};
}
