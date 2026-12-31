import {readFile,writeFile} from 'node:fs/promises';
import {isDeepStrictEqual as same} from 'node:util';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {join,resolve} from 'node:path';
import {connect} from './connection.mjs';
import {isGeoAgent,hasGeoSkill,preparePrompt,definitions as agents} from '../geo-agent/identity.mjs';
import {registration,editor,components,grouped,packageName,agentName,skillName} from './registration.mjs';
import {checkComponentGroups} from '../src/component-purpose.mjs';
import {entryAvailable,optional} from './storage.mjs';
import {canBuild,entryRoot,registerApplication,legacyLocation,editorName,legacyEditorName,locationFor,createProject,verifyEntry} from './protocol.mjs';

const sha=v=>createHash('sha256').update(v).digest('hex');
const root=fileURLToPath(new URL('.',import.meta.url));
const archive=name=>readFile(join(root,name+'.zip'));
const componentRoute='/api/component-packages/';
const agentSkills='/api/assistant/agent-skills?agentTarget=draft';
function check(condition,message){if(!condition)throw Error(message)}
export async function component(api,apply,previous){
 const bytes=await archive(packageName);
 const form=async mode=>{
   const body=new FormData();
   body.set('mode',mode);body.set('archive',new Blob([bytes]),packageName+'.zip');
   return api(componentRoute+'install',{method:'POST',body});
 };
 const current=()=>optional(api,componentRoute+packageName);
 const release=await form('inspect');
 check(release.name===packageName&&same(release.components,components),'组件声明与预检回执不一致');
 const prior=await current();
 checkComponentGroups(release.components,grouped,prior);
 if(prior?.digest!==release.digest&&apply){
   check(!prior||previous===prior.digest,'已有不同发布，请核对并指定上一版摘要');
   check((await current())?.digest===prior?.digest,'预检后组件已变化');
   const matches=value=>value?.digest===release.digest&&same(value.components,components);
   check(matches(await form('install')),'安装回执或组件分组与预检不一致');
   check(matches(await current()),'组件或用途分组未生效');
 }
 if(prior?.digest===release.digest)check(same(prior.components,components),'已安装组件声明与预检不一致');
 return {digest:release.digest,previous:prior?.digest??null,installed:apply||prior?.digest===release.digest};
}
function subset(actual,expected){
 if(!expected||typeof expected!=='object'||Array.isArray(expected))return same(actual,expected);
 return actual&&Object.entries(expected).every(([k,v])=>Object.hasOwn(actual,k)&&subset(actual[k],v));
}
async function ensure(api,kind,owner,apply){
 const path='/api/product-'+kind+'s/'+editor[kind];
 const wanted=registration[kind];
 const before=await optional(api,path);
 if(!before&&!apply)return 'missing';
 if(!before)await api(path,{method:'PUT',body:{...wanted,revision:0}});
 const record=(await api(path))[kind];
 // 2.6.1 used the legacy panel name with the current description.
 const legacy=record?.name===legacyEditorName&&(record.description===legacyEditorName||
   (kind==='panel'&&record.description===wanted.description));
 const expected=legacy?{...wanted,name:legacyEditorName,description:record.description}:wanted;
 check(record?.id===editor[kind]&&record.editable===true&&String(record.ownerId)===String(owner.id)&&
   String(record.domainId)===String(owner.domainId)&&subset(record,expected),'已有不同的 '+kind+'，已停止');
 if(kind==='panel')check(Object.keys(record.manifest.members).length===1,'面板内容冲突');
 return record.revision;
}
export async function installEditor(api,user,apply,pinned,remember){
 const current=await api(componentRoute+packageName);
 check(same(current.components,components),'缺少配套编辑器组件');
 check(await canBuild(api),'需要应用构建入口');
 const visible=await legacyLocation(api,true);
 let ids=pinned?locationFor(pinned,editor.panel):visible;
 check(!visible||visible.app===ids.app,'登记编号与当前可见编辑器冲突。');
 const existing=ids&&await optional(api,entryRoot+'catalogue/'+ids.app);
 if(existing)verifyEntry(existing.data,ids);
 const projection=await ensure(api,'projection',user,apply);
 const panel=await ensure(api,'panel',user,apply);
 if(!existing&&!apply)return {projection,panel,registered:false,canEnter:false};
 if(!ids){
   ids=locationFor(await createProject(api,editorName),editor.panel);
   await remember?.(ids.app);
 }
 const release=existing?null:await registerApplication(api,ids,registration.panel,registration.projection);
 verifyEntry((await api(entryRoot+'catalogue/'+ids.app)).data,ids);
 return {projection:await ensure(api,'projection',user,false),panel:await ensure(api,'panel',user,false),
   registered:true,editor:ids.app,release,canEnter:await entryAvailable(api,ids.path,ids.app)};
}
const skillPath='/api/skills/'+skillName;
async function hashes(api){
 const list=(await api(skillPath+'/files')).files;
 const result={};
 for(const {path} of list){
   check(/^[\w.-]+$/.test(path),'技能存在额外目录');
   result[path]=sha((await api(skillPath+'/file?path='+encodeURIComponent(path))).content);
 }
 return result;
}
async function installSkill(api,domain,apply,previous){
 const find=async()=>(await api(agentSkills)).skills.filter(x=>x.skill.name===skillName);
 const entries=await find();
 const expected=JSON.parse(await readFile(join(root,'skill-hashes.json'),'utf8'));
 const current=entries.length?await hashes(api):null;
 if(current)check(entries.length===1&&String(entries[0].skill.namespace.domainId)===domain,'存在不同来源的同名技能');
 if(!same(current,expected)){
   if(!apply)return null;
   if(current){
     check(previous&&same(current,JSON.parse(await readFile(join(previous,'skill-hashes.json'),'utf8'))),'已有不同技能，须提供可回退的原交付目录');
     check(same(current,await hashes(api)),'技能已变化');
   }
   const body=new FormData();
   body.set('file',new Blob([await archive(skillName)]),skillName+'.zip');
   await api('/api/skills/import'+(current?'?overwrite=true':''),{method:'POST',body});
 }
 check(same(expected,await hashes(api)),'技能包摘要不一致');
 const visible=await find();
 check(visible.length===1&&!visible[0].unavailable&&String(visible[0].skill.namespace.domainId)===domain,'技能未就绪');
 return {...visible[0].skill,preload:true};
}
async function promptBackup(previous,current){
 if(!previous)throw Error('需要原智能体提示词备份目录。');
 for(const name of ['prompt-v16.md','prompt-v15.md','prompt-v14.md','prompt-v13.md','prompt-v12.md','prompt-v11.md','prompt-v10.md','prompt-v9.md','prompt-v8.md','prompt-v7.md','prompt-v6.md','prompt-v5.md','prompt-v4.md','prompt-v3.md']){
   const text=await readFile(join(previous,name),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e});
   if(text?.trim()===current.systemPrompt)return text.trim();
 }
 throw Error('原智能体提示词与备份不一致，不覆盖。');
}
export async function installAgent(api,user,apply,previous,expectedId){
 const domain=String(user.domainId);
 const prompt=(await readFile(join(root,'prompt-v16.md'),'utf8')).trim();
 const all=await api(agents+'?limit=100');
 check(!all.nextCursor,'请核对分页智能体目录');
 const matches=all.agents.filter(a=>isGeoAgent(a.name));
 check(matches.length<=1,'智能体名称冲突');
 check(!all.agents.some(a=>a.name==='地理空间分析智能体'||a.name===agentName+' · 编辑版'),
   '存在历史地理智能体，先核对编号与引用，避免重复创建。');
 let id=matches[0]?.id;
 if(expectedId)check(id===expectedId,'现有智能体编号不匹配，升级不会创建智能体。');
 const verify=async()=>{
   const agent=await api(agents+'/'+id);
   check(agent.id===id&&isGeoAgent(agent.name)&&agent.enabled&&hasGeoSkill(agent,domain),
     '请核对已有地理智能体及预加载的同域技能，未覆盖配置');
   return agent;
 };
 const before=id&&await verify();
 const needsPrompt=before&&before.systemPrompt!==prompt;
 const update=apply&&needsPrompt?await preparePrompt(api,before,await promptBackup(previous,before),prompt):null;
 const skill=await installSkill(api,domain,apply,previous);
 if(!skill||!apply)return {agent:id??null,skill:!!skill,promptMatches:!!before&&!needsPrompt};
 if(update)await update();
 if(!id){
   const form=values=>api(agents+'/form',{method:'POST',body:{target:{kind:'draft'},changedField:null,...values?{values}:{}}});
   const {values}=await form();
   check(values.publicationAccess?.kind==='self','当前站点缺少仅本人可见的智能体默认配置');
   const input={...values,name:agentName,description:'查询本体和指标，执行空间分析，在对话旁编辑、保存和发布地图。',enabled:true,engine:'pi',
     systemPrompt:prompt,modelSelection:{modelId:null},skills:[skill],classNames:[],executionUserId:null,
     enabledMcpServiceIds:[],delegationTargets:[]};
   const checked=await form(input);
   check(!checked.errors?.length&&same(checked.values.skills,input.skills)&&checked.values.systemPrompt===prompt,'智能体表单预检未通过');
   const result=await api(agents,{method:'POST',body:input,idempotencyKey:randomUUID()});
   id=result.id;
 }
 const result=await verify();
 check(result.systemPrompt===prompt&&(!before||same(result,{...before,systemPrompt:prompt})),'智能体回读与预期不一致');
 check((await api('/api/assistant/agents')).agents.some(a=>a.id===id&&a.enabled),'智能体未进入当前账号目录');
 return {agent:id,skill:true,promptSha256:sha(prompt)};
}
// A scoped upgrade can only use the kit beside this installer. The backup
// supplies the pre-change checks, never the upload or replacement prompt.
export async function checkUpgrade(api,metadata,options){
 const {agent,component,skill,prompt,backup}=options;
 check(/^[a-f0-9-]{36}$/.test(agent)&&backup,'需要已核对的智能体编号和备份目录。');
 check(metadata.files['chora-spatial.zip']===skill&&metadata.files['prompt-v16.md']===prompt&&
   /^[a-f0-9]{64}$/.test(skill)&&/^[a-f0-9]{64}$/.test(prompt),'目标 Skill 或提示词与当前交付目录不一致。');
 const current=await api(componentRoute+packageName);
 check(current.name===packageName&&current.version===metadata.version&&current.digest===component&&
   /^[a-f0-9]{64}$/.test(component)&&same(current.components,components),'线上编辑器版本、摘要或声明已变化。');
}
async function upgradeAgent(api,user,metadata,args,apply){
 const options=Object.fromEntries(args.map(a=>{
   const match=/^--(agent|component|skill|prompt|backup)=(.+)$/.exec(a);
   check(match,'请核对目标参数。');
   return match.slice(1);
 }));
 check(args.length===5&&Object.keys(options).length===5,'升级参数缺失或重复。');
 await checkUpgrade(api,metadata,options);
 const {agent,backup}=options;
 const before=await api(agents+'/'+agent);
 check(before.id===agent&&isGeoAgent(before.name)&&hasGeoSkill(before,String(user.domainId)),'当前智能体不匹配。');
 await promptBackup(backup,before);
 check(same(await hashes(api),JSON.parse(await readFile(join(backup,'skill-hashes.json'),'utf8'))),'当前 Skill 与备份不一致。');
 const checked={agent,componentVersion:metadata.version,sourceSkill:options.skill,sourcePrompt:options.prompt};
 if(!apply)return {...checked,verified:true};
 await checkUpgrade(api,metadata,options);
 return {...checked,...await installAgent(api,user,true,backup,agent)};
}
async function run(){
 const [mode,origin,login,domain,previous,project]=process.argv.slice(2);
 check(['inspect','install','check','register','verify','agent','check-upgrade','upgrade-agent'].includes(mode)&&login&&origin,'请按说明指定命令、站点和登录名。');
 const platform=['inspect','install'].includes(mode);
 check(platform||domain,'域操作须指定域 ID');
 const metadata=JSON.parse(await readFile(join(root,'manifest.json'),'utf8'));
 for(const [name,hash] of Object.entries(metadata.files)){
   check(sha(await readFile(join(root,name)))===hash,'交付文件摘要不符');
 }
 const {api,user}=await connect(origin,login,platform?null:domain);
 if(platform)return component(api,mode==='install',domain);
 if(mode==='check-upgrade'||mode==='upgrade-agent')return upgradeAgent(api,user,metadata,process.argv.slice(6),mode==='upgrade-agent');
 if(mode==='agent')return installAgent(api,user,true,previous);
 const ref=join(root,'editor-'+sha(JSON.stringify([origin,domain,String(user.id)])).slice(0,20)+'.json');
 const pinned=await readFile(ref,'utf8').then(s=>JSON.parse(s).app).catch(e=>{if(e.code!=='ENOENT')throw e});
 const remember=app=>writeFile(ref,JSON.stringify({app}),{flag:'wx',mode:0o600});
 if(project){
   check(mode==='register'&&/^app-[a-f0-9-]{36}$/.test(project)&&(!pinned||project===pinned),'请核对本次空白应用的编号。');
   if(!pinned)await remember(project);
 }
 const editorState=await installEditor(api,user,mode==='register',pinned??project,remember);
 console.log('应用核对结果',editorState);
 const agent=await installAgent(api,user,mode==='register',previous);
 return {...editorState,...agent};
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const finish=async result=>{
   console.log(result);
   await writeFile(join(root,'receipt-'+process.argv[2]+'-'+Date.now()+'.json'),JSON.stringify(result,null,2),{mode:0o600});
 };
 run().then(finish).catch(async e=>{
   const reason=e.status?{path:e.stage,status:e.status,code:e.reason,issue:e.issue}:{message:e.name==='Error'&&!e.cause?e.message.slice(0,120):e.cause?.code??e.name};
   await finish({failed:true,...reason});process.exitCode=1;
 });
}
