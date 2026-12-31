import {isRetiredSource} from '../src/retired-sources.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {checkPlan} from '../src/multi/model.mjs';

const hash=text=>createHash('sha256').update(text).digest('hex');
export function ownerDigest(user){
 if(user?.domainId==null||user.id==null||!user.loginCode)return null;
 return hash(JSON.stringify([String(user.domainId),String(user.id),user.loginCode]));
}

// Only a deployment-managed manifest is trusted. Never load from the session directory.
export const displayKey=question=>hash(question.trim().replace(/[。！!]$/u,''));

export async function displayLayout(file,question,api,{aliasesOnly=false}={}){
 if(!question)return;
 let content;
 try{content=readFileSync(file,'utf8')}
 catch(e){
   if(e.code==='ENOENT')return;
   throw Error('无法读取已登记的显示配置，请检查部署。');
 }
 const manifest=JSON.parse(content);
 if(manifest?.version!==1||!Array.isArray(manifest.entries)||!manifest.owner)
   throw Error('显示配置格式无效，请核对版本。');
 const key=hash(question);
 const alias=displayKey(question);
 const matches=manifest.entries.filter(item=>(!aliasesOnly&&item.question===key)||
   (Array.isArray(item.aliases)&&item.aliases.includes(alias)));
 if(!matches.length)return;
 const {data:user}=await api('/api/data-query/user/getCur');
 if(ownerDigest(user)!==manifest.owner)return;
 const [{plan,digest}]=matches;
 if(matches.length!==1||!plan||hash(JSON.stringify(plan))!==digest||plan.analysisRecipe||
    plan.datasets||!plan.sources?.every(s=>s.kind==='ontology'))
   throw Error('显示配置冲突或已变化，请重新核验。');
 if(plan.sources.some(s=>isRetiredSource(String(user.domainId),s.type)))
   throw Error('该模板所需的模拟来源已归档，请提供当前可用的数据源');
 return checkPlan(plan);
}

export function checkDisplayData(plan,loaded){
 if(loaded.warnings.length||loaded.sources.length!==plan.sources.length)
   throw Error('原图来源不完整，请核对数据与权限。');
 for(const s of plan.sources){
   const fresh=loaded.sources.find(t=>t.id===s.id);
   if(!fresh||['type','key','x','y','geometry','time'].some(k=>s[k]!==fresh[k])||
      Object.entries(s.display.labels).some(([k,v])=>fresh.display.labels[k]!==v))
     throw Error('原图可读字段或位置已变化，请重新核验。');
 }
}
