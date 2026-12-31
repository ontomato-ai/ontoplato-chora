import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {addStream} from './stream/merge.mjs';
import {fetchFrame,refreshMs} from './refresh.mjs';
import {append,openArchive,status} from './archive.mjs';

process.umask(0o077);
const [folder,command='once',arg]=process.argv.slice(2);
const db=openArchive(resolve(folder,'ais.sqlite'));
const timeoutMs=15000;
async function collect(){
  const start=Date.now(),last=db.prepare('SELECT max(fetched) AS last FROM batches').get().last;
  if(last&&Date.parse(last)>start-refreshMs+1000)return {skipped:true};
  let rest,frame;
  try{rest=await fetchFrame(start,(url,options)=>fetch(url,{...options,redirect:'error',
    headers:{'Digitraffic-User':'Chora/AIS-map 1.0','Accept-Encoding':'gzip'}}),AbortSignal.timeout(timeoutMs))}
  catch(e){console.error(JSON.stringify({at:new Date().toISOString(),stage:'rest',error:e.name,reason:e.cause?.code??e.code}))}
  try{frame=addStream(folder,db,rest,Date.now())}
  catch(e){
    console.error(JSON.stringify({stage:'stream',error:e.name,code:e.code}));
    frame=rest;
  }
  if(!frame)throw Error('invalid-frame');
  const receipt=append(db,frame,Date.now());
  return {...receipt,rest:!!rest,pushed:frame.received??0,sourceStamp:rest?new Date(rest.time).toISOString():null};
}
try{
  if(command==='seed'){
    for(const frame of JSON.parse(readFileSync(arg,'utf8')).frames)append(db,frame,frame.time);
  }else if(command==='once')console.log(JSON.stringify(await collect()));
  else if(command!=='status')throw Error('unknown-command');
  console.log(JSON.stringify(status(db)));
}catch(e){
  console.error(JSON.stringify({stage:command,at:new Date().toISOString(),error:e.cause?.code??e.code??e.name,
    detail:/^(Digitraffic 返回 HTTP \d{3}|conflicting-position|conflicting-snapshot|invalid-report|invalid-frame)$/.test(e.message)?e.message:'采集未完成，上一批保持可读'}));
  process.exitCode=1;
}finally{db.close()}
