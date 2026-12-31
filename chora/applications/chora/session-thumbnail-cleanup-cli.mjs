import {readFile} from 'node:fs/promises';
import {connect,connectWithApiKey} from '../../portable/connection.mjs';
import {runSessionThumbnailCleanup,sweepSessionThumbnails} from './session-thumbnail-cleanup.mjs';

async function main([projectPath,login,mode='watch',interval='15000',session]){
  if(!projectPath||!login||!['once','watch'].includes(mode))throw Error('参数为项目登记路径、登录账号、once 或 watch、间隔毫秒、可选会话 ID。');
  const project=JSON.parse(await readFile(projectPath,'utf8'));
  if(!project.domain||!project.owner||!/^app-[a-z0-9-]+$/.test(project.appId))throw Error('项目登记缺少应用、业务域或账号。');
  const credentialFile=process.env.CHORA_CLEANUP_API_KEY_FILE;
  const {api,user}=credentialFile
    ?await connectWithApiKey(project.site,login,project.domain,(await readFile(credentialFile,'utf8')).trim())
    :await connect(project.site,login,project.domain);
  if(String(user.id)!==String(project.owner))throw Error('账号与项目登记不匹配。');
  const options={appId:project.appId,session};
  const report=result=>console.log(JSON.stringify({time:new Date().toISOString(),...result}));
  if(mode==='once'){
    const result=await sweepSessionThumbnails(api,options);
    report(result);
    if(result.failures||result.conflicts)process.exitCode=1;
    return;
  }
  const stop=new AbortController();
  for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>stop.abort());
  await runSessionThumbnailCleanup(api,options,{interval:Number(interval),signal:stop.signal,report});
}

main(process.argv.slice(2)).catch(error=>{
  console.error('会话缩略图清理停止。',error.status??'',error.reason??error.name);
  process.exitCode=1;
});
