// Share only concurrent GETs within this mounted user context. No message cache.
export function historyRequests(read,life){
 const pending=new Map();
 return signal=>async path=>{
   signal.throwIfAborted();
   const shared=path.startsWith('/api/assistant/sessions/')||path==='/api/data-query/user/getCur';
   if(!shared)return read(path,'GET',undefined,{signal});
   if(!pending.has(path)){
     const stop=AbortSignal.any([life,AbortSignal.timeout(12000)]);
     pending.set(path,read(path,'GET',undefined,{signal:stop}).finally(()=>pending.delete(path)));
   }
   const value=await pending.get(path);
   signal.throwIfAborted();
   return value;
 };
}
