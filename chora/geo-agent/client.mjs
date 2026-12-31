import {guardQueries} from './source-availability.mjs';
export function client(workbench,ontology,tk){
 if(!workbench||!ontology||!tk)throw Error('缺少当前执行身份');
 return guardQueries(async (path,{method='GET',body,optional=false,text=false}={})=>{
   if(!path.startsWith('/api/')||path.includes('..'))throw Error('接口路径无效');
   const url=path.startsWith('/api/data-query/')?ontology+path.slice('/api/data-query'.length):workbench+path;
   const res=await fetch(url,{method,redirect:'error',headers:{tk,'Accept-Language':'zh-CN',
     ...body?{'Content-Type':'application/json'}:{}},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(path.startsWith('/api/dashboards/')?120000:30000)});
   if(optional&&res.status===404)return null;
   if(text&&res.ok)return res.text();
   const value=await res.json().catch(()=>null);
   if(!res.ok||!value||value.success===false){
     const code=String(value?.code??value?.error?.code??'');
     throw Object.assign(Error(method+' '+path.split('?')[0]+' HTTP '+res.status+' '+(/^[a-z_0-9]+$/i.test(code)?code:'')),{status:res.status});
   }
   return value;
 });
}
