import {historyAccess} from './history-access.mjs';
import {bundleHistory,historyPackage} from './history-package.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {connect} from '../../portable/connection.mjs';
import {inspect,install} from './install.mjs';
import {bundle} from './package.mjs';
import {domainEditor} from './domain-package.mjs';

async function main([mode,dir,...args]){
  if(!dir||!['history-plan','history-apply','history-revert','bundle-history','prepare-history','install-history','bundle','inspect','prepare','install-editor','publish'].includes(mode))
    throw Error('请按 README.md 选择操作并指定交付目录。');
  const destination=resolve(dir);
  await mkdir(destination,{recursive:true,mode:0o700});
  if(mode==='bundle-history'){console.log(await bundleHistory(destination));return}
  if(mode==='bundle'){
    console.log(await bundle(destination));
    return;
  }
  const [site,account,domain,archive,priorDigest]=args;
  if(!account||!domain||!site)throw Error('缺少站点、账号或域。');
  const {api,user}=await connect(site,account,domain);
  if(['prepare','install-editor','prepare-history','install-history'].includes(mode)){
    if(!archive)throw Error('请指定本地组件 ZIP。');
    const receipt=await domainEditor(api,archive,mode.startsWith('install-'),priorDigest,mode.endsWith('-history')?historyPackage:undefined);
    console.log(receipt);
    return;
  }
  const {matches,agentId,componentDigest}=await inspect(api);
  if(mode==='inspect'){
    console.log({agentId,componentDigest,applications:matches.map(v=>v.id)});
    return;
  }
  const file=resolve(destination,'project.json');
  const key={site,domain,owner:String(user.id)};
  const previous=await readFile(file,'utf8').then(JSON.parse).catch(error=>{
    if(error.code!=='ENOENT')throw error;
    return null;
  });
  if(previous&&Object.entries(key).some(([k,v])=>previous[k]!==v))
    throw Error('项目登记与当前站点、域或账号不同，未更新。');
  if(mode.startsWith('history-')){
    if(!previous?.appId||previous.agentId!==agentId||!matches.some(item=>item.id===previous.appId))
      throw Error('历史读取授权需要当前工作台的已有登记。');
    const access=historyAccess(api,previous.appId,previous.installation);
    const backup=resolve(destination,'history-access-before.json');
    if(mode==='history-plan'){
      const before=await access.inspect();
      await writeFile(backup,JSON.stringify(before),{flag:'wx',mode:0o600});
      console.log({eligible:before.targets.length});
      return;
    }
    const before=JSON.parse(await readFile(backup,'utf8'));
    const changed=await access.apply(before,mode==='history-revert');
    const after=await access.inspect();
    console.log({changed,eligible:after.targets.length,linked:after.targets.filter(t=>t.policies.includes(after.permission)).length});
    return;
  }
  const result=await install(api,previous,ids=>writeFile(file,JSON.stringify({...key,...ids}),{flag:'wx',mode:0o600}));
  await writeFile(resolve(destination,'release-'+result.releaseId+'.json'),JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log(result);
}
main(process.argv.slice(2)).catch(error=>{
  const message=error?.stage?'平台请求失败，请核对入口、域、权限和版本。':error?.message;
  console.error(message,error?.stage??'',error?.status??'',error?.reason??'');
  process.exitCode=1;
});
