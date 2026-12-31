import {identity,digest} from '../../portable/protocol.mjs';
import {catalogue} from '../../portable/new-map.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

import {receipt} from './design-context.mjs';
import {readable,sourceTypes,unrestricted} from './preview-access.mjs';
import {writePrivate} from './private-write.mjs';

function businessText(entry){
 const content=entry?.message?.content;
 const text=typeof content==='string'?content:Array.isArray(content)?
   content.filter(p=>p.type==='text'&&typeof p.text==='string').map(p=>p.text).join(''):'';
 // Never forward artifact links, tool traces, or private reasoning to the next conversation.
 return text.replace(/\[([^\]\n]*)\]\([^)]+\)/g,'$1').replace(/(?:https?:\/\/|\/?#?\/applications\/|sourceRef=)\S+/g,'').trim();
}
const validId=id=>typeof id==='string'&&/^[\w-]+$/.test(id);
async function groupsFor(api,head,path,signal){
 const pages=[head.messages],seen=new Set();
 let cursor=head.page?.olderCursor;
 while(cursor){
   signal.throwIfAborted();
   if(seen.has(cursor))throw Error('会话分页异常');
   seen.add(cursor);
   const page=await api(path+'?before='+encodeURIComponent(cursor));
   if(page.session.id!==head.session.id||page.session.agentId!==head.session.agentId)throw Error('归属变化');
   pages.push(page.messages);
   cursor=page.page?.olderCursor;
 }
 const rows=pages.reverse().flat();
 return rows.filter(r=>r.message?.role==='user').map(({runId:run})=>({run,records:rows.filter(row=>row.runId===run)}));
}
export async function checkBackup(api,actor,turns=[]){
 if(!sameConfig(actor,await identity(api)))throw Error('账号或域变化');
 const permissions=await api('/api/data-query/user/getEffectivePermissions',{method:'POST',body:{userId:actor.id}});
 if(!unrestricted(permissions.data?.effectiveDataPermission))throw Error('当前数据权限不足');
 const types=[...new Set(turns.flatMap(row=>sourceTypes(row.config)))];
 if(types.length&&!await readable(api,types,await catalogue(api)))throw Error('来源权限已变化');
 if(!sameConfig(actor,await identity(api)))throw Error('账号或域变化');
}
const folder=async actor=>'chora-demo-v1/'+await digest(JSON.stringify([actor.domainId,actor.id]))+'/';
export async function listBackups(api,files,actor){
 await checkBackup(api,actor);
 const prefix=await folder(actor),result=[],seen=new Set();
 let cursor;
 do{
   const page=await files.listFiles({prefix,limit:100,...cursor&&{cursor}});
   for(const entry of page.entries){
     const m=/^(\d{13})-([\w-]+)-([a-f0-9]{64})\.json$/.exec(entry.path.slice(prefix.length));
     if(m&&entry.path.startsWith(prefix)&&entry.revision)result.push({...entry,stamp:Number(m[1]),session:m[2],sha:m[3]});
   }
   cursor=page.nextCursor;
   if(cursor&&seen.has(cursor))throw Error('分页异常');
   seen.add(cursor);
 }while(cursor);
 return result.sort((a,b)=>b.stamp-a.stamp);
}

function safe(value){
 if(typeof value!=='string'||!value.trim()||/Bearer\s+|(?:token|password|api[_-]?key|cookie|密码|密钥)\s*[:=：]|【Chora 续问资料/.test(value))
   throw Error('该轮含未支持的内容');
 return value;
}
async function snapshot(api,session,signal){
 const path='/api/assistant/sessions/'+session;
 const head=await api(path);
 const agent=head.session?.agentId;
 if(!validId(agent)||head.session.id!==session)throw Error('无法核对原会话');
 const groups=await groupsFor(api,head,path,signal);
 const turns=[];
 for(const {run,records} of groups){
   if(!validId(run))throw Error('无效轮次');
   const response=await api(path+'/runs/'+run);
   const result=await receipt(api,{sessionId:session,runId:run});
   const answer=records.find(m=>m.id===response.run.answerMessageId&&m.message.role==='assistant');
   if(!answer||response.run.id!==run||response.run.sessionId!==session||![2,3].includes(result.version))
     throw Error('未完成的制图轮次');
   const prior=turns.at(-1);
   if(result.continuationOf&&result.continuationOf!==prior?.run)throw Error('追问缺少前序版本');
   const question=safe(result.question);
   const prompt=result.continuationOf?prior.question+'\n'+question:question;
   turns.push({run,question,prompt,answer:safe(businessText(answer)),config:result.config,version:result.version,
     facts:result.facts,sourceHash:result.f.sha256});
 }
 if(!turns.length)throw Error('没有可备份的地图');
 const next=await api(path);
 if(next.session.updatedAt!==head.session.updatedAt||next.session.id!==session||next.session.agentId!==agent)
   throw Error('会话已变化');
 return {session,agent,turns};
}
export async function saveBackup(api,files,actor,session,signal){
 if(!validId(session))throw Error('原会话标识无效');
 await checkBackup(api,actor);
 const entry={format:1,actor,...await snapshot(api,session,signal)};
 const verify=async()=>{signal.throwIfAborted();await checkBackup(api,actor,entry.turns);signal.throwIfAborted()};
 const sha=await digest(JSON.stringify(entry)),prefix=await folder(actor);
 const existing=(await listBackups(api,files,actor)).find(row=>row.sha===sha);
 if(existing){await restoreBackup(api,files,actor,existing);return existing}
 const path=prefix+Date.now()+'-'+session+'-'+sha+'.json';
 const {revision}=await writePrivate(files,path,entry,null,verify);
 return {path,revision,sha,session};
}
export async function restoreBackup(api,files,actor,row){
 await checkBackup(api,actor);
 if(!row.path.startsWith(await folder(actor)))throw Error('备份归属变化');
 const {metadata,data}=await files.readFile(row.path);
 const text=await data.text();
 if(metadata.revision!==row.revision||await digest(text)!==row.sha)throw Error('备份校验失败');
 const entry=JSON.parse(text);
 if(entry.format!==1||entry.session!==row.session||!sameConfig(entry.actor,actor)||!entry.turns?.length)
   throw Error('无法核对备份');
 await checkBackup(api,actor,entry.turns);
 return entry;
}
