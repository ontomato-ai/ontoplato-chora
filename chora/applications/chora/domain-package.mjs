import {readFile} from 'node:fs/promises';
import * as editor from './package.mjs';

export async function domainEditor(api,archive,apply=false,priorDigest,resource=editor){
  const {componentId,name}=resource;
  const bytes=await readFile(archive);
  const root='/api/domain-component-packages/';
  const resolve=async()=>{
    try{
      const result=await api(root+'resolve',{method:'POST',body:{componentIds:[componentId]}});
      return result.packages.find(p=>p.name===name)?.digest;
    }catch(error){
      if((error.status??error.http)===404&&(error.reason??error.info)==='COMPONENT_UNAVAILABLE')return null;
      throw error;
    }
  };
  const upload=async mode=>{
    const body=new FormData();
    body.set('mode',mode);
    body.set('archive',new Blob([bytes]),name+'.zip');
    body.set('publicationAccess',JSON.stringify({kind:'self'}));
    const result=await api(root+'install',{method:'POST',body});
    if(result.name!==name||result.componentIds?.length!==1||result.componentIds[0]!==componentId||
      !/^[a-f0-9]{64}$/.test(result.digest))throw Error('域内地图组件的登记摘要不匹配。');
    return result;
  };
  const before=await resolve();
  const candidate=await upload('inspect');
  if(!apply||before===candidate.digest)return {before,candidate};
  if(before!==(priorDigest??null)||await resolve()!==before)throw Error('此前已存在域内工作区组件，未覆盖。');
  const installed=await upload('install');
  if(installed.digest!==candidate.digest||await resolve()!==candidate.digest)throw Error('安装回读未确认，请检查组件目录。');
  return {before,installed};
}
