import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {ensure} from './plan.mjs';
import {connectWithApiKey} from '../portable/connection.mjs';

export async function startRoles(api,root,folder,key,config,tasks){
 const {domain,login,network,platform,origin}=config;
 const dir=join(folder,'roles');
 mkdirSync(dir,{recursive:true,mode:0o700});
 const secret=join(dir,'credential');
 const supplied=process.env.CHORA_SYNC_API_KEY;
 const existing=existsSync(secret)&&readFileSync(secret,'utf8');
 let credential=supplied||existing;
 if(!credential){
   const {data}=await api('/api/data-query/user/apiKeys/create',{method:'POST',body:{name:'Chora sync '+key}});
   ensure(data?.apiKey,'无法创建同步专用凭据，请提供 CHORA_SYNC_API_KEY');
   credential=data.apiKey;
   writeFileSync(secret,credential,{mode:0o600,flag:'wx'});
 }
 const {api:check}=await connectWithApiKey(origin,login,domain,credential);
 ensure((await check('/api/market/installations')).canChange,'同步身份无权管理该域');
 if(supplied&&existing!==supplied){
   writeFileSync(secret+'.new',credential,{mode:0o600});
   renameSync(secret+'.new',secret);
 }
 const env={...process.env,CHORA_NETWORK:network,CHORA_PLATFORM:platform};
 delete env.CHORA_SYNC_API_KEY;
 const compose=(args,input)=>execFileSync('docker',['compose','-p',key+'-roles','-f',
   join(root,'scene-service/roles.yaml'),...args],{env,input,timeout:150000,stdio:['pipe','pipe','pipe']});
 compose(['build','roles']);
 // Docker may be remote. Pass the configuration by stdin, never via image layers or arguments.
 compose(['run','--rm','-T','--no-deps','roles','node','-e',`
   const fs=require('fs'),name='/run/chora/plan.json';
   fs.writeFileSync(name+'.new',fs.readFileSync(0),{mode:0o600});
   fs.renameSync(name+'.new',name);
 `],JSON.stringify({domain,login,tasks,credential}));
 compose(['up','-d','--force-recreate','--wait','--wait-timeout','90']);
}
