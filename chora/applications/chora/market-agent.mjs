import {same,sha256} from '../../plugin/plan.mjs';
import {identity} from '../../portable/current-user.mjs';
import {checkMarketApp,checkDelivery} from '../../portable/market-binding.mjs';
import {definitions,skillName} from '../../geo-agent/agent-path.mjs';

export const skillFiles=['SKILL.md','catalog.json','geo.cjs','multi-map.json','official-assets.gz.b64','ontoplato.json','render.py','tiles.cjs'];
const check=(condition,reason)=>{if(!condition)throw Error(reason)};
async function verifyFiles(api,expected){
 const root='/api/skills/'+skillName;
 const {files}=await api(root+'/files');
 check(same(Object.keys(expected).sort(),skillFiles)&&same(files.map(f=>f.path).sort(),skillFiles),'技能文件集合不匹配。');
 for(const path of skillFiles){
   const {content}=await api(root+'/file?path='+encodeURIComponent(path));
   check(typeof content==='string'&&await sha256(content)===expected[path],
     '技能文件摘要不匹配，请核对市场安装版本。');
 }
}

// Managed catalogue entries may omit delivery, even for the installer.
async function verifyInputs(api,appId,agentId,domainId){
 const {installations}=await api('/api/market/installations');
 const local=record=>record.scope?.kind==='domain'&&record.scope.domainId===domainId;
 const apps=installations.filter(r=>local(r)&&r.products.some(p=>p.kind==='APPLICATION'&&p.id===appId));
 check(apps.length===1,'无法核实应用安装记录。');
 const inputs=Object.values(apps[0].inputs);
 const skills=inputs.filter(i=>i.inputType==='PACKAGE'&&i.id===skillName);
 const agents=inputs.filter(i=>i.inputType==='AGENT');
 check(agents.length===1&&local(agents[0])&&agents[0].id===agentId,'无法核实智能体安装输入。');
 check(skills.length===1&&local(skills[0])&&skills[0].installationId&&installations.some(r=>local(r)&&
   r.instanceId===skills[0].installationId&&r.products.some(p=>p.kind==='SKILL'&&p.id===skillName)),
   '无法核实当前业务域的技能安装记录。');
}

// Requires a maintainer. Never import a ZIP over a market-managed Skill.
async function inspect(api,{domainId,fileHashes},appId,agentId){
 const actor=await identity(api);
 check(actor.domainId===domainId,'当前账号与目标域不一致。');
 if(appId!==null){
   const {data:app}=await api('/api/data-query/platform/applications/catalogue/'+appId);
   checkMarketApp(app,appId,domainId,agentId);
   if(app.delivery===undefined)await verifyInputs(api,appId,agentId,domainId);
 }
 const list=await api('/api/assistant/agent-skills?agentTarget='+agentId);
 const matches=list.skills.filter(s=>s.skill.name===skillName);
 check(matches.length===1&&!matches[0].unavailable,'同名技能不可用或不唯一。');
 checkDelivery({skills:[matches[0].skill]},domainId);
 await verifyFiles(api,fileHashes);
 const current=await api(definitions+'/'+agentId);
 check(current.id===agentId&&current.enabled===true&&Array.isArray(current.skills),'目标智能体未启用或登记不一致。');
 const selected=current.skills.filter(s=>s.name===skillName);
 if(selected.length)checkDelivery({skills:selected},domainId);
 return {actor,current};
}
// The host checks the page-control callback during application installation.
export function preloadMarketAgent(api,binding,agentId,options){
 return updateAgent(api,binding,null,agentId,options);
}
export function bindMarketAgent(api,binding,appId,agentId,options){
 if(!appId)throw Error('缺少应用 ID。');
 return updateAgent(api,binding,appId,agentId,options);
}
async function updateAgent(api,binding,appId,agentId,{apply=false}={}){
 check((appId===null||/^app-[a-z0-9-]{1,60}$/.test(appId))&&/^[a-f0-9-]{36}$/.test(agentId),'请明确指定已安装的应用与智能体 ID。');
 const before=await inspect(api,binding,appId,agentId);
 const {id,applicationId,publicationAccess,skills,...settings}=before.current;
 const found=skills.find(s=>s.name===skillName);
 if(found?.preload===true)return {status:'ready',changed:false};
 if(!apply)return {status:'needs-preload',changed:false};
 const selection={name:skillName,namespace:{kind:'domain',domainId:binding.domainId},preload:true};
 const next=found?skills.map(s=>s===found?selection:s):[...skills,selection];
 const form={...settings,skills:next};
 const result=await api(definitions+'/validate',{method:'POST',body:{target:{objectType:'platform:AgentDefinition',id},form}});
 check(result===null,'智能体预检失败。');
 check(same(before,await inspect(api,binding,appId,agentId)),'身份或配置已变化，取消写入。');
 await api(definitions+'/'+id,{method:'PUT',body:form});
 const after=await inspect(api,binding,appId,agentId);
 check(same(after,{actor:before.actor,current:{...before.current,skills:next}}),'回读与预期不同，停止并核对智能体配置。');
 return {status:'ready',changed:true};
}
