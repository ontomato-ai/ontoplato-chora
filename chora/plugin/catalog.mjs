import {unzipSync,strFromU8} from 'fflate';
import {definitions} from '../geo-agent/agent-path.mjs';
import {bindMarketAgent,preloadMarketAgent} from '../applications/chora/market-agent.mjs';
import {ensure,sha256,same,validate,state,select,steps,matches,resume,targets} from './plan.mjs';

const market='/api/market/';
const post=body=>({method:'POST',body});
async function download(api,target){
 const data=await api(market+'bundles/'+target.file,{archive:true});
 ensure(await sha256(data)===target.sha256,'插件文件摘要不符');
 const files=unzipSync(data);
 const {file,sha256:digest,...manifest}=target;
 ensure(same(JSON.parse(strFromU8(files['plugin.json'])),manifest),'插件清单不符');
 for(const p of target.products)ensure(await sha256(files[p.file])===p.sha256,'产品文件摘要不符');
 return files;
}
async function createAgent(api,files,key){
 const form=values=>api(definitions+'/form',post({target:{kind:'draft'},changedField:null,...values?{values}:{}}));
 const {values}=await form();
 ensure(values.publicationAccess.kind==='self','请检查智能体默认授权');
 const input={...values,name:'地理 Chora',description:'地理问答、制图与空间分析',enabled:true,engine:'pi',
  systemPrompt:strFromU8(files['agent.md']),modelSelection:{modelId:null},skills:[],classNames:[],
  executionUserId:null,enabledMcpServiceIds:[],delegationTargets:[]};
 ensure(!(await form(input)).errors?.length,'智能体配置预检失败');
 return (await api(definitions,{...post(input),key})).id;
}
export async function submit(api,p,bytes,from,agent,domainId,preview,verify){
 const artifact={id:p.id,version:p.version};
 const send=(path,request)=>{
   const body=new FormData();
   body.append('packages',new Blob([bytes],{type:'application/zip'}),'package.zip');
   if(request)body.append('request',JSON.stringify(request));
   return api(market+path,post(body));
 };
 const info=await send('inspect');
 ensure(same(info.root,artifact),'产品归档身份不符');
 if(preview&&!from&&p.kind==='application')return;
 const options=p.kind==='skill'?{}:{publicationAccess:{kind:'self'}};
 if(!from&&p.kind==='application'){
   const archive=unzipSync(bytes);
   const inputs=JSON.parse(strFromU8(archive['ontoplato-market.json'])).inputs;
   const slots=inputs.filter(i=>i.inputType==='AGENT');
   ensure(slots.length===1&&agent,'智能体输入不完整');
   options.inputs={[slots[0].key]:{id:agent,scope:{kind:'domain',domainId}}};
 }
 const request=from?{operation:'upgrade',instanceId:from.instanceId,artifact}:{operation:'install',artifact,choices:{[p.id]:options}};
 const plan=await send('preflight',request);
 ensure(plan.length===1&&same(plan[0].artifact,artifact)&&plan[0].scope.kind==='domain'&&plan[0].scope.domainId===domainId,'预检范围不符');
 const issues=[...plan[0].issues,...plan[0].impacts??[]];
 ensure(!issues.length,'商店阻止操作 '+issues.map(i=>i.code).join(' '));
 if(preview)return;
 await verify?.();
 const now=(await api(market+'installations')).installations.filter(x=>x.id===p.id);
 ensure(same(now,from?[from]:[]),'预检期间安装状态变化');
 await send('apply',request);
}
export function binding(app){
 const agents=Object.values(app.inputs).filter(i=>i.inputType==='AGENT');
 const apps=app.products.filter(p=>p.kind==='APPLICATION');
 ensure(agents.length===1&&apps.length===1&&agents[0].scope.domainId===app.scope.domainId,'绑定不唯一或跨域');
 return {appId:apps[0].id,agentId:agents[0].id};
}
async function run(api,inventory,target,journal,persist,progress,verify){
 const {before,initial}=journal;
 const files=await download(api,target);
 const rows=await inventory();
 const indexes=steps(before,target,rows,initial);
 const originals=select(rows,target);
 const act=(i,preview)=>submit(api,target.products[i],files[target.products[i].file],originals[i],journal.agentId,target.domainId,preview,verify);
 if(before)for(const i of indexes){
   if(!i&&before.previous===target.version)continue;
   await progress('预检 · '+target.products[i].id.split(':').pop());
   try{await act(i,true)}
   catch(error){
     if(target.products[i].kind==='component-package'&&error.status===403)
       throw Error(target.products[i].id+' 组件'+(before.previous===target.version?'回退':'升级')+
         '预检被拒绝 (403)，本轮未写入，请保留当前安装。');
     throw error;
   }
 }
 // Record intent only after the read-only phase. A denied preflight must not pin the next attempt.
 ensure(same(select(await inventory(),target),originals),'预检期间安装清单变化');
 persist();
 for(const i of indexes){
   const product=target.products[i];
   ensure(same(select(await inventory(),target),originals),'其他产品在切换期间发生变化');
   await progress('正在处理 · '+product.id.split(':').pop());
   if(!before&&!i){
     if(!journal.agentId){journal.agentId=await createAgent(api,files,journal.key);persist()}
     await preloadMarketAgent(api,target,journal.agentId,{apply:true});
   }
   await act(i,false);
   await verify?.();
   const row=select(await inventory(),target)[i];
   ensure(matches(row,product)&&(!initial[i]||row.instanceId===initial[i].instanceId),'写入回读失败');
   originals[i]=row;
   initial[i]??={instanceId:row.instanceId};
   persist();
 }
 await progress('核对安装记录与智能体绑定');
 const final=await inventory();
 ensure(state([target],final)===target,'版本核对失败');
 const selected=select(final,target);
 ensure(selected.every((r,i)=>!initial[i]||r.instanceId===initial[i].instanceId),'安装实例已变化');
 const {appId,agentId}=binding(selected[0]);
 ensure(agentId===journal.agentId&&(!journal.appId||appId===journal.appId),'应用或智能体身份变化');
 const result=await bindMarketAgent(api,target,appId,agentId);
 ensure(result.status==='ready'&&!result.changed,'智能体未正确预载');
}
export async function openCatalog(api,storage,protect){
 const actor=(await api('/api/data-query/user/getCur')).data;
 ensure(actor?.id&&actor.domainId,'当前用户缺少业务域');
 const domain=String(actor.domainId);
 const inventory=async()=>{
   const data=await api(market+'installations');
   ensure(data.canChange&&data.scope.domainId===domain&&Array.isArray(data.installations),'当前域没有市场变更权限');
   return data.installations;
 };
 const listing=await api(market+'bundles/public/catalog.json').catch(()=>false);
 const catalog=await api(market+'bundles/catalog.json');
 const versions=Array.isArray(listing)?listing.filter(r=>r.publisher==='ontomato-ai'&&r.id==='chora'): [];
 const publicVersion=versions.at(-1)?.version;
 const notice=listing===false?'公共目录暂不可用':publicVersion?'公共目录 v'+publicVersion:'';
 if(catalog===null)return publicVersion?{listingOnly:true,notice}:null;
 validate(catalog,domain);
 const key='chora.market.'+domain+'.'+actor.id;
 const pending=JSON.parse(storage.getItem(key)??'null');
 const rows=await inventory();
 if(pending){
   ensure(!pending.before||catalog.some(r=>same(pending.before,r)),'原版本清单发生变化');
 }
 let current;
 try{current=pending?pending.before:state(catalog,rows)}
 catch(error){
   if(!select(rows,catalog[0]).every(Boolean))throw error;
   return {domain,async restore(receipt){
     ensure(!storage.getItem(key),'已有待恢复操作');
     const latest=await inventory();
     const journal=resume(receipt,catalog,latest,actor.id);
     const selected=select(latest,journal.before);
     const ids=binding(selected[0]);
     ensure(same(ids,receipt.binding),'恢复单绑定不符');
     const installed=catalog.find(r=>matches(selected[4],r.products[4]));
     const result=await bindMarketAgent(api,installed,ids.appId,ids.agentId);
     ensure(result.status==='ready'&&!result.changed,'请先修复智能体绑定');
     ensure(!storage.getItem(key),'已有待恢复操作');
     storage.setItem(key,JSON.stringify({...journal,...ids}));
   }};
 }
 function receipt(target){
   ensure(current&&!pending&&choices.includes(target),'无法生成恢复单');
   const installed=select(rows,current);
   return {format:1,actor:actor.id,from:current.sha256,to:target.sha256,
     instances:installed.map(r=>r.instanceId),binding:binding(installed[0])};
 }
 const choices=targets(catalog,current,pending);
 async function preview(target){
   ensure(choices.includes(target),'目标版本无效');
   const latest=await inventory(),selected=select(latest,target);
   ensure(same(select(rows,target),selected),'库存已变化，请刷新');
   const indexes=steps(current,target,latest,pending?.initial??selected);
   const files=await download(api,target);
   const results=target.products.map((p,i)=>({
     product:p.id.split(':').pop(),from:selected[i]?.version,to:p.version,status:'保留',blocked:false
   }));
   for(const i of indexes){
     const p=target.products[i],item=results[i];
     if(i===0&&current?.previous===target.version){
       item.status='依赖回退后复检';
       continue;
     }
     try{
       await submit(api,p,files[p.file],selected[i],null,domain,true);
       item.status=!selected[i]&&i===0?'绑定后预检':'预检通过';
     }catch(error){
       item.blocked=true;
       item.status=error.status?'平台拒绝 '+error.status:'检查未通过';
     }
   }
   ensure(same(select(await inventory(),target),selected),'检查期间库存已变化');
   return results;
 }
 async function change(target,progress){
   ensure(choices.includes(target),'目标版本无效');
   ensure(same(pending,JSON.parse(storage.getItem(key)??'null')),'其他页面已操作，请刷新');
   const latest=await inventory();
   if(!pending)ensure(same(select(rows,target),select(latest,target)),'清单已变化，请刷新');
   const initial=select(rows,target).map(row=>row?{instanceId:row.instanceId}:null);
   const journal=pending??{initial,before:current,target:target.version,digest:target.sha256,key:crypto.randomUUID(),...current?binding(select(rows,current)[0]):{}};
   if(current){
     const installed=select(latest,current);
     const ids=binding(installed[0]);
     ensure(ids.appId===journal.appId&&ids.agentId===journal.agentId,'应用或智能体绑定变化');
     const skill=[current,target].find(r=>matches(installed[4],r.products[4]));
     ensure(skill,'Skill 版本发生变化');
     const result=await bindMarketAgent(api,skill,ids.appId,ids.agentId);
     ensure(result.status==='ready'&&!result.changed,'请先修复原有智能体绑定');
   }
   let saved=storage.getItem(key);
   ensure(same(pending,JSON.parse(saved??'null')),'操作记录已变化');
   const persist=()=>{
     ensure(storage.getItem(key)===saved,'操作记录已变化');
     saved=JSON.stringify(journal);
     storage.setItem(key,saved);
   };
   const checkData=current&&protect?await protect(api,journal,!!pending,progress):undefined;
   const verify=checkData&&async function verifyProtectedState(){
     await checkData();
     const rows=select(await inventory(),target);
     ensure(rows.every((row,i)=>row&&row.instanceId===journal.initial[i]?.instanceId),'安装实例已变化');
     const ids=binding(rows[0]);
     ensure(ids.appId===journal.appId&&ids.agentId===journal.agentId,'应用或智能体绑定变化');
   };
   try{
     await run(api,inventory,target,journal,persist,progress,verify);
   }finally{
     // Check even a refused preflight or lost apply response. Never overwrite a resume baseline.
     await verify?.();
   }
   ensure(storage.getItem(key)===saved,'操作记录已变化');
   storage.removeItem(key);
   return journal.proof;
 }
 return {choices,current,pending,preview,change,domain,notice,receipt};
}
