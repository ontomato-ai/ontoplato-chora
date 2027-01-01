// No payloads, identifiers, URLs, exception text or browser storage.
const recent=[];
const limit=20;
const labels={history:'会话顺序',entry:'工作区入口',identity:'身份',directory:'目录',schema:'字段',source:'来源',rows:'数据',rights:'权限',run:'对话',asset:'附件',draft:'草稿',other:'其他'};
export const latestOpenings=()=>recent.slice(-5).reverse();
function stage(path){
 if(path.includes('/catalogue/'))return 'entry';
 if(/^\/api\/assistant\/sessions\/[\w-]+$/.test(path))return 'history';
 if(path.endsWith('/getCur'))return 'identity';
 if(path.includes('/product-projections?'))return 'directory';
 if(path.endsWith('/schema'))return 'schema';
 if(path.endsWith('/overview'))return 'source';
 if(path.endsWith('/getWholeClassDataByPage'))return 'rows';
 if(path.endsWith('/getEffectivePermissions')||path.includes('/applications?'))return 'rights';
 if(path.includes('/runs/'))return 'run';
 if(path.includes('/artifacts/'))return 'asset';
 if(path.includes('/product-projections/'))return 'draft';
 return 'other';
}
function reason(error){
 const code=error?.status??error?.http;
 if(Number.isInteger(code)&&code>=400&&code<600)return 'HTTP '+code;
 if(error?.name==='TimeoutError')return '请求超时';
 if(error?.name==='AbortError')return '已中止';
 if(/缺少完整空间数据|当前筛选无可用数据/.test(error?.message))return '空间数据为空或不完整';
 if(/权限|账号|归属/.test(error?.message))return '授权核验失败';
 if(/版本|变化|不一致|倒退/.test(error?.message))return '版本或来源不一致';
 if(/fetch|network/i.test(error?.message))return '网络异常';
 return '读取或校验失败';
}
// Look up only a completed, unambiguous same-request timing. No URL is retained.
function requestTiming(clock,path,from,to){
 if(typeof location==='undefined'||!path.startsWith('/api/'))return;
 const rows=clock.getEntriesByName(new URL(path,location.origin).href,'resource')
   .filter(e=>e.startTime>=from&&e.responseEnd<=to&&e.requestStart>0&&e.responseStart>=e.requestStart);
 if(rows.length!==1)return;
 const r=rows[0];
 return {queue:Math.round(r.requestStart-r.startTime),ttfb:Math.round(r.responseStart-r.requestStart),
   receive:Math.round(r.responseEnd-r.responseStart),resume:Math.round(to-r.responseEnd)};
}

export function reviewWindow(clock,origin,Observer=globalThis.PerformanceObserver){
 const from=clock.now(),tasks=[];
 const record=entries=>{
   for(const e of entries){
     if(tasks.length>=64)break;
     if(e.startTime+e.duration>from)tasks.push({at:e.startTime,ms:e.duration});
   }
 };
 let observer;
 if(Observer?.supportedEntryTypes?.includes('longtask')){
   try{
     observer=new Observer(list=>record(list.getEntries()));
     observer.observe({type:'longtask'});
   }catch{observer?.disconnect();observer=undefined}
 }
 return ()=>{
   const until=clock.now();
   if(observer){
     try{record(observer.takeRecords())}finally{observer.disconnect()}
   }
   const clipped=tasks.map(t=>{
     const start=Math.max(from,t.at),end=Math.min(until,t.at+t.ms);
     return {at:Math.round(start-origin),ms:Math.round(end-start)};
   }).filter(t=>t.ms>0);
   return {at:Math.round(from-origin),ms:Math.round(until-from),tasks:observer?clipped:null};
 };
}
export function openingTrace(clock=performance){
 const start=clock.now(),pending=new Map(),steps=[];
 let stopReview,review;
 let phase='启动',closed=false,serial=0;
 const elapsed=()=>Math.round(clock.now()-start);
 function wrap(api){
   return async(path,options)=>{
     if(closed)return api(path,options);
     const key=++serial,name=labels[stage(path)],at=elapsed(),from=clock.now(),checking=!!stopReview;
     pending.set(key,name);
     let cause;
     try{
       const value=await api(path,options);
       if(path.endsWith('/getWholeClassDataByPage')){
         const page=Array.isArray(value?.data)?value:value?.data;
         if(page?.total_count===0&&Array.isArray(page.data)&&!page.data.length)cause='空页';
       }
       return value;
     }
     catch(error){cause=reason(error);throw error}
     finally{
       pending.delete(key);
       if(!closed&&steps.length<64){
         const step={name,at,ms:elapsed()-at,cause};
         if(checking){
           step.review=true;
           try{step.resource=requestTiming(clock,path,from,clock.now())}catch{step.resource=null}
         }
         steps.push(step);
       }
     }
   };
 }
 function mark(name){
   if(!closed&&steps.length<64){phase=name;steps.push({name,at:elapsed()})}
 }
 function beginReview(){
   if(!closed&&!stopReview)stopReview=reviewWindow(clock,start);
 }
 function endReview(){
   if(stopReview){review=stopReview();stopReview=undefined}
 }
 function finish(result,error){
   if(closed)return;
   closed=true;endReview();
   const waiting=[...new Set(pending.values())];
   const entry={id:crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,'0'),result,phase,ms:elapsed(),waiting,steps,
     ...review&&{review},cause:error?reason(error):undefined};
   recent.push(entry);
   if(recent.length>limit)recent.shift();
   try{
     if(clock.getEntriesByName('chora:opening','measure').length>=limit)clock.clearMeasures('chora:opening');
     clock.measure('chora:opening',{start,detail:entry});
   }catch{ /* Browsers without User Timing Level 3 still have the bounded in-memory report. */ }
 }
 return {wrap,mark,beginReview,endReview,finish,closed:()=>closed};
}
