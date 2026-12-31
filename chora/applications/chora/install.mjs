import {historyPackage} from './history-package.mjs';
import {createHash} from 'node:crypto';
import {build} from './build.mjs';
import {createProject,entryRoot,canBuild} from '../../portable/protocol.mjs';
import {isGeoAgent,hasGeoSkill,definitions} from '../../geo-agent/identity.mjs';
import {componentId,name} from './package.mjs';

export async function inspect(api){
  const [listing,builder,navigation]=await Promise.all([
    api('/api/assistant/agents'),canBuild(api),api(entryRoot.slice(0,-1)+'?purpose=navigation')]);
  const selected=listing.agents.filter(a=>a.enabled&&isGeoAgent(a.name));
  if(selected.length!==1||!builder)throw Error('请核对地理智能体和应用构建入口。');
  const agentId=selected[0].id;
  const [detail,identity,releases]=await Promise.all([api(definitions+'/'+agentId),
    api('/api/data-query/user/getCur'),
    api('/api/domain-component-packages/resolve',{method:'POST',body:{componentIds:[componentId,historyPackage.componentId]}})]);
  const pkg=releases.packages.find(p=>p.name===name);
  if(!releases.packages.some(p=>p.name===historyPackage.name&&p.digest))throw Error('请先安装 Chora 分析记录组件。');
  if(!pkg?.digest)throw Error('请先核对本域的选区统计组件。');
  if(!hasGeoSkill(detail,String(identity.data.domainId)))
    throw Error('未核对到当前域地理技能。');
  const matches=navigation.data.filter(a=>['地图应用','地理 Chora'].includes(a.names?.['zh-CN']));
  return {agentId,matches,componentDigest:pkg.digest};
}

export async function publish(api,{appId,agentId,editorPath}){
  const files=await build({appId,agentId,editorPath});
  const digest=createHash('sha256').update(JSON.stringify(files)).digest('hex');
  const result=await api('/api/app-builder/projects/'+appId+'/publish-source',{method:'POST',body:{files}});
  if(result.appId!==appId||!result.releaseId||!result.commit)throw Error('未确认发布，请回读应用后再决定是否重试。');
  const {data}=await api(entryRoot+'catalogue/'+appId);
  const entry=data.panelUses?.find(v=>v.id==='workbench');
  if(data.id!==appId||entry?.path!=='/applications/'+appId+'/workbench'||entry.panelId!=='chora-spatial-workbench')
    throw Error('已发布，但入口回读不匹配。请检查应用目录。');
  return {appId,path:entry.path,agentId,releaseId:result.releaseId,commit:result.commit,digest};
}

export async function install(api,previous,remember){
  const {agentId,matches}=await inspect(api);
  if(matches.some(v=>v.id!==previous?.appId)||previous&&previous.agentId!==agentId)
    throw Error('发现其他同名入口或智能体已变化，未覆盖。');
  const appId=previous?.appId??await createProject(api,'地理 Chora');
  const ids={appId,agentId,editorPath:previous?.editorPath};
  if(!previous)await remember(ids);
  return publish(api,ids);
}
