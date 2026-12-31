import {mkdtempSync,rmdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {displayService} from './display-service.mjs';

// Point the host at the immutable, already verified release. Credentials are read from a pipe.
async function start(){
 const [directory,lock,domainId,agentId]=process.argv.slice(2);
 const site=new URL(process.env.ONTOMATO_WORKBENCH_URL);
 if(site.protocol!=='https:'||!domainId||!agentId||process.stdin.isTTY)throw Error('config');
 const root=resolve(directory);
 const hashes=JSON.parse(readFileSync(lock,'utf8'));
 for(const file of ['display-layouts.json','render.py','official-assets.gz.b64','catalog.json','multi-map.json']){
   const value=createHash('sha256').update(readFileSync(join(root,file))).digest('hex');
   if(value!==hashes[file])throw Error('release');
 }
 let key='';
 for await(const part of process.stdin)key+=part;
 key=key.trim();
 if(!key)throw Error('identity');
 const api=async(path,{method='GET',body,signal}={})=>{
   const res=await fetch(site.origin+path,{method,redirect:'error',signal:signal??AbortSignal.timeout(15000),
     headers:{tk:key,'Content-Type':'application/json','Accept-Language':'zh-CN'},body:JSON.stringify(body)});
   if(!res.ok)throw Error('upstream');
   const data=await res.json();
   if(data?.success===false)throw Error('upstream');
   return data;
 };
 const agent=await api('/api/assistant/agent-definitions/'+encodeURIComponent(agentId));
 if(!agent.enabled||!agent.skills?.some(s=>s.name==='chora-spatial'&&s.preload&&String(s.namespace?.domainId)===domainId))
   throw Error('agent');
 const service=displayService({root,domainId,agentId,api});
 const dir=mkdtempSync(join(tmpdir(),'chora-'));
 const socket=join(dir,'map.sock');
 service.once('error',()=>{console.error('服务监听失败，请检查本机临时目录。');process.exitCode=1});
 service.listen(socket,()=>console.log(socket));
 const close=()=>service.close(()=>rmdirSync(dir));
 process.once('SIGINT',close);
 process.once('SIGTERM',close);
}
process.umask(0o077);
start().catch(()=>{console.error('启动失败，请检查服务地址、运行身份、智能体授权和技能包摘要。');process.exitCode=1});
