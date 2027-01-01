import {binding as appBinding} from './catalog.mjs';
import {adopt,legacyService} from './adoption.mjs';
import {randomUUID,verify} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {connect,connectWithApiKey} from '../portable/connection.mjs';
import {bindMarketAgent} from '../applications/chora/market-agent.mjs';
import {componentAccess} from './component-access.mjs';
import {cleanup} from './component-cleanup.mjs';
import {compatibleUpgrade,permissions,resolved} from './compatible-upgrade.mjs';
import {openNative} from './native.mjs';
import {ensure,validate,select,matches,same} from './plan.mjs';
import {slot,hash,materialize,settings} from './instance.mjs';

const read=p=>JSON.parse(readFileSync(p));
function save(path,data){
 writeFileSync(path+'.tmp',JSON.stringify(data),{mode:0o600});
 renameSync(path+'.tmp',path);
}
async function companion(root,key,env){
 const run=(...args)=>execFileSync('docker',['compose','-p',key,'-f',join(root,'scene-service/compose.yaml'),...args],
   {env,encoding:'utf8',timeout:180000,stdio:['ignore','pipe','pipe']}).trim();
 const node=(code,...args)=>run('exec','-T','scene-acl','node','-e',code,...args);
 run('up','-d','--build');
 const port=run('port','scene-acl','8080').split(':').at(-1);
 ensure(/^\d+$/.test(port),'授权服务端口未就绪');
 let pin;
 for(let i=0;i<20&&!pin;i++){
   await wait(250);
   pin=node("const fs=require('fs'),p='/data/identity.pub';if(fs.existsSync(p))console.log(fs.readFileSync(p,'utf8'))");
 }
 return {port,pin,bind(data){
   node(`const fs=require('fs'),p='/data/binding.json',v=process.argv[1];
   if(!fs.existsSync(p))fs.writeFileSync(p,v,{flag:'wx',mode:0o600});
   if(fs.readFileSync(p,'utf8')!==v)process.exit(1)`,JSON.stringify(data));
 }};
}
async function checkService(origin,url,pin){
 const challenge=randomUUID();
 const response=await fetch(url,{method:'POST',headers:{origin,'content-type':'application/json'},
   redirect:'error',signal:AbortSignal.timeout(10000),body:JSON.stringify({action:'verify',challenge})});
 ensure(response.ok&&response.headers.get('access-control-allow-origin')===origin,'授权服务不可达或来源不匹配');
 const {proof}=await response.json();
 ensure(verify(null,Buffer.from('chora:'+challenge),{format:'der',type:'spki',key:Buffer.from(pin,'base64')},
   Buffer.from(proof,'base64')),'授权服务身份校验失败');
}
async function install(api,folder,origin,domain,target){
 const options={api,folder,origin,domain};
 const store=await openNative(options);
 if(store.current?.version!==target.version||store.pending){
   const choice=store.choices.find(c=>c.sha256===target.sha256);
   ensure(choice&&(!store.current||choice.previous===store.current.version),'只支持新装或相邻升级');
   const checks=await store.preview(choice);
   for(const r of checks)console.log(r.product,r.status);
   ensure(!checks.some(r=>r.blocked),'市场预检失败，未开始本次写入');
   await store.change(choice,console.log);
 }
 const rows=select((await api('/api/market/installations')).installations,target);
 ensure(rows.every((r,i)=>matches(r,target.products[i])),'安装库存不一致');
 const appId=rows[0].products.find(p=>p.kind==='APPLICATION').id;
 const agentId=Object.values(rows[0].inputs).find(i=>i.inputType==='AGENT').id;
 const result=await bindMarketAgent(api,target,appId,agentId);
 ensure(result.status==='ready'&&!result.changed,'智能体未就绪');
 return {appId,agentId};
}
async function maintain(api,folder,rows,mode){
 const inventory=(await api('/api/market/installations')).installations;
 const known=[],tasks=[];
 for(const row of rows){
   const file=join(folder,'components-'+row.version+'.json');
   if(!existsSync(file))continue;
   const receipt=read(file);
   ensure(receipt.complete,'组件升级未完成，请先恢复安装');
   const source={row,archive:readFileSync(join(folder,row.file))};
   const target=resolved(source,receipt).row;
   const {aliases,ids}=receipt;
   const access=componentAccess(api,ids.appId,permissions(source,aliases,Object.keys(aliases)));
   tasks.push({access,target,ids,installed:receipt.installed});
   for(const [i,p] of target.products.entries())if(receipt.installed)known.push({...p,instanceId:receipt.installed[i]});
 }
 if(!tasks.length)return {mode,managed:0};
 const {access,target,ids,installed}=tasks.at(-1);
 const active=select(inventory,target);
 ensure(target.version===rows.at(-1).version&&active.every((r,i)=>matches(r,target.products[i])&&
   (!installed||installed[i]===r.instanceId))&&same(appBinding(active[0]),ids)&&active.slice(1).every(r=>
   Object.values(active[0].inputs).some(i=>i.inputType==='PACKAGE'&&i.installationId===r.instanceId)),'当前应用或依赖变化');
 if(mode==='sync'){
   const policies=await access.sync(target.version);
   for(const old of tasks.slice(0,-1)){
     ensure(same(old.ids,ids),'历史授权归属变化');
     await old.access.sync(old.target.version,true);
   }
   return {mode,policies};
 }
 const legacy=join(folder,'adoption.json');
 if(existsSync(legacy))known.push(...read(legacy).row.products);
 return cleanup(api,access,target,known,mode==='cleanup');
}
export async function deploy(api,root,config,mode='install'){
 ensure(['install','audit','cleanup','sync'].includes(mode),'未知维护操作');
 const {origin,domain,network,platform,state,endpoint,port}=config;
 ensure(!port||Number.isInteger(port)&&port>=1&&port<=65535,'端口无效');
 ensure(new URL(origin).hostname==='127.0.0.1'||endpoint,'非本机站点请指定 HTTPS 授权服务入口');
 ensure(/^[\w-]+$/.test(domain)&&network&&state&&/^https?:$/.test(new URL(platform).protocol)&&new URL(platform).origin===platform,'检查域、网络、状态目录和内部网关');
 const actor=(await api('/api/data-query/user/getCur')).data;
 const inventory=await api('/api/market/installations');
 ensure(String(actor.domainId)===domain&&inventory.scope.domainId===domain&&inventory.canChange,'域或安装权限不符');
 const key='chora-'+hash(JSON.stringify([origin,domain])).slice(0,24);
 const folder=resolve(state,key);
 mkdirSync(folder,{recursive:true,mode:0o700});
 const lock=join(folder,'deploy.lock');
 writeFileSync(lock,String(process.pid),{flag:'wx'});
 try{
   const catalog=join(folder,'catalog.json'),record=join(folder,'service.json');
   const rows=existsSync(catalog)?read(catalog):[];
   if(mode!=='install'){
     validate(rows,domain);
     return await maintain(api,folder,rows,mode);
   }
   const [template]=read(join(root,'catalog.json'));
   validate([template],slot);
   if(rows.length)validate(rows,domain);
   const existing=rows.find(r=>r.version===template.version);
   ensure(!existing||existing===rows.at(-1),'不允许降级');
   const takeover=join(folder,'adoption.json');
   let legacy=existsSync(takeover)?read(takeover):null;
   if(!legacy&&!rows.length&&inventory.installations.some(i=>template.products.some(p=>p.id===i.id))){
     legacy=await adopt(api,inventory.installations,domain,template.version);
   }
   const old=existsSync(record)?read(record):null;
   ensure(!old||old.network===network&&old.platform===platform,'服务网络配置变化');
   const service=legacy?legacyService(config,legacy.ids.appId):await companion(root,key,{...process.env,CHORA_DOMAIN:domain,CHORA_ORIGIN:origin,
     CHORA_NETWORK:network,CHORA_PLATFORM:platform,CHORA_PORT:old?.port||port||''});
   const url=endpoint||'http://127.0.0.1:'+service.port+'/scenes';
   const binding=settings(origin,url,service.pin);
   ensure(!old||old.binding===binding,'服务地址或身份已变化，请核对状态卷');
   save(record,{binding,network,platform,port:service.port});
   await checkService(origin,url,service.pin);
   if(legacy&&!existsSync(takeover))save(takeover,legacy);
   const {row,archive}=materialize(template,readFileSync(join(root,template.file)),domain,binding,
     existing?existing.previous:rows.at(-1)?.version??null,(!rows.length||existing&&rows.length===1)?legacy?.row:null);
   ensure(!existing||existing.sha256===row.sha256,'同版本内容发生变化');
   if(!existing){
     rows.push(row);
     validate(rows,domain);
     writeFileSync(join(folder,row.file),archive);
     save(catalog,rows);
   }
   const receipt=r=>join(folder,'components-'+r.version+'.json');
   const load=r=>r&&existsSync(receipt(r))?read(receipt(r)):null;
   const prev=rows.at(-2);
   const prior=prev?{row:prev,archive:readFileSync(join(folder,prev.file))}:legacy?{adoption:legacy}:null;
   const ids=await compatibleUpgrade(api,{row,archive},prior,load(prev),load(row),value=>save(receipt(row),value))
     ??await install(api,folder,origin,domain,row);
   service.bind({domain,origin,appId:ids.appId});
   if(load(row))await maintain(api,folder,rows,'sync');
   return {...ids,domainId:domain,version:row.version,endpoint:url};
 }finally{unlinkSync(lock)}
}
async function main(){
 const mode=process.argv[3]??'install';
 ensure(process.argv.length>=3&&process.argv.length<=4,'用法 node install.mjs 配置文件路径 [sync|watch|audit|cleanup]');
 const config=read(resolve(process.argv[2]));
 const key=['sync','watch'].includes(mode)&&process.env.CHORA_SYNC_API_KEY;
 const {api}=key?await connectWithApiKey(config.origin,config.login,config.domain,key)
   :await connect(config.origin,config.login,config.domain);
 if(mode==='watch'){
   for(;;){
     try{
       console.log(JSON.stringify(await deploy(api,import.meta.dirname,config,'sync')));
     }catch(error){
       if(error.code!=='EEXIST'||!error.path?.endsWith('deploy.lock'))throw error;
       console.warn('安装或维护锁被占用，下轮重新核对');
     }
     await wait(60000);
   }
 }
 const result=await deploy(api,import.meta.dirname,config,mode);
 if(mode!=='install')return console.log(JSON.stringify(result));
 console.log('Chora',result.version,config.origin+'/#/applications/'+result.appId+'/workbench');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{
 console.error(e.status||'',e.stage||'',e.reason||e.code||'',!e.cmd&&/[一-龥]/u.test(e.message)?e.message:'安装失败，请检查配置、Docker Compose 和状态目录');
 process.exitCode=1;
});
