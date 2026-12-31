import {sameConfig} from '../src/spatial-assets.mjs';
import {post,verifyCard} from './native-dashboard.mjs';

const ordered=files=>files.slice().sort((a,b)=>a.path.localeCompare(b.path));
export function compatible(source,recipe){
 const initial=source.recipe;
 return source.charts.every(c=>c.metric)&&initial?.kind==='files'&&
   typeof initial.parameters?.choraLeft==='string'&&typeof initial.parameters.choraRight==='string'&&
   sameConfig(initial.columnLabels,recipe.columnLabels)&&sameConfig(ordered(initial.files),ordered(recipe.files));
}
const cards=b=>[...b.groups[0].tables,...b.groups[0].charts];
function ensure(ok){if(!ok)throw Error('仪表盘参数或来源有变化，已停止联动，请重新核对。')}
async function save(api,dashboardId,card,revision,values){
 const result=await post(api,'/save-card-parameters',{dashboardId,cardId:card.id,revision,values});
 ensure(result.cardId===card.id&&sameConfig(result.query,{...card.query,parameters:values}));
}
async function saveAll(api,board,list,revision,values){
 const result=await post(api,'/save-card-parameters-batch',{dashboardId:board.id,updatedAt:board.updatedAt,
   cardIds:list.map(c=>c.id),metricId:list[0].query.metricId,revision,values});
 ensure(result.revision===revision&&sameConfig(result.cardIds,list.map(c=>c.id))&&
   sameConfig(result.query,{...list[0].query,parameters:values}));
}
export async function changeSelection(api,board,values,stats,guard){
 const {id}=board,list=cards(board);
 const read=async()=>(await api('/api/dashboards/'+id)).data;
 const prior=list[0].query.parameters;
 ensure(list.every(c=>sameConfig(c.query,list[0].query)));
 const reused=sameConfig(prior,values);
 const next=JSON.parse(JSON.stringify(board));
 const target=cards(next);
 const [reply,,snapshot]=await Promise.all([reused?null:api('/api/dashboards/card-parameter-form',
   {method:'POST',body:{dashboardId:id,cardId:list[0].id}}),guard(),read()]);
 const form=reply?.data,batch=reply?.batchParameters===1&&list.length<=64;
 ensure(reused||reply?.success===true&&form);
 if(form)ensure(Array.isArray(form.readOnly)&&form.readOnly.length===0&&form.revision&&
   sameConfig(form.fields.map(f=>f.key).sort(),Object.keys(values).sort())&&sameConfig(form.values,prior));
 ensure(sameConfig(board,snapshot));
 let saved=0;
 try{
   // Each write persists the whole layout. Serialize writes even for the same metric.
   if(batch){
     await saveAll(api,board,list,form.revision,values);
     saved=list.length;
     for(const card of target)card.query.parameters=values;
   }else if(!reused)for(const card of list){
     await save(api,id,card,form.revision,values);
     target[saved++].query.parameters=values;
   }
   const [final]=await Promise.all([read(),...target.map(c=>verifyCard(api,id,c,stats))]);
   ensure(sameConfig(next.groups,final.groups));
 }catch(error){
   if(!saved)throw error;
   try{
     await guard();
     const current=await read();
     ensure(sameConfig(next.groups,current.groups));
     if(batch)await saveAll(api,current,target,form.revision,prior);
     else for(const card of list.slice(0,saved))await save(api,id,card,form.revision,prior);
     ensure(sameConfig(board.groups,(await read()).groups));
   }catch(cause){throw Error('部分卡片状态未确认，请核对原仪表盘。',{cause})}
   throw Error('未能核对全部卡片，已恢复上次选择。',{cause:error});
 }
 return {path:'/dashboards?dashboardId='+id,cards:list.length,accessible:true,reused,batch,ids:list.map(c=>c.id)};
}
