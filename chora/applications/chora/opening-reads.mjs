import {libraryRows} from '../../portable/library.mjs';
import {identity,editorLocation,entryRoot,viewerId,resources} from '../../portable/protocol.mjs';
import {sameConfig} from '../../src/spatial-assets.mjs';

const current='/api/data-query/user/getCur';
const navigation='/api/data-query/platform/applications?purpose=navigation';
const schema='/api/data-query/ontology/query/schema';
const overview='/api/data-query/ontology/query/overview';
const page='/api/data-query/data/getWholeClassDataByPage';

const directory='/api/product-projections?componentId='+encodeURIComponent(viewerId)+'&scope=all&limit=50';
const wide=directory.replace('limit=50','limit=100');

// A saved layout supplies scheduling hints only. Every response comes from this
// click. The editor retains the transport after close(), never the snapshot.
export function openingReads(api,cover,signal,appId){
 let active=true,actor,readPage=false,emptyRetried=false;
 const pending=new Map();
 const catalogue=entryRoot+'catalogue/'+appId;
 const {owner,types,draftKey}=cover;
 if(!/^[0-9a-f]{32}$/.test(draftKey)||!Array.isArray(types)||!types.length)throw Error('草稿来源无效');
 const home='/applications/'+appId+'/workbench';
 const ids=resources(draftKey,home);
 const draft='/api/product-projections/'+ids.draft;
 const published='/api/product-projections/'+ids.live;
 function once(key,load){
   if(!pending.has(key))pending.set(key,load());
   return pending.get(key);
 }
 async function check(){
   const reply=await api(current);
   const {id,domainId}=reply.data??{};
   if(!id||!domainId||!sameConfig({id:String(id),domainId:String(domainId)},owner))
     throw Error('当前账号或业务域已变化');
   return reply;
 }
 function metadata(){
   return once(schema,async()=>{
     const result=await api(schema,{method:'POST',body:{classNames:types}});
     const classes=(result.data??result).classes;
     if(!types.every(t=>classes?.filter(c=>c.className===t&&c.attrs?.length).length===1))
       throw Error('无法核实来源结构');
     return result;
   });
 }
 async function request(path,options){
   if(!active)return api(path,options);
   signal.throwIfAborted();
   if(!options&&path===current){
     if(!actor&&readPage&&appId){
       // Recheck navigation and identity together after rows, never reuse the pre-row grant.
       return actor=Promise.all([check(),request(navigation)]).then(([user])=>user);
     }
     return actor??=check();
   }
   if(!options&&[directory,wide].some(base=>path===base||path.startsWith(base+'&cursor='))){
     const key=path.replace(directory,wide);
     return once(key,()=>api(key));
   }
   if(!options&&[navigation,overview,draft,published,catalogue].includes(path))return once(path,()=>api(path));
   if(path===schema&&options?.method==='POST'&&Object.keys(options).length===2&&
      options.body&&Object.keys(options.body).length===1){
     const names=options.body.classNames;
     if(sameConfig(names,types))return metadata();
     if(Array.isArray(names)&&names.length===1&&types.includes(names[0])){
       const result=await metadata();
       const classes=(result.data??result).classes.filter(c=>c.className===names[0]);
       return {data:{classes}};
     }
   }
   if(path===page){
     await request(current);
     let result=await api(path,options);
     const first=Array.isArray(result?.data)?result:result?.data;
     const input=options?.body;
     // A snapshot replacement can briefly expose a valid but empty first
     // page. Never substitute cached rows or repeat a denied/filtered request.
     if(!emptyRetried&&cover.image&&!cover.deferred&&options?.method==='POST'&&
        input?.pagenum===1&&types.includes(input.classname)&&
        Object.keys(input).every(k=>['classname','pagenum','pagecount'].includes(k))&&
        first?.cur_page===1&&first.total_count===0&&[0,1].includes(first.total_page)&&
        Array.isArray(first.data)&&!first.data.length&&Array.isArray(first.readable_fields)&&first.readable_fields.length&&
        result.success!==false&&!result.error&&!first.error){
       emptyRetried=true;
       signal.throwIfAborted();
       await check();
       signal.throwIfAborted();
       result=await api(path,options);
     }
     // The first post-row identity check must be fresh, including after paging.
     actor=undefined;readPage=true;
     pending.delete(navigation);
     // Start the post-row checks while the last page is being decoded and
     // validated. Consumers still await this same promise including failures.
     const data=Array.isArray(result?.data)?result:result?.data;
     if(appId&&data?.cur_page===data?.total_page&&Number.isInteger(data?.cur_page)){
       const grant=request(current);
       // Hand the rejection to the next identity reader even if validation exits early.
       grant.catch(()=>undefined);
     }
     return result;
   }
   return api(path,options);
 }
 async function start(){
   const user=await identity(request);
   signal.throwIfAborted();
   return user;
 }
 async function readDirectory(){
   const rows=await libraryRows(request,owner,{path:home});
   if(rows.some(r=>r.mine&&r.ref==='live-'+draftKey))await request(published);
 }
 async function prime(saved=true){
   // Overview has no cover-specific identifiers. Source and draft lookups
   // still wait for the current actor to match the cover.
   await Promise.all([request(overview),start().then(()=>Promise.all([metadata(),saved&&request(draft),
     appId&&readDirectory(),
     appId&&editorLocation(request,false,appId)]))]);
 }
 function close(){active=false;actor=undefined;pending.clear()}
 return {request,start,prime,close};
}

// Only for one foreground opening. Cancel a stalled read before issuing a
// replacement. No response (including a denial) is ever raced against success.
export function openingTransport(transport,signal,trace,timeout=AbortSignal.timeout.bind(AbortSignal)){
 // Slow history files must not exhaust the identity retry.
 const remaining={metadata:2,identity:1,fields:1,rights:1,directory:1,overview:1,order:1};
 const request=(path,options,stop)=>transport(AbortSignal.any([signal,stop]))(path,options);
 const traced=trace.wrap((path,options)=>request(path,options,timeout(30000)));
 return async(path,options)=>{
   const history=/^\/api\/assistant\/sessions\/[\w-]+(?:\/runs\/[\w-]+)?$/.test(path);
   const attachment=/^\/api\/assistant\/sessions\/[\w-]+\/artifacts\/[\w-]+\/content$/.test(path)
     &&options?.text===true&&Object.keys(options).length===1;
   const cataloguePath=entryRoot+'catalogue/';
   const entry=path.startsWith(cataloguePath)&&/^[\w-]+$/.test(path.slice(cataloguePath.length));
   // Only the exact read-only schema envelope may repeat, never a generic POST.
   const names=options?.body?.classNames;
   const fields=path===schema&&options?.method==='POST'&&Object.keys(options).length===2&&
     Object.keys(options.body??{}).length===1&&Array.isArray(names)&&names.length>0&&
     names.every(name=>typeof name==='string'&&name.trim());
   const list=!options&&(path===wide||path.startsWith(wide+'&cursor=')&&
     /^[^&?#]+$/.test(path.slice(wide.length+8)));
   const eligible=list||fields||attachment||(!options&&(entry||history||[current,navigation,overview].includes(path)));
   const pool=list?'directory':path===overview?'overview':fields?'fields':path===current?'identity':path===navigation?'rights':'metadata';
   const order=history&&!path.includes('/runs/')&&!options;
   if(!eligible||trace.closed()||!(order?remaining.order:remaining[pool]))return traced(path,options);
   // History and navigation normally finish before overview. A stalled
   // history read should not also consume the post-row navigation recovery.
   const budget=timeout(path===overview?365:list||fields||entry?240:180);
   const stalled=new AbortController();
   const stop=stalled.signal;
   // Several GETs may hit their deadlines together. Only cancel a read if
   // its replacement has a slot. Others continue under the overall deadline.
   function expire(){
     if(signal.aborted||trace.closed())return;
     // One session-order recovery remains available if both history slots
     // were already spent on run/artifact reads. Never retry the order twice.
     if(order){
       if(!remaining.order)return;
       remaining.order--;
       if(remaining.metadata)remaining.metadata--;
     }else{
       if(!remaining[pool])return;
       remaining[pool]--;
     }
     stalled.abort(budget.reason);
   }
   if(budget.aborted)expire();
   else budget.addEventListener('abort',expire,{once:true});
   try{
     return await trace.wrap(p=>request(p,options,stop))(path);
   }catch(error){
     if(!stop.aborted||signal.aborted||trace.closed()||error?.status||error?.http||
        !['TimeoutError','AbortError'].includes(error?.name))throw error;
     trace.mark('单项复核');
     return traced(path,options);
   }finally{budget.removeEventListener('abort',expire)}
 };
}
