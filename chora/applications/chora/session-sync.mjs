// An incomplete list or an access failure never proves deletion.
// A new completed run since acquisition proves progress even if the submitting window closed.
export async function reserveQuestion(files,session,agent,owner,now,history,probe=false){
 const path='chora-question-v1/'+session+'.json';
 const start=now(),leaseMs=60000;
 const record={session,agent,owner,until:start+leaseMs};
 const write=condition=>files.writeFile(path,JSON.stringify(record),condition);
 async function idle(){
   const h=await history();
   if(h.session?.id!==session||h.session.agentId!==agent||!Array.isArray(h.runs))throw Error('会话不匹配');
   return h.runs.every(r=>r.status==='stopped')?h.runs.length:-1;
 }
 async function available(){
   let file;
   try{file=await files.readFile(path)}
   catch(e){if(e.status===404)return (await idle())>=0?{ifNoneMatch:'*'}:null;throw e}
   const prior=JSON.parse(await file.data.text());
   if(prior.session!==session||prior.agent!==agent||!Number.isFinite(prior.until)||!file.metadata.revision)throw Error('提问凭据不匹配');
   const count=await idle();
   if(count<0||prior.until>start&&!(Number.isSafeInteger(prior.before)&&prior.before>=0&&count>prior.before))return null;
   return {ifMatch:file.metadata.revision};
 }
 if(probe)return Boolean(await available());
 let receipt;
 try{receipt=await write({ifNoneMatch:'*'})}
 catch(error){
   if(error.status!==412)throw error;
   const condition=await available();
   if(!condition)return;
   try{receipt=await write(condition)}
   catch(e){if(e.status!==412)throw e;return}
 }
 if(!receipt?.revision)throw Error('提问修订缺失');
 const release=async()=>{
   try{await files.remove(path,{ifMatch:receipt.revision})}
   catch(e){if(e.status!==404&&e.status!==412)throw e}
 };
 try{
   record.before=await idle();
   if(record.before>=0&&now()-start<leaseMs/2){
     const saved=await write({ifMatch:receipt.revision});
     if(!saved?.revision)throw Error('提问修订缺失');
     receipt=saved;
     if(now()-start<leaseMs/2)return release;
   }
 }catch(e){await release();throw e}
 await release();
}
const syncId=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const draftAnalysisRoot='chora-draft-analysis-v1/';
const continuationRoot='chora-continuation-v1/';
export async function continuationLink(files,session,agent,verify,create){
 const path=continuationRoot+session+'.json';
 let previous;
 try{previous=await files.readFile(path)}
 catch(e){if(e.status!==404)throw e}
 if(previous){
   const {metadata,data}=previous;
   const link=JSON.parse(await data.text());
   if(metadata.path!==path||!metadata.revision||link.agent!==agent||link.session!==session||
      !syncId.test(link.target)||link.target===session)throw Error('续问关联不匹配');
   try{await verify(link.target);return link.target}
   catch(e){if(e.status!==404||e.code!=='NOT_FOUND')throw e}
 }
 const target=await create();
 if(!syncId.test(target)||target===session)throw Error('无法创建续问记录');
 const condition=previous?{ifMatch:previous.metadata.revision}:{ifNoneMatch:'*'};
 await files.writeFile(path,JSON.stringify({session,agent,target}),condition);
 return target;
}
const layoutRoot='chora-layout-temp-v1/';
export async function layoutMarker(files,task,until){
 const {sid,agent,receipt,revision}=task;
 const record={session:sid,agent,until,receipt};
 const saved=await files.writeFile(layoutRoot+sid+'.json',JSON.stringify(record),revision?{ifMatch:revision}:{ifNoneMatch:'*'});
 if(!saved?.revision)throw Error('无法确认布局临时记录。');
 task.revision=saved.revision;
}
export async function pendingLayouts(files,agent,signal,now){
 const tasks=[];
 for(const sid of await listSessionFiles(files,layoutRoot,'file','.json',signal)){
   const {metadata,data}=await files.readFile(layoutRoot+sid+'.json');
   const record=JSON.parse(await data.text());
   if(record.session===sid&&record.agent===agent&&Number.isFinite(record.until)&&metadata.revision)
     tasks.push({sid,agent,receipt:record.receipt,revision:metadata.revision,expired:now>=record.until});
 }
 return tasks;
}
export async function dropLayout(files,{sid,revision}){
 if(revision)await files.remove(layoutRoot+sid+'.json',{ifMatch:revision});
}
const linkRoots=[layoutRoot,continuationRoot,'chora-smart-v1/',draftAnalysisRoot,'chora-first-map-v1/','chora-analysis-links-v1/','chora-edit-links-v1/','chora-session-view-v1/','chora-question-v1/'];
const thumbnailRoot='chora-conversation-images-v1/';
async function listSessionFiles(files,prefix,type,suffix,signal){
 const ids=new Set(),seen=new Set();
 let cursor;
 do{
   signal.throwIfAborted();
   const page=await files.listFiles({prefix,limit:100,...cursor?{cursor}:{}});
   for(const entry of page.entries){
     if(entry.type!==type||!entry.path.startsWith(prefix)||!entry.path.endsWith(suffix))continue;
     const id=entry.path.slice(prefix.length,-suffix.length);
     if(syncId.test(id))ids.add(id);
   }
   cursor=page.nextCursor;
   if(cursor&&seen.has(cursor))throw Error('关联文件分页异常');
   seen.add(cursor);
 }while(cursor);
 return ids;
}
async function absentFromDirectory(ids,readPage,signal){
 const seen=new Set();
 let cursor;
 do{
   signal.throwIfAborted();
   const page=await readPage(cursor);
   for(const row of page.rows)ids.delete(row.primaryKey);
   cursor=page.cursor;
   if(cursor&&seen.has(cursor))throw Error('会话分页异常');
   seen.add(cursor);
 }while(cursor&&ids.size);
}
async function unlinkOwnFile(files,path,id,agent){
 try{
   const {metadata,data}=await files.readFile(path);
   if(metadata.path!==path||metadata.mime!=='application/json'||!metadata.revision)throw Error('关联文件元数据异常');
   const record=JSON.parse(await data.text());
   if(record.session!==id||record.agent!==agent)return;
   await files.remove(path,{ifMatch:metadata.revision});
 }catch(error){if(error.status!==404)throw error}
}
export async function reconcileSessions({agent,files,candidates,scan,readPage,readSession,removed,signal}){
 const ids=new Set(candidates.filter(id=>typeof id==='string'&&syncId.test(id)));
 let thumbnails;
 if(files&&scan){
   thumbnails=await listSessionFiles(files,thumbnailRoot,'directory','/',signal);
   for(const id of await listSessionFiles(files,'chora-rounds-v2/','directory','/',signal))ids.add(id);
   for(const id of thumbnails)ids.add(id);
   for(const prefix of linkRoots){
     for(const id of await listSessionFiles(files,prefix,'file','.json',signal))ids.add(id);
   }
 }
 if(!ids.size)return;
 await absentFromDirectory(ids,readPage,signal);
 for(const id of ids){
   signal.throwIfAborted();
   try{await readSession(id,signal);continue}
   catch(error){
     if(error.status!==404||error.code!=='NOT_FOUND')throw error;
   }
   signal.throwIfAborted();
   if(files)for(const prefix of linkRoots){
     signal.throwIfAborted();
     await unlinkOwnFile(files,prefix+id+'.json',id,agent);
   }
   signal.throwIfAborted();
   await removed(id);
   if(thumbnails?.has(id)){
     signal.throwIfAborted();
     // The preview member can still be mounting when the directory sync runs.
     try{await files.remove(thumbnailRoot+id,{recursive:true})}
     catch(error){if(error.status!==404)throw error}
   }
 }
}

// Only a complete directory listing proves absence. Never cache a miss across writes.
export async function hasSessionFile(files,path,pages){
 return !!await sessionFileEntry(files,path,pages);
}
export async function sessionFileEntry(files,path,pages){
 if(!files.listFiles)return {path};
 const prefix=path.slice(0,path.lastIndexOf('/')+1),seen=new Set();
 let cursor;
 do{
   const key=JSON.stringify([prefix,cursor]);
   const request=pages?.get(key)??files.listFiles({prefix,limit:100,...cursor?{cursor}:{}});
   pages?.set(key,request);
   const page=await request;
   if(!Array.isArray(page?.entries))throw Error('无法核对会话文件目录');
   const entry=page.entries.find(e=>e.type==='file'&&e.path===path);
   if(entry)return entry;
   cursor=page.nextCursor;
   if(cursor!=null&&(typeof cursor!=='string'||!cursor||seen.has(cursor)))throw Error('会话文件目录分页异常');
   seen.add(cursor);
 }while(cursor);
 return false;
}

export async function draftIndex(files,agent,signal){
 const ids=files?await listSessionFiles(files,draftAnalysisRoot,'file','.json',signal):new Set();
 return async id=>ids.has(id)?(await draftAnalysisRuns(files,id,agent)).runs:[];
}
export async function draftAnalysisRuns(files,session,agent){
 if(!syncId.test(session))throw Error('无效的会话编号。');
 const path=draftAnalysisRoot+session+'.json';
 const {metadata,data}=await files.readFile(path);
 const record=JSON.parse(await data.text());
 if(metadata.path!==path||!metadata.revision||record.session!==session||record.agent!==agent||
    !Array.isArray(record.runs)||!record.runs.every(run=>syncId.test(run)))throw Error('无法核实草稿分析轮次。');
 const links=record.links??[];
 if(!Array.isArray(links)||links.some(link=>!record.runs.includes(link?.run)||typeof link.ref!=='string'))
   throw Error('地图关联无效。');
 return {runs:record.runs,links,revision:metadata.revision};
}
export async function saveDraftAnalysis(files,session,agent,run,ref){
 if(!syncId.test(session)||!syncId.test(run)||!agent)throw Error('分析轮次缺失。');
 const path=draftAnalysisRoot+session+'.json';
 for(let attempt=0;attempt<2;attempt++){
   const prior=await hasSessionFile(files,path)?await draftAnalysisRuns(files,session,agent):{runs:[]};
   if(prior.runs.includes(run))return;
   const links=prior.links??[];
   const record={session,agent,runs:[...prior.runs,run],links:ref?[...links,{run,ref}]:links};
   try{
     await files.writeFile(path,JSON.stringify(record),prior.revision?{ifMatch:prior.revision}:{ifNoneMatch:'*'});
     return;
   }catch(error){if(attempt||![409,412].includes(error.status))throw error}
 }
}

// Match only per-session files owned by this reader. A title or a nearby timestamp is never a link.
export async function operationIndex(files,agent,ref,signal){
 if(!files||!ref||!agent)throw Error('地图记录暂不可用。');
 const roots=[draftAnalysisRoot,'chora-edit-links-v1/','chora-analysis-links-v1/'];
 const indexes=await Promise.all(roots.map(root=>listSessionFiles(files,root,'file','.json',signal)));
 const check=async id=>{
   if(!syncId.test(id))return null;
   const local=indexes[0].has(id)?await draftAnalysisRuns(files,id,agent):{runs:[],links:[]};
   if(local.links.some(link=>link.ref===ref))return local.runs;
   for(const i of [1,2]){
     if(!indexes[i].has(id))continue;
     signal.throwIfAborted();
     const path=roots[i]+id+'.json';
     const {metadata,data}=await files.readFile(path);
     const value=JSON.parse(await data.text());
     if(metadata.path!==path||metadata.mime!=='application/json'||value.session!==id||value.agent!==agent)continue;
     if(i===1?value.ref===ref&&!!value.run:Array.isArray(value.refs)&&value.refs.includes(ref))return local.runs;
   }
   return null;
 };
 check.ids=new Set(indexes.flatMap(index=>[...index]));
 return check;
}
