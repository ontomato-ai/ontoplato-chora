import {ensure,same,sha256} from './plan.mjs';
import {definitions} from '../geo-agent/agent-path.mjs';
import {journalFile} from '../portable/edit-journal.mjs';
import {domainViewer} from '../portable/viewer-id.mjs';

const workspace='domain-package:chora-workspace:ChoraMapEditor';
const digest=value=>sha256(JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
 ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
async function directory(api,path,query,field){
 const seen=new Set(),rows=new Map();
 let cursor;
 do{
   const params=new URLSearchParams(query);
   if(cursor)params.set('cursor',cursor);
   const page=await api(path+'?'+params);
   ensure(Array.isArray(page?.[field]),'保护目录读取失败');
   for(const item of page[field]){
     ensure(typeof item.id==='string'&&item.id&&!rows.has(item.id),'保护目录身份异常');
     rows.set(item.id,item);
   }
   cursor=page.nextCursor;
   ensure(cursor==null||typeof cursor==='string'&&cursor&&!seen.has(cursor),'保护目录分页异常');
   seen.add(cursor);
 }while(cursor);
 return [...rows.values()].sort((a,b)=>a.id.localeCompare(b.id));
}

async function maps(api,{appId,before,verifyAbsentJournal}){
 const projections=[],journals=[];
 for(const componentId of [domainViewer,workspace]){
   const items=await directory(api,'/api/product-projections',{componentId,scope:'all',limit:'50'},'items');
   for(const {id,revision} of items){
     if(!id.startsWith('chora-'))continue;
     const {projection:p}=await api('/api/product-projections/'+encodeURIComponent(id));
     ensure(p.id===id&&p.componentId===componentId&&String(p.domainId)===before.domainId&&
       Number.isSafeInteger(revision)&&revision===p.revision,'地图归属或修订异常');
     projections.push(await digest(p));
     if(!id.startsWith('chora-edit-'))continue;
     const path=journalFile(id);
     let file;
     try{
       file=await api('/api/application-files/'+encodeURIComponent(appId)+'/files/'+path+'?use=workbench');
     }catch(error){
       if(error.status!==404||(error.code??error.reason)!=='FILE_NOT_FOUND'||typeof verifyAbsentJournal!=='function'||
          await verifyAbsentJournal(appId,path)!==true)throw error;
       journals.push(await digest(['verified absent',path]));
       continue;
     }
     ensure(file?.path===path&&Array.isArray(file.items),'编辑历史不可验证');
     journals.push(await digest(file));
   }
 }
 return {maps:await digest(projections),history:await digest(journals),projections:projections.length,journals:journals.length};
}

async function sessions(api,agentId){
 const path='/api/assistant/sessions';
 const rows=await directory(api,path,{agentId,limit:'30'},'sessions');
 const records=[];
 for(const {id} of rows){
   ensure(/^[a-zA-Z0-9_-]+$/.test(id),'会话标识异常');
   const {session,messages,pendingQuestions}=await api(path+'/'+id);
   ensure(session.id===id&&session.agentId===agentId&&Array.isArray(messages)&&
     Array.isArray(pendingQuestions)&&!pendingQuestions.length,'会话归属或状态异常');
   records.push(await digest([session,messages]));
 }
 return {sessions:await digest(records),conversations:records.length};
}

async function permissions(api,appId){
 const post=async(path,body)=>{
   const result=await api('/api/data-query/'+path,{method:'POST',body});
   ensure(result?.data!=null&&(!result.kind||result.kind==='success'),'共享授权读取失败');
   return result.data;
 };
 const policies=[],members=new Set();
 let pages;
 for(let pageNum=1;pageNum===1||pageNum<=pages;pageNum++){
   const page=await post('post/getPostInfoPage',{pageNum,pageSize:50,cdt:''});
   pages??=page.totalPages;
   ensure(Number.isSafeInteger(pages)&&pages>=0&&pages===page.totalPages&&Array.isArray(page.data)&&
     (!pages||page.data.length),'授权目录分页异常');
   for(const p of page.data.filter(p=>p.postDesc==='地理 Chora 共享专用 · '+appId)){
     const usage=await post('panel/governance/policies/usage',{id:p.id});
     const grants=await post('platform/governance/policy-configuration/objects',{policyId:p.id});
     ensure(Array.isArray(grants)&&Array.isArray(usage.roles)&&usage.roleCount===usage.roles.length,'授权策略不完整');
     const roles=[];
     for(const {id} of usage.roles){
       const users=await post('role/getRoleUsers',{id});
       ensure(Array.isArray(users)&&users.every(u=>u.userId!=null),'授权成员不可验证');
       const ids=users.map(u=>u.userId).sort();
       for(const user of ids)members.add(user);
       roles.push(await digest([id,ids]));
     }
     policies.push(await digest([p.id,p.postName,usage.userCount,roles.sort(),(await Promise.all(grants.map(digest))).sort()]));
   }
 }
 const effective=[];
 for(const userId of [...members].sort()){
   const {effectiveDataPermission,objectGrants,effectiveRoles}=await post('user/getEffectivePermissions',{userId});
   ensure(effectiveDataPermission&&Array.isArray(objectGrants)&&Array.isArray(effectiveRoles),'有效授权不完整');
   effective.push(await digest([userId,effectiveDataPermission,effectiveRoles.map(r=>r.id).sort(),
     (await Promise.all(objectGrants.map(digest))).sort()]));
 }
 return {rights:await digest([policies.sort(),effective]),policies:policies.length,members:members.size};
}

export async function snapshot(api,journal){
 const {appId,agentId}=journal;
 const agent=await api(definitions+'/'+encodeURIComponent(agentId));
 ensure(agent.id===agentId,'智能体不符');
 return {agent:await digest([appId,agent]),...await maps(api,journal),...await sessions(api,agentId),...await permissions(api,appId)};
}

export async function protect(api,journal,resuming,progress){
 await progress('核对地图、编辑历史、会话、共享授权和智能体');
 const read=()=>snapshot(api,journal);
 if(!resuming)journal.proof=await read();
 ensure(journal.proof,'旧操作缺少保护基线，请保留现场并人工核对');
 const verify=async()=>{
   const current=await read();
   for(const [key,label] of Object.entries({agent:'智能体',maps:'地图',history:'编辑历史',sessions:'会话',rights:'共享授权'}))
     ensure(current[key]===journal.proof[key],label+'发生变化，已停止，请保留现场核对');
   ensure(same(current,journal.proof),'保护基线不一致');
 };
 if(resuming)await verify();
 return verify;
}

// The current account's workbench directory is independent of the individual file request.
export async function absentJournal(api,app,path){
 const prefix='chora-edit-history-v1/';
 ensure(/^chora-edit-history-v1\/chora-edit-[a-f0-9]{32}\.json$/.test(path),'编辑历史路径异常');
 const seen=new Set();
 let cursor;
 do{
   const query=new URLSearchParams({use:'workbench',prefix,limit:'100',...cursor&&{cursor}});
   const page=await api('/api/application-files/'+encodeURIComponent(app)+'?'+query);
   ensure(Array.isArray(page.entries)&&page.entries.every(e=>e.type==='file'&&e.path.startsWith(prefix)),'编辑历史目录异常');
   if(page.entries.some(e=>e.path===path))return false;
   cursor=page.nextCursor;
   ensure(cursor===null||typeof cursor==='string'&&cursor&&!seen.has(cursor),'编辑历史分页异常');
   seen.add(cursor);
 }while(cursor);
 return true;
}
