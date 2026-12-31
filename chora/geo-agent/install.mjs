import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {isGeoAgent,preparePrompt,hasGeoSkill} from './identity.mjs';
const title='地理Chora';
const previousTitle='地理空间分析智能体';
const description='查询本体和指标，计算距离、区域归属与分布，用 Chora 组合多图层联动地图，支持连续调整、保存和发布。';
const name='chora-spatial',profileName='chora-profile';
const path='/api/assistant/agent-definitions';
const hash=b=>createHash('sha256').update(b).digest('hex');
const skills=api=>api('/api/assistant/agent-skills?agentTarget=draft').then(r=>r.skills);
async function checkPackage(api,dir,name='chora-spatial'){
 const entries=(await api('/api/skills/'+name+'/files')).files;
 const files=(await readdir(join(dir,name))).sort();
 assert.deepEqual(entries.map(e=>e.path).sort(),files);
 const digests={};
 for(const file of files){
   const {content}=await api('/api/skills/'+name+'/file?path='+encodeURIComponent(file));
   const expected=hash(await readFile(join(dir,name,file)));
   assert.equal(hash(content),expected,file);
   digests[file]=expected;
 }
 return digests;
}
async function prepareRename(api,entry,apply,domain){
 const {id}=entry;
 const current=await api(path+'/'+id);
 const oldSkill=current.skills?.find(s=>s.name==='carto-spatial');
 if(isGeoAgent(entry.name)&&!oldSkill)return null;
 assert(apply,'发现旧版地理智能体，请核对后使用 --apply 原位改名');
 const original=entry.name===previousTitle;
 const oldPrompt=await readFile(new URL(original?'prompt-v1.md':'prompt-v2.md',import.meta.url),'utf8');
 assert(current.id===id&&current.name===entry.name&&current.systemPrompt===oldPrompt.trim()
   &&current.description===(original?description.replace('Chora','CARTO'):description)
   &&oldSkill?.preload&&oldSkill.namespace.domainId===domain,'原智能体身份或文案不同，停止更新');
 return current;
}
async function rename(api,current,prompt,selected){
 const {id,applicationId,skills,...settings}=current;
 const nextSkills=skills.map(s=>s.name==='carto-spatial'?selected[0]:s);
 assert.deepEqual(nextSkills,selected,'技能配置已变化，停止更新');
 const body={...settings,name:title,description,systemPrompt:prompt.trim(),skills:nextSkills};
 await api(path+'/validate',{method:'POST',body:{target:{objectType:'platform:AgentDefinition',id},form:body}});
 assert.deepEqual(await api(path+'/'+id),current,'智能体已变更，停止更新');
 await api(path+'/'+id,{method:'PUT',body});
 assert.deepEqual(await api(path+'/'+id),{...current,...body},'改名后配置不一致');
}
async function hasProfile(dir,domain){
 if(!dir||!(await readdir(dir)).includes(profileName))return false;
 const config=JSON.parse(await readFile(join(dir,profileName,'profile.json'),'utf8'));
 assert.equal(config.domainId,domain,'配置包与目标域不一致');
 return true;
}
async function upload(api,dir,skill,overwrite){
 const form=new FormData();
 form.append('file',new Blob([await readFile(join(dir,skill+'.zip'))]),skill+'.zip');
 await api('/api/skills/import'+(overwrite?'?overwrite=true':''),{method:'POST',body:form});
}
async function changeProfile(api,current,form,domain){
 const {id,applicationId,...settings}=current;
 const main=refs=>refs.filter(s=>s.name!==profileName);
 assert.deepEqual(main(settings.skills),main(form.skills),'原技能选择与预期不一致');
 const old=settings.skills.find(s=>s.name===profileName);
 if(old)assert.equal(old.namespace.domainId,domain);
 for(const [key,value] of Object.entries(form))if(key!=='skills')
   assert.deepEqual(settings[key],value,'智能体配置有变化 '+key);
 const body={...settings,skills:form.skills};
 await api(path+'/validate',{method:'POST',body:{target:{objectType:'platform:AgentDefinition',id},form:body}});
 assert.deepEqual(await api(path+'/'+id),current,'智能体已变更，停止更新');
 await api(path+'/'+id,{method:'PUT',body});
 assert.deepEqual(await api(path+'/'+id),{...current,skills:form.skills});
}
export async function install(api,dir,{apply=false,domain,analyst,previous}){
 const user=(await api('/api/data-query/user/getCur')).data;
 assert.equal(String(user.domainId),domain);
 const all=await api(path+'?limit=100');
 assert(!all.nextCursor,'需要读取完整智能体目录');
 const existing=all.agents.filter(a=>isGeoAgent(a.name)||a.name===previousTitle);
 assert(existing.length<=1,'新旧名称命中多个智能体，停止更新');
 assert(!all.agents.some(a=>a.name==='地理 Chora · 编辑版'),'请先核对历史地理智能体与引用');
 assert(all.agents.some(a=>a.id===analyst&&a.enabled),'派活目标不可用');
 const legacy=existing[0]?await prepareRename(api,existing[0],apply,domain):null;
 const [withProfile,oldProfile,initial]=await Promise.all([hasProfile(dir,domain),hasProfile(previous,domain),skills(api)]);
 const registered=n=>initial.find(s=>s.skill.name===n);
 const snapshot=existing[0]&&!legacy?await api(path+'/'+existing[0].id):null;
 const [prompt,priorPrompt]=await Promise.all(['prompt-v16.md','prompt-v15.md'].map(f=>readFile(new URL(f,import.meta.url),'utf8')));
 const changePrompt=snapshot&&snapshot.systemPrompt!==prompt.trim();
 if(changePrompt)assert(apply&&previous&&hasGeoSkill(snapshot,domain)&&oldProfile===withProfile,'请先核对原技能备份，单独升级提示词');
 const update=changePrompt?await preparePrompt(api,snapshot,priorPrompt.trim(),prompt.trim()):null;
 if(previous){
   assert(apply&&registered(name)?.skill.namespace.domainId===domain);
   await checkPackage(api,previous);
   if(oldProfile)await checkPackage(api,previous,profileName);
   if(snapshot)assert.equal(snapshot.skills.some(s=>s.name===profileName),oldProfile,'旧包与当前配置挂载不一致');
 }
 let profileDigests;
 if(withProfile){
   const found=registered(profileName);
   if(found)assert.equal(found.skill.namespace.domainId,domain);
   if(!found||oldProfile){
     assert(apply,'未安装域配置');
     await upload(api,dir,profileName,!!found);
   }
   profileDigests=await checkPackage(api,dir,profileName);
 }
 if(!registered(name)||previous){
   assert(apply,'未安装空间技能');
   if(previous)await checkPackage(api,previous);
   await upload(api,dir,name,!!registered(name));
 }
 const digests=await checkPackage(api,dir);
 const catalog=await skills(api);
 const selected=[name,'ontology-query','ontomato-analyst-assistant','assistant-report',...withProfile?[profileName]:[]].map(n=>{
   const choices=catalog.filter(s=>s.skill.name===n&&!s.unavailable);
   assert.equal(choices.length,1,n);
   return {...choices[0].skill,...n===name?{preload:true}:{}};
 });
 assert.equal(selected[0].namespace.domainId,domain);
 const form={name:snapshot?.name??title,description,
   enabled:true,systemPrompt:prompt.trim(),icon:null,engine:'pi',modelSelection:{modelId:null},classNames:[],
   skills:selected,enabledMcpServiceIds:[],executionUserId:null,
   delegationTargets:[{providerId:'workbench',agentId:analyst}]};
 let id=existing[0]?.id;
 if(update)await update();
 if(legacy)await rename(api,legacy,prompt,selected);
 if(snapshot&&previous&&oldProfile!==withProfile)await changeProfile(api,snapshot,form,domain);
 if(!id){
   assert(apply,'尚未创建智能体');
   const body={...form,publicationAccess:{kind:'private'}};
   await api(path+'/validate',{method:'POST',body:{target:{objectType:'platform:AgentDefinition'},form:body}});
   const uuid=hash(domain+'-'+previousTitle).slice(0,32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.+)$/,'$1-$2-4$3-8$4-$5');
   id=(await api(path,{method:'POST',body,idempotencyKey:uuid})).id;
 }
 const result=await api(path+'/'+id);
 for(const [k,v] of Object.entries(form))assert.deepEqual(result[k],v,'智能体配置不一致 '+k);
 const available=(await api('/api/assistant/agents')).agents;
 assert(available.some(a=>a.id===id&&a.enabled),'未进入当前用户目录');
 const callers=[];
 for(const agent of available.filter(a=>a.enabled&&a.id!==id&&all.agents.some(b=>a.id===b.id))){
   const def=await api(path+'/'+agent.id);
   if(def.delegationTargets===null||def.delegationTargets.some(t=>t.agentId===id&&t.providerId==='workbench'))callers.push(agent.name);
 }
 return {id,domain,title,digests,profileDigests,callers,targets:form.delegationTargets,skills:selected.map(s=>s.name),promptHash:hash(prompt)};
}
