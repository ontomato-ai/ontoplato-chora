import {readFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
import {model,position,track,vessel,deployment} from './model.mjs';
import {assertRows} from './rows.mjs';

export const classes={vessels:vessel,positions:position,history:track};
const fields=Object.fromEntries(Object.entries(classes).map(([k,v])=>[k,
  model.classDefs.find(c=>c.name===v).attrs.map(a=>a.name)]));
export function definition(){
  const name='ais_sync_'+deployment, description='Fintraffic AIS 分钟同步。仅限船舶档案、当前船位整批替换和历史位置追加。';
  const content=readFileSync(new URL('ingest.py.in',import.meta.url),'utf8')
    .replace('__FIELDS__',JSON.stringify(fields)).replaceAll('__VESSEL__',vessel)
    .replaceAll('__POSITION__',position).replaceAll('__TRACK__',track);
  return {name,description,function:{name:name+'_fn',description,operation:'OPERATION_WRITE',
    parameters:[{name:'batch',type:'TYPE_STRING',description:'zlib + Base64 编码的 AIS 数据批次'}],
    files:[{path:'main.py',content}]}};
}
export function parameters(type,rows){
  const body=JSON.stringify({type,rows:assertRows(classes[type],rows)});
  if(!rows.length||rows.length>4000||Buffer.byteLength(body)>=8*1024*1024)throw Error('batch-size');
  return {batch:deflateSync(body).toString('base64')};
}
export async function execute(get,id,type,rows){
  const body=new FormData();
  body.set('id',id);
  body.set('param',JSON.stringify(parameters(type,rows)));
  const result=await get('action/execute',body);
  if(result.error)throw Error('action-rejected');
  const {answer}=JSON.parse(result.result);
  if(answer?.kind!==type||answer?.count!==rows.length)throw Error('unconfirmed-action');
}
