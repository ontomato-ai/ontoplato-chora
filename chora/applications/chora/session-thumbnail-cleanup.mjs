import {setTimeout as delay} from 'node:timers/promises';

const thumbnailRoot='chora-conversation-images-v1/';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const suffix=/^[a-f0-9]{8}-[a-f0-9]{3}\/[a-f0-9]{64}\.json$/;
const fileRevision=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const code=error=>error.reason??error.code??error.info;

async function* directory(api,endpoint,use,prefix,signal){
  let cursor;
  const seen=new Set();
  do{
    signal?.throwIfAborted();
    const query=new URLSearchParams({use,prefix,limit:'100',...cursor&&{cursor}});
    const page=await api(endpoint+'?'+query);
    if(!Array.isArray(page?.entries)||page.nextCursor!=null&&
      (typeof page.nextCursor!=='string'||seen.has(page.nextCursor)))throw Error('应用文件目录响应无效。');
    yield* page.entries;
    cursor=page.nextCursor;
    if(cursor)seen.add(cursor);
  }while(cursor);
}

async function missingSession(api,session){
  try{
    await api('/api/assistant/sessions/'+session);
    return false;
  }catch(error){
    if(error.status===404&&code(error)==='NOT_FOUND')return true;
    throw error;
  }
}

async function* files(api,endpoint,use,session,signal){
  const prefix=thumbnailRoot+session+'/';
  for await(const run of directory(api,endpoint,use,prefix,signal)){
    if(run.type!=='directory'||!run.path.startsWith(prefix)||!run.path.endsWith('/')||!uuid.test(run.path.slice(prefix.length,-1)))continue;
    for await(const map of directory(api,endpoint,use,run.path,signal)){
      if(map.type!=='directory'||!map.path.startsWith(run.path)||!/^([a-f0-9]{8}-[a-f0-9]{3})\/$/.test(map.path.slice(run.path.length)))continue;
      for await(const file of directory(api,endpoint,use,map.path,signal)){
        if(file.type==='file'&&file.mime==='application/json'&&file.path.startsWith(map.path)&&
          suffix.test(file.path.slice(run.path.length))&&fileRevision.test(file.revision))yield file;
      }
    }
  }
}

export async function sweepSessionThumbnails(api,{appId,use='workbench',session,signal}){
  if(!/^app-[a-z0-9-]+$/.test(appId)||session!==undefined&&!uuid.test(session))throw Error('应用或会话标识无效。');
  const endpoint='/api/application-files/'+appId;
  const sessions=[];
  for await(const entry of directory(api,endpoint,use,thumbnailRoot,signal)){
    if(entry.type!=='directory'||!entry.path.startsWith(thumbnailRoot)||!entry.path.endsWith('/'))continue;
    const id=entry.path.slice(thumbnailRoot.length,-1);
    if(uuid.test(id)&&(!session||id===session))sessions.push(id);
  }
  const results={checked:sessions.length,removed:0,conflicts:0,failures:0};
  for(const id of sessions){
    signal?.throwIfAborted();
    try{
      if(!await missingSession(api,id))continue;
      for await(const file of files(api,endpoint,use,id,signal)){
        signal?.throwIfAborted();
        try{
          await api(endpoint+'/remove?'+new URLSearchParams({use}),{
            method:'POST',body:{path:file.path,ifMatch:file.revision}
          });
          results.removed++;
        }catch(error){
          if(error.status===404&&code(error)==='FILE_NOT_FOUND')continue;
          if(error.status===412){results.conflicts++;continue}
          throw error;
        }
      }
    }catch(error){
      signal?.throwIfAborted();
      if(error.status===401)throw error;
      results.failures++;
    }
  }
  return results;
}

export async function runSessionThumbnailCleanup(api,options,{interval=15000,signal,report=()=>{}}={}){
  if(!Number.isSafeInteger(interval)||interval<1000)throw Error('清理间隔至少为 1 秒。');
  try{
    while(!signal?.aborted){
      try{report(await sweepSessionThumbnails(api,{...options,signal}))}
      catch(error){
        if(signal?.aborted||error.status===401||error.status===403)throw error;
        report({failures:1,error:code(error)??error.name});
      }
      await delay(interval,undefined,{signal});
    }
  }catch(error){if(!signal?.aborted)throw error}
}
