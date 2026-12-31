import {resolve,join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {authenticate,origin} from '../platform/platform-api.mjs';
import {install} from './install.mjs';
import assert from 'node:assert/strict';

const [, ,domain,analyst,folder,option]=process.argv;
assert.equal(origin,'http://127.0.0.1:3000');
assert(/^\d+$/.test(domain)&&/^[a-f0-9-]{36}$/.test(analyst)&&folder,'需要域 ID、分析助手 ID 和构建目录');
assert(!option||option==='--apply','默认只读，首次安装使用 --apply');
assert(process.env.PUMP_ACCOUNT_FILE,'请配置本机 PUMP_ACCOUNT_FILE 引用');
const authenticateAdmin=async()=>{
 const api=await authenticate(domain,'admin1',(await readFile(process.env.PUMP_ACCOUNT_FILE,'utf8')).trim());
 const {data}=await api('/api/data-query/user/getCur');
 assert.equal(String(data.domainId),domain);
 return api;
};
const dir=resolve(folder);
const metadata=JSON.parse(await readFile(join(dir,'deployment.json'),'utf8'));
if(metadata.domain!==undefined)assert.equal(metadata.domain,domain,'构建目标域不一致');
if(option)await install(await authenticateAdmin(),dir,{domain,analyst,apply:true});
const summary=await install(await authenticateAdmin(),dir,{domain,analyst});
console.log(JSON.stringify(summary,null,2));
