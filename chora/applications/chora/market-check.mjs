import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {connect} from '../../portable/connection.mjs';
import {bindMarketAgent,preloadMarketAgent} from './market-agent.mjs';

const [folder,site,login,domainId,appId,agentId,mode,...extra]=process.argv.slice(2);
if(!agentId||extra.length||![undefined,'--apply'].includes(mode))throw Error('需要交付目录、站点、账号、域、应用 ID、智能体 ID，可选 --apply。');
let binding;
try{binding=JSON.parse(await readFile(join(folder,'binding.json'),'utf8'))}
catch{throw Error('请检查目标域交付目录和 binding.json。')}
if(!URL.canParse(site)||new URL(site).origin!==site)throw Error('请指定站点根地址。');
if(binding?.domainId!==domainId)throw Error('交付目录不是指定业务域。');
try{
 const {api}=await connect(site,login,domainId);
 const options={apply:mode==='--apply'};
 console.log(appId==='--before-install'?await preloadMarketAgent(api,binding,agentId,options):
   await bindMarketAgent(api,binding,appId,agentId,options));
}catch(error){
 console.error(error.stage||error instanceof TypeError||error instanceof SyntaxError?'站点请求失败，请核对权限与当前配置。':error.message,error.status??'');
 process.exitCode=1;
}
