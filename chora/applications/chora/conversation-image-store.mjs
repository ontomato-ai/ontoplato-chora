const databaseName='chora-conversation-images-v1';
const storeName='images';
const reference=/^[\w-]+\.[\w-]+\.[a-f0-9]{8}-[a-f0-9]{3}\.[a-f0-9]{64}$/;
const idPattern=/^[\w-]+$/;
const digestPattern=/^[a-f0-9]{64}$/;
const jpeg=/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const imageLimit=1024*1024;
const entryLimit=160;

function openImages(indexedDB){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(databaseName,1);
    request.onupgradeneeded=()=>{
      const images=request.result.createObjectStore(storeName,{keyPath:['owner','ref']});
      images.createIndex('run',['owner','session','run']);
      images.createIndex('session',['owner','session']);
      images.createIndex('saved',['owner','saved']);
    };
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>db.close();
      resolve(db);
    };
    request.onerror=()=>reject(request.error);
  });
}

function transaction(db,mode,work){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,mode);
    const request=work(tx.objectStore(storeName));
    tx.oncomplete=()=>resolve(request?.result);
    tx.onabort=()=>reject(tx.error??Error('会话地图缩略图存储已中止。'));
  });
}

export const versionOf=preview=>Number.isSafeInteger(preview?.layoutVersion)&&preview.layoutVersion>0?preview.layoutVersion:1;
export const roundKey=(session,stepId,digest)=>`round:${session}:${stepId}:${digest}`;
export function validConversationImage(preview){
  return typeof preview?.ref==='string'&&reference.test(preview.ref)&&
    typeof preview.title==='string'&&typeof preview.image==='string'&&
    preview.image.length<=imageLimit&&jpeg.test(preview.image);
}
export function validRoundImage(preview){
  return typeof preview?.session==='string'&&idPattern.test(preview.session)&&
    typeof preview?.stepId==='string'&&idPattern.test(preview.stepId)&&
    typeof preview?.digest==='string'&&digestPattern.test(preview.digest)&&
    typeof preview?.image==='string'&&preview.image.length<=imageLimit&&jpeg.test(preview.image);
}

export function conversationImageStore(account,{indexedDB=globalThis.indexedDB,range=globalThis.IDBKeyRange,now=Date.now}={}){
  let connection;
  let closed=false;
  const removed=new Set();
  async function use(work,fallback){
    if(closed||!indexedDB||!range)return fallback;
    try{
      const owner=await account();
      if(!owner||closed)return fallback;
      const db=await (connection??=openImages(indexedDB));
      if(closed)return fallback;
      return await work(db,JSON.stringify([owner.domainId,owner.id]));
    }catch{
      // Storage can be denied or full. The original map and the memory cache still work.
      return fallback;
    }
  }
  return {
    get(session,run,candidate){
      return use(async (db,owner)=>{
        if(removed.has(session))return null;
        const rows=await transaction(db,'readonly',images=>candidate.ref?
          images.get([owner,candidate.ref]):
          images.index('run').getAll([owner,session,run]));
        const matches=(Array.isArray(rows)?rows:[rows]).filter(row=>validConversationImage(row)&&
          row.ref.startsWith(session+'.'+run+'.')&&(!candidate.suffix||candidate.suffix===row.ref.split('.')[2]));
        if(matches.length!==1||removed.has(session))return null;
        const {ref,title,image,layoutVersion}=matches[0];
        return {ref,title,image,...versionOf({layoutVersion})>=2?{layoutVersion}:{}};
      },null);
    },
    put(preview,signal){
      if(!validConversationImage(preview))return Promise.resolve(false);
      const [session,run]=preview.ref.split('.');
      return use(async (db,owner)=>{
        if(removed.has(session)||signal?.aborted)return false;
        await transaction(db,'readwrite',images=>{
          images.put({...preview,owner,session,run,saved:now()});
          let count=0;
          const cursor=images.index('saved').openCursor(range.bound([owner,0],[owner,Number.MAX_SAFE_INTEGER]),'prev');
          cursor.onsuccess=()=>{
            const row=cursor.result;
            if(!row)return;
            if(++count>entryLimit)row.delete();
            row.continue();
          };
        });
        return true;
      },false);
    },
    getRound(session,stepId,digest){
      if(!idPattern.test(session)||!idPattern.test(stepId)||!digestPattern.test(digest))return Promise.resolve(null);
      const ref=roundKey(session,stepId,digest);
      return use(async (db,owner)=>{
        if(removed.has(session))return null;
        const row=await transaction(db,'readonly',images=>images.get([owner,ref]));
        if(!validRoundImage(row)||row.session!==session||row.stepId!==stepId||row.digest!==digest)return null;
        const {image,layoutVersion}=row;
        return {session,stepId,digest,image,...versionOf({layoutVersion})>=2?{layoutVersion}:{}};
      },null);
    },
    putRound(preview,signal){
      if(!validRoundImage(preview))return Promise.resolve(false);
      const {session,stepId,digest}=preview;
      const ref=roundKey(session,stepId,digest);
      return use(async (db,owner)=>{
        if(removed.has(session)||signal?.aborted)return false;
        await transaction(db,'readwrite',images=>{
          images.put({...preview,ref,owner,session,run:'rounds',saved:now()});
          let count=0;
          const cursor=images.index('saved').openCursor(range.bound([owner,0],[owner,Number.MAX_SAFE_INTEGER]),'prev');
          cursor.onsuccess=()=>{
            const row=cursor.result;
            if(!row)return;
            if(++count>entryLimit)row.delete();
            row.continue();
          };
        });
        return true;
      },false);
    },
    clearSession(session){
      removed.add(session);
      return use((db,owner)=>transaction(db,'readwrite',images=>{
        const cursor=images.index('session').openCursor(range.only([owner,session]));
        cursor.onsuccess=()=>{
          const row=cursor.result;
          if(!row)return;
          row.delete();
          row.continue();
        };
      }));
    },
    close(){
      closed=true;
      void connection?.then(db=>db.close(),()=>{});
    }
  };
}
