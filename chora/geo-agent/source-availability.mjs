import {hasRetiredName,isRetiredSource} from '../src/retired-sources.mjs';

export async function retiredTypes(api,types){
 const candidates=types.filter(hasRetiredName);
 if(!candidates.length)return [];
 const {data}=await api('/api/data-query/user/getCur');
 if(data?.domainId==null||!String(data.domainId).trim())throw Error('无法核实来源所属业务域，请重新登录后重试');
 return candidates.filter(t=>isRetiredSource(String(data.domainId),t));
}

export function guardQueries(api){
 return async(path,options)=>{
   const body=options?.body;
   const types=path==='/api/data-query/data/getWholeClassDataByPage'?[body?.classname]:
     path==='/api/data-query/ontology/query/schema'?body?.classNames:[];
   if(Array.isArray(types)&&(await retiredTypes(api,types)).length)
     throw Error('请求的旧模拟来源已归档，请提供当前可用的数据源');
   return api(path,options);
 };
}
