import {roundKey,validConversationImage,validRoundImage,versionOf} from './conversation-image-store.mjs';

const root='chora-conversation-images-v1';
const id=/^[\w-]+$/;
const suffixPattern=/^[a-f0-9]{8}-[a-f0-9]{3}$/;
const digestPattern=/^[a-f0-9]{64}$/;
const shaFile=/^[a-f0-9]{64}\.json$/;
const recordLimit=1024*1024+4096;
const directory=(...parts)=>[root,...parts].join('/');

function imagePath(session,run,ref){
  if(!ref?.startsWith(session+'.'+run+'.'))return null;
  const parts=ref.split('.');
  const [,,suffix,digest]=parts;
  const file=digest+'.json';
  return parts.length===4&&suffixPattern.test(suffix)&&shaFile.test(file)?directory(session,run,suffix,file):null;
}
function roundPath(session,stepId,digest){
  return id.test(session)&&id.test(stepId)&&digestPattern.test(digest)?directory(session,'rounds',stepId+'-'+digest+'.json'):null;
}

// History has no local image store or writer. Keep only concurrent file reads.
export function roundReader(files,life,report){
  const pending=new Map();
  return {async getRound(session,stepId,digest){
    if(life.aborted||!files||!roundPath(session,stepId,digest))return null;
    const key=roundKey(session,stepId,digest);
    if(!pending.has(key))pending.set(key,readRoundFile(files,session,stepId,digest,report)
      .finally(()=>pending.delete(key)));
    const result=await pending.get(key);
    return life.aborted?null:result;
  }};
}

async function readRoundFile(files,session,stepId,digest,report){
    try{
      const path=roundPath(session,stepId,digest);
      if(!path)return null;
      const {data,metadata}=await files.readFile(path);
      if(metadata.mime!=='application/json'||data.size>recordLimit)return null;
      const preview=JSON.parse(await data.text());
      if(!validRoundImage(preview)||preview.session!==session||preview.stepId!==stepId||preview.digest!==digest)return null;
      const {image,layoutVersion}=preview;
      const result={session,stepId,digest,image,...versionOf(preview)>=2?{layoutVersion}:{}};
      return result;
    }catch(error){
      if(error.status!==404)report('读取',error);
      return null;
    }
  }

async function find(files,session,run,{ref,suffix}){
  if(ref)return imagePath(session,run,ref);
  if(!suffixPattern.test(suffix))return null;
  const prefix=directory(session,run,suffix)+'/';
  const {entries,nextCursor}=await files.listFiles({prefix,limit:2});
  if(nextCursor||entries.length!==1)return null;
  const [entry]=entries;
  return entry.type==='file'&&entry.path.startsWith(prefix)&&shaFile.test(entry.path.slice(prefix.length))?entry.path:null;
}

export function syncedConversationImages(local,files,report){
  const removed=new Set(),uploads=new Map(),reads=new Map(),written=new Map();
  let closed=false;
  function upload(preview){
    const [session,run]=preview.ref.split('.');
    if(!files||closed||removed.has(session)||(written.get(preview.ref)??0)>=(versionOf(preview)))return Promise.resolve();
    if(uploads.has(preview.ref))return uploads.get(preview.ref);
    const payload=JSON.stringify(preview);
    if(new Blob([payload]).size>recordLimit)return Promise.resolve();
    const path=imagePath(session,run,preview.ref);
    const task=files.writeFile(path,payload,{ifNoneMatch:'*'})
      .catch(async error=>{
        if(error.status!==412)throw error;
        if(versionOf(preview)<2)return;
        const {metadata,data}=await files.readFile(path);
        if(!metadata.revision||data.size>recordLimit||metadata.mime!=='application/json')return;
        const old=JSON.parse(await data.text());
        if(closed||removed.has(session)||versionOf(old)>=versionOf(preview)||!validConversationImage(old)||old.ref!==preview.ref)return;
        await files.writeFile(path,payload,{ifMatch:metadata.revision});
      })
      .then(()=>written.set(preview.ref,versionOf(preview)))
      .catch(error=>report('保存',error))
      .finally(()=>uploads.delete(preview.ref));
    uploads.set(preview.ref,task);
    return task;
  }
  async function readRemote(session,run,candidate){
    try{
      const path=await find(files,session,run,candidate);
      if(!path)return null;
      const {data,metadata}=await files.readFile(path);
      if(metadata.mime!=='application/json'||data.size>recordLimit)return null;
      const preview=JSON.parse(await data.text());
      if(!validConversationImage(preview)||path!==imagePath(session,run,preview.ref))return null;
      const {ref,title,image,layoutVersion}=preview;
      written.set(ref,versionOf(preview));
      return {ref,title,image,...versionOf(preview)>=2?{layoutVersion}:{}};
    }catch(error){
      if(error.status!==404)report('读取',error);
      return null;
    }
  }
  function uploadRound(preview){
    const {session,stepId,digest}=preview;
    const key=roundKey(session,stepId,digest);
    if(!files||closed||removed.has(session)||(written.get(key)??0)>=versionOf(preview))return Promise.resolve();
    if(uploads.has(key))return uploads.get(key);
    const payload=JSON.stringify(preview);
    if(new Blob([payload]).size>recordLimit)return Promise.resolve();
    const path=roundPath(session,stepId,digest);
    if(!path)return Promise.resolve();
    const task=files.writeFile(path,payload,{ifNoneMatch:'*'})
      .catch(async error=>{
        if(error.status!==412)throw error;
        if(versionOf(preview)<2)return;
        const {metadata,data}=await files.readFile(path);
        if(!metadata.revision||data.size>recordLimit||metadata.mime!=='application/json')return;
        const old=JSON.parse(await data.text());
        if(closed||removed.has(session)||versionOf(old)>=versionOf(preview)||!validRoundImage(old)||
          old.session!==session||old.stepId!==stepId||old.digest!==digest)return;
        await files.writeFile(path,payload,{ifMatch:metadata.revision});
      })
      .then(()=>written.set(key,versionOf(preview)))
      .catch(error=>report('保存',error))
      .finally(()=>uploads.delete(key));
    uploads.set(key,task);
    return task;
  }
  async function readRemoteRound(session,stepId,digest){
    const result=await readRoundFile(files,session,stepId,digest,report);
    if(result){
      written.set(roundKey(session,stepId,digest),versionOf(result));
      void local.putRound?.(result);
    }
    return result;
  }
  return {
    async get(session,run,candidate){
      if(!id.test(session)||!id.test(run)||removed.has(session)||closed)return null;
      const cached=await local.get(session,run,candidate);
      if(closed||removed.has(session))return null;
      if(cached){
        if(versionOf(cached)>=3)void upload(cached);
        else await upload(cached);
        return cached;
      }
      if(!files)return null;
      const key=JSON.stringify([session,run,candidate.ref??candidate.suffix]);
      if(!reads.has(key))reads.set(key,readRemote(session,run,candidate).finally(()=>reads.delete(key)));
      const result=await reads.get(key);
      return !closed&&!removed.has(session)?result:null;
    },
    async put(preview,signal){
      if(!validConversationImage(preview)||signal?.aborted||closed||removed.has(preview.ref.split('.')[0]))return;
      await Promise.all([local.put(preview,signal),upload(preview)]);
    },
    async getRound(session,stepId,digest,{immutable=false}={}){
      if(!id.test(session)||!id.test(stepId)||!digestPattern.test(digest)||removed.has(session)||closed)return null;
      const cached=await local.getRound?.(session,stepId,digest);
      if(closed||removed.has(session))return null;
      if(cached){
        if(!immutable)void uploadRound(cached);
        return cached;
      }
      if(!files)return null;
      const key=roundKey(session,stepId,digest);
      if(!reads.has(key))reads.set(key,readRemoteRound(session,stepId,digest).finally(()=>reads.delete(key)));
      const result=await reads.get(key);
      return !closed&&!removed.has(session)?result:null;
    },
    async putRound(preview,signal){
      if(!validRoundImage(preview)||signal?.aborted||closed||removed.has(preview.session))return;
      await Promise.all([local.putRound?.(preview,signal),uploadRound(preview)]);
    },
    async clearSession(session){
      if(!id.test(session))return;
      removed.add(session);
      await Promise.all([local.clearSession(session),...Array.from(uploads)
        .filter(([ref])=>ref.startsWith(session+'.')||ref.startsWith('round:'+session+':'))
        .map(([,task])=>task)]);
      if(!files||closed)return;
      try{
        const prefix=directory(session)+'/';
        if(files.listFiles){
          const page=await files.listFiles({prefix,limit:1});
          if(!page.entries.length&&!page.nextCursor)return;
        }
        await files.remove(directory(session),{recursive:true});
      }
      catch(error){if(error.status!==404)report('清理',error)}
    },
    close(){closed=true;local.close()}
  };
}
