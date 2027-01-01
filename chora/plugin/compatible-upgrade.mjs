import {unzipSync} from 'fflate';
import {ensure,matches,select,same} from './plan.mjs';
import {parallel} from './component-slots.mjs';
import {componentAccess} from './component-access.mjs';
import {binding,submit} from './catalog.mjs';
import {absentJournal,protect} from './protection.mjs';
import {auditArchive} from './archive.mjs';
import {bindMarketAgent} from '../applications/chora/market-agent.mjs';

const components=[1,2,3];
const name=p=>p.id.split(':').at(-1);
const stock=async api=>(await api('/api/market/installations')).installations;
export function refusedComponent(error){
 return error.status===403&&(error.reason??error.code)==='OBJECT_FORBIDDEN'&&error.stage==='/api/market/preflight';
}
export function resolved(source,record){
 if(!record){auditArchive(source.row,source.archive);return source;}
 const result=parallel(source.row,source.archive,record.aliases,record.fresh);
 ensure(result.row.sha256===record.digest,'本地兼容包摘要变化');
 return result;
}
async function discover(api,source,previous,initial,aliases){
 const candidate=parallel(source.row,source.archive,aliases,[]);
 const files=unzipSync(candidate.archive),fresh=[];
 for(const i of components){
   const p=candidate.row.products[i];
   if(matches(initial[i],p))continue;
   ensure(p.id===initial[i].id&&p.version!==initial[i].version,'同名组件版本内容漂移');
   try{await submit(api,p,files[p.file],initial[i],null,previous.domainId,true)}
   catch(e){
     if(!refusedComponent(e))throw e;
     const base=name(source.row.products[i]);
     console.log(base,'原实例预检 403 OBJECT_FORBIDDEN，改用版本组件');
     aliases[base]=base+'-v'+source.row.version.replaceAll('.','-');
     fresh.push(base);
   }
 }
 return {aliases,fresh};
}
async function joint(api,target,files,app,missing){
 const p=target.products[0];
 const form=new FormData();
 for(const item of [p,...missing])form.append('packages',new Blob([files[item.file]],{type:'application/zip'}),item.file);
 form.append('request',JSON.stringify({operation:'upgrade',instanceId:app.instanceId,artifact:{id:p.id,version:p.version}}));
 const plan=await api('/api/market/preflight',{method:'POST',body:form});
 ensure(plan.length===missing.length+1&&[p,...missing].every(item=>plan.some(s=>
   s.artifact.id===item.id&&s.artifact.version===item.version&&s.scope.kind==='domain'&&
   s.scope.domainId===target.domainId&&!s.issues.length&&!s.impacts?.length)),'联合预检未通过');
}
export function permissions(source,aliases,fresh){
 const targets={};
 for(const {meta} of auditArchive(source.row,source.archive).products.slice(1,4)){
   const key=name(meta);
   if(!fresh.includes(key))continue;
   for(const id of meta.provides){
     ensure(id.startsWith(key+':'),'组件声明异常');
     targets['domain-package:'+id]='domain-package:'+id.replace(key,aliases[key]);
   }
 }
 return targets;
}
async function ready(api,target,ids){
 const rows=select(await stock(api),target);
 ensure(rows.every((r,i)=>matches(r,target.products[i]))&&same(binding(rows[0]),ids),'切换后产品或绑定不符');
 const inputs=Object.values(rows[0].inputs);
 ensure(rows.slice(1).every(r=>inputs.some(i=>i.inputType==='PACKAGE'&&i.installationId===r.instanceId)),'应用依赖未切换');
 const check=await bindMarketAgent(api,target,ids.appId,ids.agentId);
 ensure(check.status==='ready'&&!check.changed,'智能体核验失败');
 return ids;
}
async function prepare(api,source,prior,previous,initial){
 const {aliases,fresh}=await discover(api,source,previous,initial,{...prior?.aliases});
 if(!Object.keys(aliases).length)return null;
 const {row,archive}=parallel(source.row,source.archive,aliases,fresh);
 const files=unzipSync(archive),current=select(await stock(api),row);
 const missing=row.products.filter(p=>fresh.some(k=>aliases[k]===name(p)));
 for(const i of components){
   if(!missing.includes(row.products[i]))continue;
   const p=row.products[i];
   ensure(!current[i],'版本组件已存在且无本次操作记录');
   await submit(api,p,files[p.file],null,null,row.domainId,true);
 }
 await joint(api,row,files,initial[0],missing);
 const skill=row.products[4];
 if(!matches(initial[4],skill))await submit(api,skill,files[skill.file],initial[4],null,row.domainId,true);
 const ids=binding(initial[0]);
 const check=await bindMarketAgent(api,previous,ids.appId,ids.agentId);
 ensure(check.status==='ready'&&!check.changed,'旧版智能体未就绪');
 return {aliases,fresh,digest:row.sha256,ids,instances:initial.map(r=>r.instanceId),before:previous.sha256};
}
async function transition(api,previous,target,files,record,verify,persist){
 const {ids,instances}=record;
 async function check(){
   const inventory=await stock(api);
   const old=select(inventory,previous),next=select(inventory,target);
   for(let i=0;i<5;i++){
     ensure(old[i]?.instanceId===instances[i]&&(matches(old[i],previous.products[i])||matches(old[i],target.products[i])),'原实例或内容发生变化');
     if(next[i]&&next[i].instanceId!==instances[i])ensure(matches(next[i],target.products[i]),'并行组件内容变化');
   }
   ensure(same(binding(old[0]),ids),'应用或智能体身份变化');
   await verify();
   return next;
 }
 async function apply(i){
   const p=target.products[i],current=(await check())[i];
   if(matches(current,p))return;
   console.log('正在处理',p.id,p.version);
   await submit(api,p,files[p.file],current,ids.agentId,target.domainId,false,check);
   const updated=(await check())[i];
   ensure(matches(updated,p),'产品回读失败');
   persist();
 }
 for(const i of components)if(previous.products[i].id!==target.products[i].id)await apply(i);
 await verify(true);
 for(const i of [0,...components,4])await apply(i);
 await check();
}
export async function compatibleUpgrade(api,source,old,prior,saved,save){
 if(saved?.complete)return ready(api,resolved(source,saved).row,saved.ids);
 if(!old)return null;
 ensure(!prior||prior.complete,'请先完成前一版本的组件切换');
 const previous=old.adoption?.row??resolved(old,prior).row;
 const rows=select(await stock(api),previous);
 if(old.adoption)ensure(rows.every((r,i)=>r?.instanceId===previous.products[i].instanceId)&&same(binding(rows[0]),old.adoption.ids),'接管实例变化');
 if(!saved&&!rows.every((r,i)=>matches(r,previous.products[i]))){
   ensure(!prior&&!old.adoption,'原组件库存与记录不符');
   return null;
 }
 const record=saved??await prepare(api,source,prior??old.adoption,previous,rows);
 if(!record)return null;
 ensure(record.before===previous.sha256,'原版本摘要变化');
 const {row,archive}=resolved(source,record);
 const mapping=permissions(source,record.aliases,record.fresh);
 const access=componentAccess(api,record.ids.appId,mapping);
 const targets=await access.sources();
 if(!saved)record.targets=targets;
 ensure(same(record.targets,targets),'组件授权来源变化');
 const expected=new Set(targets.flatMap(r=>r.ids));
 // Compare the full original grants, excluding only the newly provisioned component USE.
 const original=async(path,opts)=>{
   const result=await api(path,opts);
   if(!path.endsWith('/user/getEffectivePermissions'))return result;
   return {...result,data:{...result.data,objectGrants:result.data.objectGrants.filter(g=>
     !(g.target.kind==='COMPONENT'&&g.verb==='USE'&&expected.has(g.target.id)))}};
 };
 const journal={...record.ids,before:previous,proof:record.proof,verifyAbsentJournal:(a,p)=>absentJournal(api,a,p)};
 const check=await protect(original,journal,!!saved,console.log);
 record.proof=journal.proof;
 save(record);
 const verify=async grant=>{
   await check();
   if(grant)for(const item of targets)await access.apply(item,row.version);
 };
 await transition(api,previous,row,unzipSync(archive),record,verify,()=>save(record));
 const result=await ready(api,row,record.ids);
 const installed=select(await stock(api),row);
 save({...record,complete:true,installed:installed.map(r=>r.instanceId)});
 return result;
}
