import {getToken} from '@ontomato/platform-auth';
import {ensure} from './plan.mjs';
import {openCatalog} from './catalog.mjs';

const market='/api/market/';
function session(){
 const login=getToken();
 return async(path,{method='GET',body,key,archive=false}={})=>{
   ensure(login&&getToken()===login&&path.startsWith('/api/'),'登录状态变化，请重新打开市场');
   const json=body!==undefined&&!(body instanceof FormData);
   const res=await fetch(path,{method,redirect:'error',signal:AbortSignal.timeout(120000),
     headers:{tk:login,'X-Requested-With':'XMLHttpRequest',...(json?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},
     body:json?JSON.stringify(body):body});
   if(res.status===404&&path.startsWith(market+'bundles/')&&!archive)return null;
   if(archive&&res.ok)return new Uint8Array(await res.arrayBuffer());
   if(res.status===204)return null;
   const value=await res.json().catch(()=>null);
   const code=value?.error?.code??value?.code;
   ensure(res.ok&&value!==null&&value.success!==false,'请求失败 '+res.status+' '+(/^[A-Z_0-9]+$/.test(code)?code:''));
   return value;
 };
}

export function openMarket(){
 return openCatalog(session(),localStorage);
}
