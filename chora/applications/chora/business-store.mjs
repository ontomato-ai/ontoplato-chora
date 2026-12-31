import {pack,unpack} from './business-pyramid.mjs';
const root='chora-business-tiles-v1/';
export function prefix(draft){
  if(!/^chora-edit-[a-f0-9]{32}$/.test(draft))throw Error('请先保存私有草稿。');
  return root+draft+'/';
}
export function filename(draft,id){
  if(!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id))throw Error('无效图层编号。');
  return prefix(draft)+id+'.bin';
}
export async function listTiles(files,draft){
  const dir=prefix(draft),found=new Map(),seen=new Set();
  let cursor;
  do{
    const page=await files.listFiles({prefix:dir,limit:100,...cursor&&{cursor}});
    for(const e of page.entries){
      if(e.type!=='file'||!e.path.startsWith(dir)||!e.path.endsWith('.bin'))continue;
      const id=e.path.slice(dir.length,-4);
      if(filename(draft,id)===e.path&&e.revision)found.set(id,e);
    }
    cursor=page.nextCursor;
    if(cursor&&seen.has(cursor))throw Error('私有瓦片目录分页异常。');
    seen.add(cursor);
  }while(cursor);
  return found;
}
export async function removeTiles(files,draft){
  for(const e of (await listTiles(files,draft)).values())await files.remove(e.path,{ifMatch:e.revision});
}
// Bind the cache to the currently readable input. Access control remains with
// the platform, not this data-derived key. Never persist the input or the key.
export async function binding(scope,points){
  const bytes=new TextEncoder().encode(JSON.stringify(points[0]?.[0]?.type?['geometry-256-v2',scope,points]:[scope,points]));
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return crypto.subtle.importKey('raw',digest,'AES-GCM',false,['encrypt','decrypt']);
}
export async function saveTiles(files,path,key,pairs,mode,revision,check){
  const header=Uint8Array.of(1,mode==='VectorTile'?1:2);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},key,await pack(pairs));
  const blob=new Blob([header,iv,bytes],{type:'application/octet-stream'});
  check();
  return files.writeFile(path,blob,revision?{ifMatch:revision}:{ifNoneMatch:'*'});
}
export async function readTiles(files,entry,key){
  const {metadata,data}=await files.readFile(entry.path);
  if(metadata.revision!==entry.revision)throw Object.assign(Error('版本冲突'),{status:412});
  const bytes=new Uint8Array(await data.arrayBuffer());
  if(bytes[0]!==1||![1,2].includes(bytes[1])||bytes.length<30)throw Error('文件格式异常，请删除后重建。');
  const mode=bytes[1]===1?'VectorTile':'RasterTile';
  try{
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(2,14),additionalData:bytes.subarray(0,2)},key,bytes.subarray(14));
    return {mode,pairs:unpack(plain)};
  }catch(error){
    if(error.name!=='OperationError')throw error;
    return {mode,pairs:null};
  }
}
