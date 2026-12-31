import {roundIndex} from './snapshot-store.mjs';
import {sessionFileEntry} from './session-sync.mjs';
import {hiddenVerificationTurn,analysisPath,storedMapLinks,historyPrompt} from './result.mjs';
export {indexedTurns,validId,stored,snapshot,content,historyTurns,savedSources};
const validId=x=>typeof x==='string'&&/^[\w-]+$/.test(x);
const stored=/^(draft|board|live)-[a-f0-9]{32}$/;
const snapshot=/^([\w-]+)\.([\w-]+)\.([a-f0-9]{8}-[a-f0-9]{3})\.([a-f0-9]{64})$/;
const content=m=>typeof m.content==='string'?m.content:
  Array.isArray(m.content)?m.content.filter(p=>p.type==='text').map(p=>p.text).join(''):'';

export function observedRef(message,session,agent,paths){
 if(message.role!=='toolResult'||message.toolName!=='observe_display'||message.isError)return null;
 let observation;
 try{observation=JSON.parse(content(message))}catch{return null}
 const target=observation?.current?.target;
 if(observation?.current?.known!==true||observation?.status!=='observed'||observation.reason!=='current_display'||target?.kind!=='page')return null;
 const state=target.state;
 if(!state||typeof state.sourceRef!=='string'||typeof target.url!=='string')return null;
 const page=target.url.split('?')[0];
 if(!paths.includes(page))return null;
 const app=/^\/applications\/(app-[a-z0-9-]+)\/workbench$/.exec(page)?.[1];
 if(target.pageKey==='chora-spatial-workbench'||(app&&target.pageKey===app+':workbench')){
   if(state.agentId!==agent||state.sessionId!==session)return null;
 }else if(!page.endsWith('/map')||!Object.hasOwn(state,'editorState'))return null;
 const ref=state.sourceRef;
 return stored.test(ref)||snapshot.test(ref)?ref:null;
}

function indexedTurns(history){
 const turns=new Map();
 for(const record of history.messages){
   if(!validId(record.runId))continue;
   if(!turns.has(record.runId))turns.set(record.runId,[]);
   turns.get(record.runId).push(record);
 }
 return [...turns].map(([run,records],index)=>({run,records,turn:index+1})).reverse();
}

async function historyTurns(api,path,session,agent,signal,directory=false,includeAll=false,capture){
 const pages=[],seen=new Set();
 let cursor;
 do{
   signal.throwIfAborted();
   const history=await api(path+(cursor?'?before='+encodeURIComponent(cursor):''));
   if(history.session?.id!==session||history.session.agentId!==agent||!Array.isArray(history.messages))
     throw Error('会话归属不匹配。');
   if(directory&&history.messages.some(item=>!item?.message?.role||
      item.message.role==='user'&&(!validId(item.runId)||!content(item.message).trim())))
     throw Error('会话轮次不完整。');
   pages.push(history.messages);
   cursor=history.page?.olderCursor;
   if(cursor&&(typeof cursor!=='string'||seen.has(cursor)))throw Error('历史分页异常。');
   seen.add(cursor);
 }while(cursor);
 const records=pages.reverse().flat();
 capture?.(records);
 return indexedTurns({messages:includeAll?records:records.filter(m=>!hiddenVerificationTurn(session,m.runId))});
}

// Permission checks need the references even when the map catalogue no longer lists them.
const published=/^(?:live|board)-[a-f0-9]{32}$/;
async function savedSources(files,session,agent,cache,onPresent){
 if(!files)return {refs:[]};
 try{
   const path=analysisPath(session);
   const entry=await sessionFileEntry(files,path);
   if(!entry){cache?.delete(path);return {refs:[]}}
   onPresent?.();
   const known=cache?.get(path);
   if(entry.revision&&known?.revision===entry.revision&&known.agent===agent&&known.files===files)
     return known.record;
   const {metadata,data}=await files.readFile(path);
   const record=JSON.parse(await data.text());
   if(record.session!==session||record.agent!==agent||!Array.isArray(record.refs)||
      !record.refs.every(ref=>typeof ref==='string'&&published.test(ref)))throw Error('无法核实分析来源');
   const value={refs:record.refs,revision:metadata.revision,frames:record.frames??[]};
   if(entry.revision&&metadata.revision===entry.revision)
     cache?.set(path,{files,agent,revision:entry.revision,record:value});
   return value;
 }catch(error){if(error.status===404)return {refs:[]};throw error}
}
export async function rememberAnalysis(files,session,agent,ref,frame){
 if(!files||!published.test(ref)||!validId(agent))throw Error('无法记录分析来源');
 for(let attempt=0;attempt<2;attempt++){
   const {refs,revision,frames=[]}=await savedSources(files,session,agent);
   if(!Array.isArray(frames)||frame&&(!validId(frame.run)||frame.ref!==ref||frame.schema!==1))throw Error('无效地图回放记录');
   if(refs.includes(ref)&&(!frame||frames.some(f=>f.run===frame.run)))return;
   const record={session,agent,refs:[...new Set([...refs,ref])],frames:frame?[...frames,frame]:frames};
   try{
     await files.writeFile(analysisPath(session),JSON.stringify(record),
       revision==null?{ifNoneMatch:'*'}:{ifMatch:revision});
     return;
   }catch(error){if(attempt||![409,412].includes(error.status))throw error}
 }
}
// One verified file read per access check. Keep grants and message bodies out of this work.
export function analysisWork(api,files,session,agent,paths,signal,cache){
 if(!validId(session)||!validId(agent))throw Error('会话标识缺失');
 signal.throwIfAborted();
 const observe=task=>task.then(value=>{signal.throwIfAborted();return {value}}).catch(error=>({error}));
 // Start snapshot page discovery alongside the confirmed link read. Never reuse grants.
 let pages,records,links;
 const saved=savedSources(files,session,agent,cache,()=>{
   signal.throwIfAborted();
   pages=observe(roundIndex(files,session,agent,cache));
 });
 const index=saved.then(async record=>{
   signal.throwIfAborted();
   links=record.refs;
   if(!record.frames)return [];
   if(!Array.isArray(record.frames))throw Error('无法核实地图回放记录');
   const result=await pages;
   if(result.error)throw result.error;
   return [...record.frames,...result.value];
 });
 // Only hand off the panel's own complete projection. Never export raw API messages.
 function match(history){
   const original=records;
   records=undefined;
   if(signal.aborted||!links||!original||history?.session?.id!==session||history.session.agentId!==agent||
      !Array.isArray(history.messages)||history.messages.length!==original.length)return;
   if(original.some((m,i)=>{
     const row=history.messages[i];
     return !row||m.runId!==row.runId||m.id!==row.id||m.message?.role!==row.message?.role||
       m.message?.toolName!==row.message?.toolName||m.message?.isError!==row.message?.isError||
       content(m.message)!==content(row.message);
   }))return;
   return {session,agent,messages:history.messages,refs:[...links]};
 }
 const refs=analysisSources(api,files,session,agent,paths,signal,saved,rows=>{records=rows});
 return {refs:observe(refs),index:observe(index),match};
}
export async function analysisSources(api,files,session,agent,paths,signal,savedRead,capture){
 if(!validId(session)||!validId(agent))throw Error('会话标识缺失');
 const [turns,saved]=await Promise.all([
   historyTurns(api,'/api/assistant/sessions/'+session,session,agent,signal,false,true,capture),savedRead??savedSources(files,session,agent)
 ]);
 const refs=new Set(saved.refs);
 for(const {records} of turns){
   for(const {message,runId} of records){
     const ref=observedRef(message,session,agent,paths);
     if(published.test(ref))refs.add(ref);
     if(message.role!=='assistant')continue;
     for(const [,url] of storedMapLinks({sessionId:session,runId,text:content(message)},session,paths)){
       const linked=url.split('?sourceRef=')[1];
       if(published.test(linked))refs.add(linked);
     }
   }
 }
 return [...refs];
}

// Directory metadata only. Keep questions, map snapshots and answers inside the reader.
export async function sessionPurpose(api,session,agent,signal,draftRuns=[],pending){
 if(!validId(session)||!validId(agent))throw Error('会话标识缺失');
 const [turns,runs]=await Promise.all([
   historyTurns(api,'/api/assistant/sessions/'+session,session,agent,signal,true),pending??draftRuns
 ]);
 signal.throwIfAborted();
 if(!Array.isArray(runs))throw Error('无法核实草稿轮次');
 let edits=0,analysis=0,questions=0,firstKind;
 for(const {records} of turns.reverse()){
   for(const {message,runId} of records){
     if(message.role!=='user')continue;
     const kind=historyPrompt(content(message))?.kind;
     const group=['design','edit','stats','cards'].includes(kind)?'edit':
       runs.includes(runId)||['mapQuestion','pointFacts','comparison','changeFacts'].includes(kind)?'analysis':'main';
     firstKind??=group;
     if(group==='edit')edits++;
     else if(group==='analysis')analysis++;
     else questions++;
   }
 }
 return {group:questions?'main':analysis?'analysis':edits?'edit':'main',firstKind,edits,analysis,...pending?{draftChecked:true}:{}};
}
