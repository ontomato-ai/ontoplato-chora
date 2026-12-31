// Transfer a page once from parent verification to the child in this receipt only.
export function receiptPages(api,signal){
 const pages=new Map();
 let actor,readingParent=true;
 async function request(path,options){
   signal.throwIfAborted();
   if(path==='/api/data-query/user/getCur'){
     const result=await api(path,options);
     const {id,domainId}=result.data??{};
     const current=JSON.stringify([domainId,id]);
     if(!id||!domainId||actor&&actor!==current)throw Error('当前账号或业务域已变化');
     actor=current;
     return result;
   }
   if(path!=='/api/data-query/data/getWholeClassDataByPage'||options?.method!=='POST'||
      !options.body||Object.keys(options).some(k=>k!=='method'&&k!=='body'))return api(path,options);
   const key=JSON.stringify(options.body);
   if(!readingParent&&actor&&pages.has(key)){
     const page=pages.get(key);
     pages.delete(key);
     return page;
   }
   const result=await api(path,options);
   signal.throwIfAborted();
   if(readingParent)pages.set(key,structuredClone(result));
   return result;
 }
 return {request,next(){readingParent=false},clear(){pages.clear()}};
}
