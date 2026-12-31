import {publicEncrypt,constants} from 'node:crypto';
import {stdin,stdout} from 'node:process';

// The terminal is owned by the operator. Never accept passwords on the command
// line, store sessions on disk, log response bodies, or follow login redirects.
async function hidden(login){
 if(!stdin.isTTY)throw Error('请在交互式终端登录，禁止重定向口令。');
 stdout.write(login+' 登录密码（输入不回显，回车提交，Ctrl+C 取消） ');
 stdin.setRawMode(true);stdin.resume();
 try{
   return await new Promise((resolve,reject)=>{
     let value='';
     function done(error){
       stdin.off('data',receive);clearTimeout(timer);
       if(error||!value)reject(Error('已取消登录。'));else resolve(value);
     }
     const timer=setTimeout(()=>done(true),300000);
     function receive(chunk){
       for(const char of chunk.toString()){
         if(char==='\r'||char==='\n')return done(false);
         if(char==='\x03'||char==='\x04')return done(true);
         if(char==='\x7f'||char==='\b')value=value.slice(0,-1);
         else if(char>=' ')value+=char;
       }
     }
     stdin.on('data',receive);
   });
 }finally{stdin.setRawMode(false);stdin.pause();stdout.write('\n')}
}
function createApi(origin,authentication){
 const url=new URL(origin);
 if(url.origin!==origin||url.protocol!=='https:'&&url.hostname!=='127.0.0.1')throw Error('须指定 HTTPS 站点根地址。');
 return async function api(path,{method='GET',body,idempotencyKey}={}){
   if(!path.startsWith('/api/')||new URL(path,origin).origin!==origin)throw Error('非站内接口');
   const json=body!==undefined&&!(body instanceof FormData);
   const response=await fetch(origin+path,{method,redirect:'error',signal:AbortSignal.timeout(45000),
     headers:{'Accept-Language':'zh-CN','X-Requested-With':'XMLHttpRequest',
       ...authentication(),...json?{'Content-Type':'application/json'}:{},
       ...idempotencyKey?{'Idempotency-Key':idempotencyKey}:{}},body:json?JSON.stringify(body):body});
   if(response.status===204)return null;
   const value=await response.json().catch(()=>null);
   if(!response.ok||!value||value.success===false){
     const code=value?.error?.code??value?.code;
     const detail=String(value?.error?.message??value?.message??'');
     const issue=['组件包','面板','投影','授权','图标','入口','应用标识','应用构建','component','package','panel','projection','permission','icon','entry','source','workspace']
       .filter(term=>detail.toLowerCase().includes(term));
     throw Object.assign(Error('平台请求未成功'),{status:response.status,stage:path.split('?')[0],issue,
       reason:/^[A-Z0-9_]{1,65}$/.test(String(code))?code:'CHECK_RESPONSE'});
   }
   return value;
 }
}
async function currentUser(api,login,domain){
 const {data:user}=await api('/api/data-query/user/getCur');
 if(!user?.id||user.loginCode?.toLowerCase()!==login.toLowerCase()||
     (domain?String(user.domainId)!==domain:!!user.domainId))throw Error('账号或业务域不匹配，已停止。');
 return {api,user};
}
export async function connectWithApiKey(origin,login,domain,apiKey){
 if(!apiKey||!domain)throw Error('后台任务需要业务域及专用 API Key。');
 const api=createApi(origin,()=>({'X-API-Key':apiKey,'X-Domain-Id':domain}));
 return currentUser(api,login,domain);
}
export async function connect(origin,login,domain){
 let session;
 const api=createApi(origin,()=>session?{tk:session}:{});
 console.log('登录站点',origin,'身份',login,domain?'业务域 '+domain:'部署维护');
 const {data}=await api('/api/data-query/sso/publicKey');
 const key=data.publicKey.includes('BEGIN')?data.publicKey:'-----BEGIN PUBLIC KEY-----\n'+data.publicKey+'\n-----END PUBLIC KEY-----';
 const encrypt=text=>publicEncrypt({key,padding:constants.RSA_PKCS1_PADDING},Buffer.from(text)).toString('base64');
 const response=await api('/api/data-query/sso/doLogin',{method:'POST',body:{
   loginCode:encrypt(login),password:encrypt(await hidden(login)),...domain?{domainId:domain}:{}}});
 session=response.data?.tk;
 if(!session)throw Error('未获得登录会话，请检查账号、域或登录方式。');
 return currentUser(api,login,domain);
}
