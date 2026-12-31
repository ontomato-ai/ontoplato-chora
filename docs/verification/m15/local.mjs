// Only for a fresh, isolated M1.5 Compose project. No user-supplied origin.
import {readFileSync} from 'node:fs';
import {constants,publicEncrypt,createHmac} from 'node:crypto';
import {resolve} from 'node:path';
const stock=process.argv[1]===resolve(import.meta.dirname,'../m113/cycle.mjs');
export const origin=stock?'http://127.0.0.1:19327':'http://127.0.0.1:19315';
export const lab=resolve(import.meta.dirname,stock?'../../../dist/stockarm':'../../../dist/m15');
const config=Object.fromEntries(readFileSync(resolve(lab,'deploy/.env'),'utf8').split('\n').filter(s=>s.includes('=')).map(s=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)]));
if(config.COMPOSE_PROJECT_NAME!==(stock?'chora12arm':'chora15')||config.PORT!==new URL(origin).host||!config.ONTOMATO_INITIAL_SUPER_ADMIN_PASSWORD)throw Error('请先创建隔离环境');
export function password(user){
 const root=config.ONTOMATO_INITIAL_SUPER_ADMIN_PASSWORD;
 return user==='superAdmin'?root:'Aa1!'+createHmac('sha256',root).update(user).digest('hex').slice(0,24);
}
export const dq='/api/data-query';
export const post=body=>({method:'POST',body});
export function client(tk){
 return async(path,{body,method='GET',idempotencyKey,optional=false,createFile=false}={})=>{
  if(!path.startsWith('/api/')||new URL(path,origin).origin!==origin)throw Error('只允许访问本地 API');
  if(createFile&&(method!=='PUT'||!/^\/api\/application-files\/app-[a-f0-9-]+\/files\/chora-edit-history-v1\/chora-edit-[a-f0-9]{32}\.json\?use=workbench$/.test(path)))throw Error('仅允许恢复验收编辑记录');
  const json=body!==undefined&&!(body instanceof FormData);
  const res=await fetch(origin+path,{method,body:json?JSON.stringify(body):body,signal:AbortSignal.timeout(120000),redirect:'manual',
   headers:{'Accept-Language':'zh-CN','X-Requested-With':'XMLHttpRequest',...tk?{tk}:{},...json?{'Content-Type':'application/json'}:{},...createFile?{'If-None-Match':'*','Content-Type':'application/octet-stream'}:{},...idempotencyKey?{'Idempotency-Key':idempotencyKey}:{}}});
  if(path==='/api/dashboards'&&res.status===302)throw Object.assign(Error('仪表盘目录重定向'),{code:'DASHBOARD_LIST_REDIRECT'});
  if(res.status===204)return null;
  if(optional&&res.status===404)return null;
  const value=await res.json().catch(()=>null);
  if(!res.ok||value===null||value.success===false){
   const code=String(value?.error?.code??value?.code??'');
   const msg=String(value?.error?.message??value?.message??'');
   const reason=/sso|password|config|domain\/create|users\/save/i.test(path)||/token|password|secret|cookie|tk=|bearer/i.test(msg)?'':msg.slice(0,220);
   throw Object.assign(Error([method,path.split('?')[0],res.status,/^[A-Z0-9_]{1,64}$/.test(code)?code:'',reason].join(' ')),{status:res.status,code:/^[A-Z0-9_]{1,64}$/.test(code)?code:undefined});
  }
  return value;
 };
}
async function encryption(){
 const {data}=await client()(dq+'/sso/publicKey');
 const key=data.publicKey.includes('BEGIN')?data.publicKey:'-----BEGIN PUBLIC KEY-----\n'+data.publicKey+'\n-----END PUBLIC KEY-----';
 return value=>publicEncrypt({key,padding:constants.RSA_PKCS1_PADDING},Buffer.from(value)).toString('base64');
}
export async function login(user,domainId){
 const encrypt=await encryption();
 const {data}=await client()(dq+'/sso/doLogin',post({loginCode:encrypt(user),password:encrypt(password(user)),...domainId?{domainId}:{}}));
 if(!data?.tk)throw Error('登录失败');
 const api=client(data.tk);
 const {data:actor}=await api(dq+'/user/getCur');
 if(actor.loginCode!==user||String(actor.domainId||'')!==String(domainId||''))throw Error('账号或域错误');
 return api;
}
export async function domain(side,create=false){
 if(!['east','west','trial','fresh','shop','clean','blank','retain','vault'].includes(side))throw Error('未知测试域');
 const root=await login('superAdmin');
 const m16=['trial','fresh','shop'].includes(side);
 const m110=['clean','blank'].includes(side);
 if(stock&&(create||!['retain','east'].includes(side)))throw Error('仅允许读取已建测试域');
 const name=stock&&side==='east'?'Chora Stock east':side==='vault'?'Chora M112 vault':side==='retain'?'Chora M111 retain':m110?'Chora M110 '+side:m16?'Chora M16 '+side:'Chora M15 B '+side;
 const user=side==='vault'?'chora112vault':side==='retain'?'chora111retain':m110?'chora110'+side:m16?'chora16'+side:'chora15b'+side;
 const list=async()=>(await root(dq+'/domain/listWithAdmins',post({}))).data.filter(d=>d.name===name);
 const exists=create&&(await list()).length>0;
 if((m110||side==='vault'||side==='retain')&&exists)throw Error('隔离域已存在，请保留原数据并使用新环境');
 if(create&&!exists){
  const encrypt=await encryption();
  await root(dq+'/domain/create',post({domainName:name,domainDesc:side==='vault'?'M1.12 isolated test':side==='retain'?'M1.11 isolated test':m110?'M1.10 isolated test':'M1.5 isolated test',adminLoginCode:user,adminPassword:encrypt(password(user))}));
 }
 const rows=await list();
 if(rows.length!==1||!rows[0].id)throw Error('测试域不存在或重复');
 const domainId=String(rows[0].id);
 return {domainId,user,api:await login(user,domainId)};
}
