import {frameOf,origin} from './ais.mjs';
import {checkFrame} from './archive.mjs';
import {runFeed} from '../../tools/data-feed/run.mjs';
import {parseArgs} from 'node:util';
const {values:{path,cycles}}=parseArgs({options:{path:{type:'string'},cycles:{type:'string'}}});
const limit=cycles===undefined?Infinity:Number(cycles);
if(!path||cycles!==undefined&&(!Number.isSafeInteger(limit)||limit<1))throw Error('invalid-options');
const stop=new AbortController();
for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>stop.abort());
async function read(signal){
  const response=await fetch(origin+'locations?from='+(Date.now()-86400000),{
    signal,redirect:'error',headers:{'Digitraffic-User':'Chora/AIS-map 1.0'}});
  if(!response.ok){await response.body?.cancel();throw Error('upstream-unavailable')}
  const data=[];
  let bytes=0;
  for await(const chunk of response.body){
    bytes+=chunk.length;
    if(bytes>8*1024*1024)throw Error('oversized-response');
    data.push(chunk);
  }
  const frame=frameOf(JSON.parse(Buffer.concat(data).toString()),new Map());
  checkFrame(frame);
  return frame;
}
process.umask(0o077);
await runFeed({path,read,limit,signal:stop.signal,intervalMs:10000,historyMs:60000,
  log:result=>console.log(JSON.stringify({at:Date.now(),...result}))});
