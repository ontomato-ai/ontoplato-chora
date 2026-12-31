import {isDeepStrictEqual as same} from 'node:util';

import {isGeoAgent} from './agent-name.mjs';
export {canonicalName,isGeoAgent} from './agent-name.mjs';
import {skillName,definitions} from './agent-path.mjs';
export {skillName,definitions};

export function hasGeoSkill(agent,domain){
 const matches=agent.skills.filter(s=>s.name===skillName);
 return matches.length===1&&matches[0].preload===true&&String(matches[0].namespace.domainId)===domain;
}

// Validate the stored definition, keep every other setting and never send
// publicationAccess. Omitting skills on PUT preserves its existing selection.
export async function preparePrompt(api,current,expected,prompt){
 const {id,applicationId,skills,publicationAccess,...other}=current;
 if(!id||!isGeoAgent(current.name)||!expected||current.systemPrompt!==expected)
   throw Error('原智能体提示词与备份不一致，停止更新。');
 const form={...other,systemPrompt:prompt};
 const path=definitions+'/'+id;
 await api(definitions+'/validate',{method:'POST',body:{target:{objectType:'platform:AgentDefinition',id},form}});
 return async()=>{
   if(!same(await api(path),current))throw Error('原智能体配置已变化，停止更新。');
   await api(path,{method:'PUT',body:form});
   const updated=await api(path);
   if(!same(updated,{...current,systemPrompt:prompt}))throw Error('提示词更新后配置不一致，请核对原智能体。');
   return updated;
 };
}
