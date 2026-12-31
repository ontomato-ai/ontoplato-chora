import {readFileSync,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {spatialService} from './analysis-service.mjs';
import {sourceId} from './src/analysis/tiles.mjs';

const text=z.string().min(1).max(160).refine(v=>v.trim()===v&&!/[<>\x00-\x1f]/.test(v));
const key=z.union([z.int(),text]);
const row=z.strictObject({id:key,objectId:key,group:text,lon:z.number().min(-180).lt(180),lat:z.number().min(-85.05112878).max(85.05112878),value:z.number().nullable()});
const file=z.strictObject({version:z.literal('chora-points-v1'),id:sourceId,rows:z.array(row).max(100000)});

function index(bytes){
  let data;
  try{data=JSON.parse(bytes.toString('utf8'))}catch(e){if(e instanceof SyntaxError)return null;throw e}
  const parsed=file.safeParse(data);
  if(!parsed.success)return null;
  const {id,rows}=parsed.data;
  const ids=new Set(),groups=new Set();
  let w=180,s=90,e=-180,n=-90;
  for(const point of rows){
    const {lon,lat,group}=point;
    if(ids.has(String(point.id)))return null;
    ids.add(String(point.id));groups.add(group);
    w=Math.min(w,lon);e=Math.max(e,lon);s=Math.min(s,lat);n=Math.max(n,lat);
  }
  const bounds=rows.length?[[w,s],[e,n]]:null;
  return {info:{id,groups:[...groups],bounds},revision:createHash('sha256').update(bytes).digest('hex'),query:spatialService(rows)};
}
function stamp(path){
  const f=statSync(path,{bigint:true});
  if(!f.isFile()||f.size>32000000n)return null;
  return [f.dev,f.ino,f.size,f.mtimeNs,f.ctimeNs].join('/');
}
// 每个请求先检查文件。先丢弃旧索引，再读新文件，避免撤回时复用历史可见行。
export function fileSource(path){
  let previous,current;
  return ()=>{
    try{
      const version=stamp(path);
      if(version&&version===previous)return current;
      previous=current=undefined;
      if(!version)return null;
      const bytes=readFileSync(path);
      if(version!==stamp(path))return null;
      current=index(bytes);previous=version;
      return current;
    }catch(e){
      previous=current=undefined;
      if(['ENOENT','ENOTDIR','EPERM','EACCES','EISDIR'].includes(e.code))return null;
      throw e;
    }
  };
}
