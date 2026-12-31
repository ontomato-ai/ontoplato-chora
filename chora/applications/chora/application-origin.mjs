import {resourceKey} from '../../portable/resource-key.mjs';
import {snapshot,stored} from './history-reader.mjs';
import {checkedFirst} from './first-record.mjs';

import {hasSessionFile} from './session-sync.mjs';
import {roundParallel} from './snapshot-store.mjs';

const root='chora-source-maps-v1/';
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function read(files,path,listed=false){
 if(!listed&&!await hasSessionFile(files,path))return null;
 try{
   const {metadata,data}=await files.readFile(path);
   if(metadata.path!==path||metadata.mime!=='application/json')throw Error('应用归属文件异常');
   return JSON.parse(await data.text());
 }catch(e){if(e.status!==404)throw e;return null}
}
async function register(files,key,record){
 const path=root+key+'.json';
 try{await files.writeFile(path,JSON.stringify(record),{ifNoneMatch:'*'})}
 catch(e){
   if(e.status!==412)throw e;
   const old=await read(files,path,true);
   if(old?.session!==record.session||old.agent!==record.agent)throw Error('应用来源不唯一');
 }
}
export async function indexApplications(files,actor,session,agent,refs,signal){
 for(const ref of new Set(refs)){
   if(!uuid.test(session)||snapshot.exec(ref)?.[1]!==session)continue;
   const key=await resourceKey(ref,actor);
   signal.throwIfAborted();
   if(!await read(files,root+key+'.json'))await register(files,key,{session,agent,ref});
 }
}
async function* records(files,prefix,signal){
 const seen=new Set();
 let cursor;
 do{
   signal.throwIfAborted();
   const page=await files.listFiles({prefix,limit:100,...cursor&&{cursor}});
   const entries=page.entries.filter(e=>e.type==='file'&&e.path.startsWith(prefix)&&
     e.path.endsWith('.json')&&uuid.test(e.path.slice(prefix.length,-5)));
   // Keep directory order and stop scheduling more pages when the caller finds a match.
   const batchSize=4;
   for(let i=0;i<entries.length;i+=batchSize){
     const batch=await roundParallel(entries.slice(i,i+batchSize),async e=>{
       signal.throwIfAborted();
       return [e.path.slice(prefix.length,-5),await read(files,e.path,true)];
     });
     signal.throwIfAborted();
     yield* batch;
   }
   cursor=page.nextCursor;
   if(cursor&&seen.has(cursor))throw Error('应用来源分页异常');
   seen.add(cursor);
 }while(cursor);
}
export async function applicationOrigin(files,actor,ref,agent,signal){
 if(!stored.test(ref))return null;
 const key=ref.split('-')[1];
 const saved=await read(files,root+key+'.json');
 if(saved){
   if(!uuid.test(saved.session)||saved.agent!==agent||snapshot.exec(saved.ref)?.[1]!==saved.session||
      await resourceKey(saved.ref,actor)!==key)throw Error('应用来源不匹配');
   return saved.session;
 }
 const matches=new Set();
 for await(const [id,r] of records(files,'chora-first-map-v1/',signal)){
   if(!r||r.agent!==agent)continue;
   const first=checkedFirst(r,id,agent);
   const drafts=[first.draft,...first.legacyDrafts??[],...first.schemes?.flatMap(s=>s.drafts)??[]];
   if(drafts.includes('draft-'+key))matches.add(id);
 }
 if(matches.size>1)throw Error('应用来源不唯一');
 if(matches.size)return [...matches][0];
 for await(const [id,r] of records(files,'chora-session-view-v1/',signal)){
   const origin=r?.view?.ref;
   if(r?.agent!==agent||r.session!==id||snapshot.exec(origin)?.[1]!==id)continue;
   if(await resourceKey(origin,actor)===key){
     await register(files,key,{session:id,agent,ref:origin});
     return id;
   }
 }
 return null;
}

export async function verifiedApplicationOrigin(files,api,actor,ref,agent,signal){
 const id=await applicationOrigin(files,actor,ref,agent,signal);
 if(!id)return null;
 signal.throwIfAborted();
 let history;
 try{
   history=await api('/api/assistant/sessions/'+id);
 }catch(error){
   signal.throwIfAborted();
   // A missing source uses the existing single-map flow. Never alter the origin index.
   if(error.status===404&&error.code==='NOT_FOUND')return null;
   throw error;
 }
 if(history.session?.id!==id||history.session.agentId!==agent)throw Error('无法核实来源记录');
 return id;
}

// The application-file namespace already scopes these links to the signed-in user and app.
export async function analysisThread(files,api,origin,agent,signal,create){
 const path='chora-smart-v1/'+origin+'.json';
 const current=await read(files,path);
 if(current){
   const {session,target}=current;
   if(session!==origin||agent!==current.agent||!uuid.test(target)||target===origin)throw Error('分析关联异常');
   let thread;
   try{thread=await api('/api/assistant/sessions/'+target)}
   catch(e){
     if(e.status!==404||e.code!=='NOT_FOUND')throw e;
     const {metadata,data}=await files.readFile(path);
     if(JSON.parse(await data.text()).target!==target||!metadata.revision)throw Error('分析记录已变化');
     await files.remove(path,{ifMatch:metadata.revision});
   }
   if(thread){
     if(thread.session?.id!==target||thread.session.agentId!==agent)throw Error('分析记录归属异常');
     return target;
   }
 }
 if(!create)return null;
 signal.throwIfAborted();
 const target=await create();
 if(!uuid.test(target)||target===origin)throw Error('未能创建分析记录');
 await files.writeFile(path,JSON.stringify({session:origin,agent,target}),{ifNoneMatch:'*'});
 return target;
}
