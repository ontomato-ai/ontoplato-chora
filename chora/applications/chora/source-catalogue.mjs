import {catalogue} from '../../portable/new-map.mjs';
import {identity} from '../../portable/protocol.mjs';
import {isRetiredSource} from './retired-sources.mjs';

export async function sourceChoices(api,actor){
 const {domainId}=actor??await identity(api);
 return (await catalogue(api)).filter(item=>!isRetiredSource(domainId,item.id));
}

export async function sourceSchema(api,actor){
 const list=await sourceChoices(api,actor);
 if(!list.length)return {classes:[],relationships:[]};
 const requested=new Set(list.map(item=>item.id));
 const result=await api('/api/data-query/ontology/query/schema',{method:'POST',body:{classNames:[...requested]}});
 const schema=result.data??result;
 return {...schema,classes:schema.classes.filter(c=>requested.has(c.className))};
}
