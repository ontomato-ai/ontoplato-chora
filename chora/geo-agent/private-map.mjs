// Only the asset builder receives the deployment record. Do not embed the
// entire record, a model prompt or any session data in the generated Skill.
export function privateMapDefine(record,domainId){
 if(!domainId||record?.domain!==domainId||typeof record.owner!=='string'||
    !/^[\w-]+$/.test(record.owner)||typeof record.appId!=='string'||!/^app-[a-z0-9-]{1,60}$/.test(record.appId))
   throw Error('请核对目标域、地图应用标识和所有者。');
 return {CHORA_PRIVATE_MAP:JSON.stringify({domainId,ownerId:record.owner,appId:record.appId})};
}
