// Only join an in-flight permission check. Never hold an offscreen result,
// or allow an adjacent card to fall through to a business-data read.
export function nearbyPreview(read){
 let current;
 function cancel(){
   current?.controller.abort();
   current=undefined;
 }
 function approach(){
   if(current)return;
   const controller=new AbortController();
   const entry={controller};
   current=entry;
   entry.task=read(controller.signal)
     .then(value=>({value}),error=>({error}))
     .finally(()=>{if(current===entry)current=undefined});
 }
 async function consume(signal){
   const entry=current;
   if(!entry)return read(signal);
   current=undefined;
   const stop=()=>entry.controller.abort();
   signal.addEventListener('abort',stop,{once:true});
   try{
     const result=await entry.task;
     signal.throwIfAborted();
     if(result.error)throw result.error;
     return result.value;
   }finally{signal.removeEventListener('abort',stop)}
 }
 return {approach,consume,cancel};
}
