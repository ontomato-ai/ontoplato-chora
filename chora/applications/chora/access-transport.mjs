function runAccessWorker(){
 const pending=new Map();
 self.onmessage=async({data:{id,path,token,method,body}})=>{
   if(path===undefined){pending.get(id)?.abort();return}
   const controller=new AbortController();
   pending.set(id,controller);
   try{
     const response=await fetch(path,{method,body,redirect:'error',credentials:'same-origin',signal:controller.signal,
       headers:{tk:token,'Content-Type':'application/json'}});
     const result=await response.json().catch(()=>null);
     self.postMessage({id,status:response.status,result});
   }catch{
     if(!controller.signal.aborted)self.postMessage({id,status:0,result:null});
   }finally{pending.delete(id)}
 };
}

// Only these synchronized reads are sent to the worker. It holds no session state.
const accessPath=/^\/api\/(?:data-query\/user\/getCur|product-projections\/chora-(?:map-[a-f0-9]{32}-live|analysis-[a-f0-9]{32}))$/;
function accessRequest(path,options){
 const method=options?.method??'GET';
 if(method==='POST'&&path==='/api/data-query/ontology/query/schema'&&
   Array.isArray(options?.body?.classNames)&&options.body.classNames.every(name=>typeof name==='string'))
   return {method,body:JSON.stringify({classNames:options.body.classNames})};
 if(method!=='GET'||options?.body!==undefined)return null;
 if(accessPath.test(path))return {method};
 const [pathname,search]=path.split('?');
 if(pathname!=='/api/product-projections'||!search)return null;
 const query=new URLSearchParams(search);
 if(query.get('componentId')!=='domain-package:chora-workspace:ChoraMapEditor'||
   query.get('scope')!=='all'||query.get('limit')!=='50'||
   [...query.keys()].some(key=>!['componentId','scope','limit','cursor'].includes(key)))return null;
 return {method};
}
export function createAccessTransport(lifecycle){
 let worker,unavailable=false,sequence=0;
 const pending=new Map();
 function stop(){
   unavailable=true;
   worker?.terminate();worker=undefined;
   for(const reply of pending.values())reply(null);
 }
 lifecycle.addEventListener('abort',stop,{once:true});
 function getWorker(){
   if(worker||unavailable)return worker;
   const url=URL.createObjectURL(new Blob(['('+runAccessWorker.toString()+')()'],{type:'text/javascript'}));
   try{
     worker=new Worker(url,{name:'chora-access'});
     worker.onmessage=({data})=>pending.get(data.id)?.(data);
     worker.onerror=stop;
   }catch{stop()}
   finally{URL.revokeObjectURL(url)}
   return worker;
 }
 return async(path,options,signal,fallback)=>{
   signal.throwIfAborted();
   const request=accessRequest(path,options);
   if(!request||!getWorker())return fallback(path,options);
   const reply=await new Promise((resolve,reject)=>{
     const id=++sequence;
     const cleanup=()=>{pending.delete(id);signal.removeEventListener('abort',abort)};
     const abort=()=>{cleanup();worker?.postMessage({id});reject(signal.reason)};
     pending.set(id,result=>{cleanup();resolve(result)});
     signal.addEventListener('abort',abort,{once:true});
     try{worker.postMessage({id,path:new URL(path,location.origin).href,token:localStorage.getItem('data_agent_token')||'',...request})}
     catch{stop()}
   });
   signal.throwIfAborted();
   if(!reply)return fallback(path,options);
   if(reply.status<200||reply.status>=300||!reply.result||reply.result.success===false)
     throw Object.assign(Error('共享权限读取失败'),{status:reply.status});
   return reply.result;
 };
}
