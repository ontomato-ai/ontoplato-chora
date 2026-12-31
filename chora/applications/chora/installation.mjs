// Read IDs from the host's relocated manifest. Projection numbering can change on upgrade.
const names={map:'chora-workspace-map',chat:'chora-workspace-chat',history:'chora-workspace-history',historyReader:'chora-history-reader'};
export const legacy={panel:'chora-spatial-workbench',...names};
export function installedIds(app,panel,manifest){
 const ids=Object.fromEntries(Object.keys(names).map(k=>[k,manifest?.members?.[k]?.target?.projectionId]));
 const owned=(id,kind)=>typeof id==='string'&&id.startsWith(app+'-'+kind+'-')&&/^[1-9]\d*$/.test(id.slice((app+'-'+kind+'-').length));
 const conversationMap=manifest.members?.conversationMap?.target?.projectionId;
 if(panel===legacy.panel&&Object.keys(names).every(k=>ids[k]===legacy[k])){
   if(manifest.members?.conversationMap===undefined)return legacy;
   if(conversationMap!=='chora-workspace-conversation-map')throw Error('无法核对会话地图授权对象。');
   return {...legacy,conversationMap};
 }
 if(manifest.members?.conversationMap!==undefined&&(!owned(conversationMap,'projection')||
    Object.values(ids).includes(conversationMap)||conversationMap===manifest.members?.publishedMap?.target?.projectionId))
   throw Error('无法核对会话地图授权对象。');
 const viewer=manifest.members?.publishedMap?.target?.projectionId;
 const slot=manifest.components?.['published-map'];
 const viewerValid=viewer===undefined?slot==='domain-package:chora-editor:ChoraPublishedMap':
   slot===undefined&&owned(viewer,'projection')&&!Object.values(ids).includes(viewer);
 if(!/^app-[a-z0-9-]+$/.test(app)||!owned(panel,'panel')||
   !Object.values(ids).every(id=>owned(id,'projection'))||new Set(Object.values(ids)).size!==4||
   !viewerValid)
   throw Error('无法核对当前应用的授权对象，请检查安装登记。');
 return {panel,...ids,...conversationMap?{conversationMap}:{}};
}
