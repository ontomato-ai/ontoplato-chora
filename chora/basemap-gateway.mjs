// The deployment gateway authenticates the browser and injects an internal
// secret. Only a single configured XYZ service can receive the upstream token.
import {createServer} from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const maxBytes=8*1024*1024;
const timeoutMs=10000;
const formats={png:['image/png'],jpg:['image/jpeg'],webp:['image/webp'],
 pbf:['application/x-protobuf','application/vnd.mapbox-vector-tile','application/octet-stream']};
export function xyzConfig(env){
 const template=env.CHORA_XYZ_TEMPLATE;
 const valid=typeof template==='string'&&/^https:\/\/[^/?#@{}]+\/[\w.\-/{}/]+$/.test(template)
   &&['{z}','{x}','{y}'].every(t=>template.includes(t));
 if(!valid)throw Error('需要固定的 HTTPS XYZ 地址模板。');
 const url=new URL(template);
 const suffix=url.pathname.split('.').at(-1);
 if(!Object.hasOwn(formats,suffix))throw Error('不支持的 XYZ 文件类型。');
 const upstream=env.CHORA_XYZ_BEARER;
 const gateway=env.CHORA_GATEWAY_SECRET;
 if(![upstream,gateway].every(v=>typeof v==='string'&&/^[!-~]+$/.test(v))||gateway===upstream)
   throw Error('需要不同的网关凭据和上游凭据。');
 return {template,suffix,upstream,gateway:Buffer.from(gateway)};
}
async function limited(body){
 if(!body)throw Error('空瓦片');
 const parts=[];
 let size=0;
 for await(const part of body){
   size+=part.byteLength;
   if(size>maxBytes)throw Error('瓦片超过限制');
   parts.push(part);
 }
 if(!size)throw Error('空瓦片');
 return Buffer.concat(parts);
}
export function gatewayHandler(config,send=fetch){
 return async(req,res)=>{
   const end=status=>{res.writeHead(status);res.end()};
   const proof=Buffer.from(req.headers['x-chora-gateway']??'');
   res.setHeader('Cache-Control','private, no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   if(proof.length!==config.gateway.length||!timingSafeEqual(proof,config.gateway))return end(403);
   if(req.method!=='GET')return end(405);
   const match=/^\/tiles\/(\d{1,2})\/(\d{1,8})\/(\d{1,8})\.(png|jpg|webp|pbf)$/.exec(req.url);
   if(!match||match[4]!==config.suffix)return end(404);
   const [z,x,y]=match.slice(1,4).map(Number);
   if(z>24||x>=2**z||y>=2**z)return end(400);
   const link=config.template.replace(/\{([xyz])\}/g,(_,axis)=>String(({z,x,y})[axis]));
   const stop=new AbortController();
   const abort=()=>stop.abort();
   res.once('close',abort);
   const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(timeoutMs)]);
   try{
     const tile=await send(link,{redirect:'error',signal,headers:{authorization:'Bearer '+config.upstream}});
     const type=tile.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
     if(tile.status!==200||!formats[config.suffix].includes(type)){
       await tile.body?.cancel();
       return end(tile.status===404?404:502);
     }
     const bytes=await limited(tile.body);
     res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length});
     res.end(bytes);
   }catch{
     if(!res.destroyed)end(signal.aborted?504:502);
   }finally{res.off('close',abort)}
 };
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const port=Number(process.env.CHORA_GATEWAY_PORT);
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('请设置 CHORA_GATEWAY_PORT。');
 const server=createServer(gatewayHandler(xyzConfig(process.env)));
 server.listen(port,'127.0.0.1');
 const close=()=>server.close();
 process.once('SIGINT',close);process.once('SIGTERM',close);
}
