import {randomUUID,createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {regionKeys,byteLimit} from '../src/detail-region.mjs';
const [box,low,high,out]=process.argv.slice(2);
if(!out||!box||box.split(',').some(v=>!v.trim())||!low||!high)throw Error('node tools/prepare-region.mjs 西,南,东,北 最低级 最高级 输出文件');
const bounds=box.split(',').map(Number),min=Number(low),max=Number(high);
const keys=regionKeys(bounds,min,max),tiles={};
const headers={'User-Agent':'Chora-RegionPrep/1.0 (chora; '+randomUUID()+')'};
const stop=new AbortController();
let total=0,cursor=0;
async function download(url){
 for(let attempt=0;;attempt++){
   const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(18000)]);
   try{
     const response=await fetch(url,{headers,signal,redirect:'error'});
     if(!response.ok){
       await response.body?.cancel();
       if(attempt<2&&(response.status===429||response.status>=500)){
         await wait(Math.max(1000*2**attempt,(Number(response.headers.get('retry-after'))||0)*1000),null,{signal:stop.signal});
         continue;
       }
       throw Error('底图服务 HTTP '+response.status);
     }
     const parts=[];
     for await(const piece of response.body){
       total+=piece.length;
       if(total>byteLimit)throw Error('超过 50 MB，请缩小区域');
       parts.push(piece);
     }
     return Buffer.concat(parts);
   }catch(error){
     if(stop.signal.aborted||attempt>=2||error.name!=='TimeoutError'&&!error.cause?.code?.startsWith('ECONN'))throw error;
     await wait(1000*2**attempt,null,{signal:stop.signal});
   }
 }
}
const [template]=JSON.parse(await download('https://tiles.openfreemap.org/planet')).tiles;
if(!/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(template))throw Error('上游地址格式变化，请复核');
async function worker(){
 while(cursor<keys.length){
   const key=keys[cursor++];
   const data=await download(template.replace('{z}/{x}/{y}',key));
   tiles[key]=data.toString('base64');
 }
}
try{await Promise.all(Array.from({length:3},worker))}finally{stop.abort()}
const attribution='OpenFreeMap © OpenMapTiles · Data from OpenStreetMap https://www.openstreetmap.org/copyright';
const body=JSON.stringify({format:'openfreemap-xyz-1',attribution,version:template.split('/')[4],bounds,min,max,tiles});
const hash=createHash('sha256').update(body).digest('hex');
await writeFile(out,hash+'\n'+body,{flag:'wx',mode:0o600});
console.log({tiles:keys.length,total,hash});
