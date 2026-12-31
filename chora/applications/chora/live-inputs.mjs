import {digest,identity} from '../../portable/protocol.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

const current='/api/data-query/user/getCur';
const page='/api/data-query/data/getWholeClassDataByPage';
const schema='/api/data-query/ontology/query/schema';
const overview='/api/data-query/ontology/query/overview';
const key=(path,options)=>JSON.stringify([path,options]);
const fingerprint=value=>digest(JSON.stringify(value));

// Only retain query shapes and digests for this mounted card. Session artifacts
// and the parent link are validated by the caller before every comparison.
function eligible(path,options){
 if(path===overview)return !options;
 const body=options?.body;
 if(options?.method!=='POST'||!body||Object.keys(options).length!==2)return false;
 if(path===schema)return Object.keys(body).length===1&&Array.isArray(body.classNames);
 return path===page&&body.pagenum===1&&Object.keys(body).length===3&&
   typeof body.classname==='string'&&Number.isSafeInteger(body.pagecount);
}
function complete(reply){
 const r=Array.isArray(reply?.data)?reply:reply?.data;
 return r?.cur_page===1&&r.total_page===1&&r.data?.length>0&&r.total_count===r.data.length&&
   Array.isArray(r.readable_fields)&&r.readable_fields.length>0;
}

export async function liveInputs(api,signal,state,receipt,build){
 const previous=state.verified;
 state.verified=null;
 const boundary=await fingerprint(receipt);
 const reads=new Map();
 let supported=true;
 async function check(){
   const actor=await identity(api);
   signal.throwIfAborted();
   if(!sameConfig(actor,state.owner))throw Error('实时读取账号或业务域变化');
 }
 async function request(path,options){
   signal.throwIfAborted();
   if(path===current){
     const result=await api(path,options);
     if(!sameConfig(await identity(async()=>result),state.owner))throw Error('实时读取账号或业务域变化');
     return result;
   }
   if(!eligible(path,options)){supported=false;return api(path,options)}
   const id=key(path,options);
   if(!reads.has(id))reads.set(id,{path,options,value:api(path,options)});
   return reads.get(id).value;
 }
 async function signature(entries){
   return fingerprint(await Promise.all(entries.map(async r=>[r.path,r.options,await r.value])));
 }
 if(previous?.boundary===boundary){
   await check();
   await Promise.all(previous.meta.map(q=>request(q.path,q.options)));
   const meta=await signature([...reads.values()]);
   if(meta===previous.metadata){
     const fresh=await request(page,previous.query);
     await check();
     if(complete(fresh)&&await fingerprint(fresh)===previous.rows){
       signal.throwIfAborted();
       state.verified=previous;
       return {unchanged:true};
     }
   }
 }
 const next=await build(request);
 signal.throwIfAborted();
 const entries=[...reads.values()],pages=entries.filter(q=>q.path===page);
 const meta=entries.filter(q=>q.path!==page);
 if(supported&&pages.length===1&&meta.length<=3&&meta.some(q=>q.path===overview)&&
    meta.some(q=>q.path===schema)&&complete(await pages[0].value)){
   state.verified={boundary,query:pages[0].options,meta:meta.map(({path,options})=>({path,options})),
     metadata:await signature(meta),rows:await fingerprint(await pages[0].value)};
 }
 return next;
}
