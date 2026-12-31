// Each session owns its immutable blocks. Only an index page makes a turn visible.
const roundRoot='chora-rounds-v2/';
const roundId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const blockId=/^[a-f0-9]{64}$/;
const pageTurns=128,blockBytes=1024*1024,rowsPerBlock=512;
function roundFolder(session,agent){
 if(!roundId.test(session)||!/^[-\w]+$/.test(agent)||!agent)throw Error('会话标识无效');
 return roundRoot+session+'/'+agent+'/';
}
async function blockDigest(bytes){
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
async function roundEntries(files,prefix){
 const entries=[],seen=new Set();
 let cursor;
 do{
   const page=await files.listFiles({prefix,limit:200,...cursor?{cursor}:{}});
   for(const e of page.entries)if(e.type==='file'&&e.path.startsWith(prefix))entries.push(e);
   cursor=page.nextCursor;
   if(cursor&&seen.has(cursor))throw Error('快照目录分页异常');
   seen.add(cursor);
 }while(cursor);
 return entries;
}
export async function roundParallel(items,fn){
 const out=[];
 let index=0;
 async function work(){
   while(index<items.length){
     const i=index++;
     out[i]=await fn(items[i],i);
   }
 }
 await Promise.all(Array.from({length:Math.min(4,items.length)},work));
 return out;
}
async function packBlock(bytes){
 if(typeof CompressionStream==='undefined'||bytes.length<256)return new Blob([new Uint8Array([0]),bytes]);
 const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
 return new Blob([new Uint8Array([1]),await new Response(stream).arrayBuffer()]);
}
async function unpackBlock(blob,key){
 const [kind]=new Uint8Array(await blob.slice(0,1).arrayBuffer());
 if(kind!==0&&kind!==1)throw Error('快照编码无效');
 const source=blob.slice(1).stream();
 const reader=(kind?source.pipeThrough(new DecompressionStream('gzip')):source).getReader();
 const parts=[];
 let length=0;
 try{
   for(;;){
     const {done,value}=await reader.read();
     if(done)break;
     length+=value.length;
     if(length>blockBytes)throw Error('快照分片长度无效');
     parts.push(value);
   }
 }finally{await reader.cancel();reader.releaseLock()}
 const bytes=new Uint8Array(await new Blob(parts).arrayBuffer());
 if(await blockDigest(bytes)!==key)throw Error('快照内容校验失败');
 return bytes;
}
function roundWriter(){
 const roundEncoder=new TextEncoder();
 const blocks=new Map();
 async function encode(value){
   const input=roundEncoder.encode(JSON.stringify(value)),keys=[];
   for(let offset=0;offset<input.length;offset+=blockBytes){
     const bytes=input.subarray(offset,offset+blockBytes);
     const key=await blockDigest(bytes);
     blocks.set(key,bytes);
     keys.push(key);
   }
   return keys;
 }
 async function rows(data){
   const chunks=[];
   for(let i=0;i<data.length;i+=rowsPerBlock)chunks.push(await encode(data.slice(i,i+rowsPerBlock)));
   return chunks;
 }
 async function flush(files,folder){
   const prefix=folder+'blocks/';
   const existing=new Set((await roundEntries(files,prefix)).map(e=>e.path));
   await roundParallel([...blocks],async([key,bytes])=>{
     const path=prefix+key+'.bin';
     if(existing.has(path))return;
     try{await files.writeFile(path,await packBlock(bytes),{ifNoneMatch:'*'})}
     catch(e){
       if(e.status!==412)throw e;
       await unpackBlock((await files.readFile(path)).data,key);
     }
   });
 }
 return {encode,rows,flush};
}
async function roundPack(writer,frame){
 const {run,request,dataset,objects,proof,changeFrom,changeTo,...view}=frame;
 const sources=[];
 for(const {id,rows} of dataset.sources)sources.push({id,rows:await writer.rows(rows)});
 const result={...view,dataset:{...dataset,sources}};
 if(objects)result.objects=await writer.encode(objects);
 if(changeFrom)result.changeFrom=await writer.encode(changeFrom);
 if(changeTo)result.changeTo=await writer.encode(changeTo);
 if(proof){
   result.proof=[];
   for(const item of proof){
     const groups=[];
     for(const group of item.groups)groups.push(await writer.rows(group));
     result.proof.push({...item,groups});
   }
 }
 return writer.encode(result);
}
async function roundPages(files,folder){
 const prefix=folder+'pages/';
 return (await roundEntries(files,prefix)).filter(e=>/^\d{10}\.json$/.test(e.path.slice(prefix.length)))
   .sort((a,b)=>a.path.localeCompare(b.path));
}
async function readRoundPage(files,path,session,agent){
 const {metadata,data}=await files.readFile(path);
 const page=JSON.parse(await data.text());
 if(page.session!==session||page.agent!==agent||page.version!==2||!metadata.revision||
    !Array.isArray(page.items)||page.items.length>pageTurns)throw Error('历史地图目录无效');
 return {items:page.items,revision:metadata.revision};
}
async function appendRound(files,session,agent,entry){
 const folder=roundFolder(session,agent);
 for(let attempt=0;attempt<4;attempt++){
   const last=(await roundPages(files,folder)).at(-1);
   let {revision,items}=last?await readRoundPage(files,last.path,session,agent):{items:[]};
   if(items.some(e=>e.request===entry.request))return;
   let page=last?Number(last.path.slice(-15,-5)):0;
   if(items.length===pageTurns){page++;items=[];revision=null}
   const path=folder+'pages/'+String(page).padStart(10,'0')+'.json';
   try{
     const body=JSON.stringify({version:2,session,agent,items:[...items,entry]});
     await files.writeFile(path,body,revision?{ifMatch:revision}:{ifNoneMatch:'*'});
     return;
   }catch(e){
     if(e.status!==412||attempt===3)throw e;
     await new Promise(resolve=>setTimeout(resolve,40*2**attempt));
   }
 }
}
export async function saveRound(files,session,agent,frame,request){
 if(!roundId.test(request)||frame.schema!==1||frame.dataset?.version!==1)throw Error('地图快照无效');
 const folder=roundFolder(session,agent),writer=roundWriter();
 const blocks=await roundPack(writer,frame);
 await writer.flush(files,folder);
 await appendRound(files,session,agent,{request,ref:frame.ref,blocks});
}
export async function roundIndex(files,session,agent,cache=new Map()){
 const pages=await roundPages(files,roundFolder(session,agent));
 const data=await roundParallel(pages,async e=>{
   const known=cache.get(e.path);
   if(e.revision&&known?.revision===e.revision)return known;
   const page=await readRoundPage(files,e.path,session,agent);
   cache.set(e.path,page);
   return page;
 });
 return data.flatMap(page=>page.items.map(({request,ref,blocks})=>{
   if(!roundId.test(request)||!Array.isArray(blocks)||!blocks.every(key=>blockId.test(key)))throw Error('地图轮次无效');
   return {schema:1,request,run:request,ref,blocks};
 }));
}
function roundReader(files,session,agent){
 const roundDecoder=new TextDecoder('utf-8',{fatal:true});
 const folder=roundFolder(session,agent),cache=new Map();
 // A block may occur in several different ordered key lists. Scope reads to this restore.
 const blocks=new Map();
 async function part(key){
   const {data}=await files.readFile(folder+'blocks/'+key+'.bin');
   return unpackBlock(data,key);
 }
 async function decode(keys){
   if(!Array.isArray(keys)||!keys.length||!keys.every(k=>typeof k==='string'&&blockId.test(k)))throw Error('快照分片编号无效');
   const id=keys.join('.');
   if(cache.has(id))return cache.get(id);
   const parts=await roundParallel(keys,key=>{
     if(!blocks.has(key))blocks.set(key,part(key));
     return blocks.get(key);
   });
   const value=JSON.parse(roundDecoder.decode(await new Blob(parts).arrayBuffer()));
   cache.set(id,value);
   return value;
 }
 async function rows(chunks){
   const result=[];
   for(const chunk of chunks){
     const list=await decode(chunk);
     if(!Array.isArray(list)||list.length>rowsPerBlock)throw Error('快照行无效');
     result.push(...list);
   }
   return result;
 }
 return {decode,rows};
}
export async function restoreRounds(files,session,agent,frames,previous=[]){
 const reader=roundReader(files,session,agent),loaded=new Map();
 const scope=roundFolder(session,agent);
 // Reuse verified immutable data only for the same account context and grants.
 for(const view of previous)if(view.storedRows&&view.roundScope===scope)loaded.set(view.roundKey,view);
 const result=[];
 for(const frame of frames){
   if(!frame.blocks){result.push(frame);continue}
   const key=frame.blocks.join('.');
   if(!loaded.has(key)){
     const saved=await reader.decode(frame.blocks);
     if(saved.schema!==1||saved.dataset?.version!==1||frame.ref!==saved.ref)throw Error('轮次地图不匹配');
     const view={...saved,storedRows:true,roundKey:key,roundScope:scope};
     for(const field of ['objects','changeFrom','changeTo'])if(saved[field])view[field]=await reader.decode(saved[field]);
     if(saved.proof){
       view.proof=[];
       for(const item of saved.proof){
         const groups=[];
         for(const group of item.groups)groups.push(await reader.rows(group));
         view.proof.push({...item,groups});
       }
     }
     loaded.set(key,view);
   }
   const view=loaded.get(key);
   if(frame.ref!==view.ref)throw Error('历史地图来源不匹配');
   result.push({...view,run:frame.run,request:frame.request});
 }
 return result;
}
export async function replayRound(files,session,agent,frame){
 if(!frame.storedRows)return frame;
 if(frame.roundScope!==roundFolder(session,agent))throw Error('地图不属于此会话');
 const reader=roundReader(files,session,agent),sources=[];
 for(const {id,rows} of frame.dataset.sources)sources.push({id,rows:await reader.rows(rows)});
 return {...frame,storedRows:false,dataset:{...frame.dataset,sources}};
}
export async function removeRounds(files,session,agent){
 const folder=roundFolder(session,agent);
 try{await files.remove(folder.slice(0,-1),{recursive:true})}
 catch(e){if(e.status!==404)throw e}
}
