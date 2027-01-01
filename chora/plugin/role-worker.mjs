import {readFileSync,writeFileSync,rmSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {syncRoles} from './role-plan.mjs';
import {ensure} from './plan.mjs';

const platform=process.env.PLATFORM;
const {login,domain,tasks,credential:key}=JSON.parse(readFileSync('/run/chora/plan.json'));

ensure(key&&domain&&new URL(platform).origin===platform,'同步服务配置错误');
async function api(path,{method='GET',body}={}){
 ensure(path.startsWith('/api/')&&new URL(path,platform).origin===platform,'同步路径异常');
 const res=await fetch(platform+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),
   headers:{'X-API-Key':key,'X-Domain-Id':domain,'Content-Type':'application/json','X-Requested-With':'XMLHttpRequest'},
   body:JSON.stringify(body)});
 if(!res.ok)throw Object.assign(Error('同步请求失败'),{status:res.status});
 const item=await res.json();
 ensure(item&&item.success!==false,'平台拒绝同步');
 return item;
}
for(;;){
 try{
   const {data:user}=await api('/api/data-query/user/getCur');
   ensure(String(user.domainId)===domain&&user.loginCode.toLowerCase()===login.toLowerCase(),'同步身份变化');
   const inventory=await api('/api/market/installations');
   ensure(inventory.canChange&&inventory.scope.domainId===domain,'同步范围异常');
   const count=await syncRoles(api,tasks,inventory.installations);
   writeFileSync('/tmp/ready',String(count));
   console.log('Chora sync OK',count);
 }catch(e){
   rmSync('/tmp/ready',{force:true});
   console.error('Chora sync failed',e.status??'检查身份、依赖或策略，下一轮重试');
 }
 await wait(60000);
}
