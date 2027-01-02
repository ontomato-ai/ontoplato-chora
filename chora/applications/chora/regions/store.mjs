import {encodeRegion,decodeRegion,checksum} from './binary.mjs';
import {identity,digest} from '../../../portable/protocol.mjs';
import {regionKeys,byteLimit} from '../../../src/detail-region.mjs';

const name='chora_region_xyz_v2';
const same=(a,b)=>a?.domainId===b?.domainId&&a?.id===b?.id;
export function covers({bounds:[w,s,e,n],min},[x,y,z]){
 return z>=min&&x>=w&&x<=e&&y>=s&&y<=n;
}
export function validatePack(spec,answer){
 const keys=regionKeys(spec.bounds,spec.min,spec.max);
 if(keys.length>120||!Number.isInteger(answer.bytes)||answer.bytes<1||answer.bytes>byteLimit||
    !/^[a-z0-9_-]{1,96}$/i.test(answer.version)||keys.length!==Object.keys(answer.tiles).length||
    keys.some(k=>typeof answer.tiles[k]!=='string'||!/^H4sI[A-Za-z0-9+/]*={0,2}$/.test(answer.tiles[k])))throw Error('底图包不完整');
 return {...spec,...{tiles:answer.tiles,version:answer.version,bytes:answer.bytes,gzip:true}};
}

export function regionStore(files,transport,actor){
 if(!files)return;
 const controller=new AbortController();
 let root;
 const api=(path,options)=>transport(AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]))(path,options);
 async function check(){
   const expected=await actor();
   if(!expected||!same(expected,await identity(api)))throw Error('身份已变化，请重新打开');
   root??='chora-regions-v2/'+await digest(JSON.stringify([expected.domainId,expected.id]))+'/';
   controller.signal.throwIfAborted();
 }
 async function list(){
   await check();
   const rows=[],seen=new Set();
   let cursor;
   do{
     const page=await files.listFiles({prefix:root,limit:100,...cursor&&{cursor}});
     for(const entry of page.entries){
       if(!entry.path.startsWith(root)||!entry.path.endsWith('.bin'))continue;
       const [id,stamp,min,max,...box]=entry.path.slice(root.length).replace(/\.bin$/,'').split('_');
       if(!/^[a-f0-9]{64}$/.test(id)||!entry.revision||box.length!==4)continue;
       const bounds=box.map(Number);
       regionKeys(bounds,+min,+max);
       rows.push({id,stamp:+stamp,min:+min,max:+max,bounds,path:entry.path,revision:entry.revision});
     }
     cursor=page.nextCursor;
     if(cursor&&seen.has(cursor))throw Error('区域目录分页异常');
     seen.add(cursor);
   }while(cursor);
   return rows.sort((a,b)=>b.stamp-a.stamp);
 }
 async function open(row){
   await check();
   if(!row.path.startsWith(root))throw Error('账号已变化');
   const {metadata,data}=await files.readFile(row.path);
   if(metadata.revision!==row.revision||await checksum(data)!==row.id)throw Error('底图包已变更');
   const pack=await decodeRegion(data,row);
   await check();
   return pack;
 }
 async function prepare(spec){
   await check();
   if(regionKeys(spec.bounds,spec.min,spec.max).length>120)throw Error('请缩小范围');
   const reply=await api('/api/data-query/action/queryList',{method:'POST',body:{purpose:'execute'}});
   const found=reply.data.filter(a=>a.name===name&&a.status==='PUBLISHED'&&a.codeHash==='ecaf5ed3bb81f1e45a472d8c8e62b1511eb0a9950fd818648fe488d8f8384198');
   if(found.length!==1)throw Error('当前域没有可用的区域下载动作');
   const body={id:found[0].id,param:{region:JSON.stringify(spec)}};
   const response=await api('/api/data-query/action/execute',{method:'POST',body});
   const pack=validatePack(spec,JSON.parse(response.data.result).answer);
   const binary=await encodeRegion(pack),id=await checksum(binary),stamp=Date.now();
   const path=root+[id,stamp,spec.min,spec.max,...spec.bounds].join('_')+'.bin';
   await check();
   const {revision}=await files.writeFile(path,binary,{ifNoneMatch:'*'});
   const row={...spec,id,stamp,path,revision};
   return open(row);
 }
 async function remove(row){
   await check();
   if(!row.path.startsWith(root))throw Error('账号已变化');
   await files.remove(row.path,{ifMatch:row.revision});
 }
 return {list,open,prepare,remove,scope:async()=>{await check();return root},dispose:()=>controller.abort()};
}
