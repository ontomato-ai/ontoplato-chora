import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {baseStyle} from './src/base.mjs';
import {samplePoints,spatialIndex,tileRequest,openIndex} from './tile-service.mjs';
import {fileSource} from './analysis-source.mjs';
import {spatialService} from './analysis-service.mjs';
const port=Number(process.env.CHORA_PORT??process.env.CARTO_PORT??4876);
const tileIndex=process.env.CHORA_TILE_INDEX??process.env.CARTO_TILE_INDEX;
const allowPublic=(process.env.CHORA_PUBLIC_TILES??process.env.CARTO_PUBLIC_TILES)==='true';
let index;
let analysis;
const bound=process.env.CHORA_ANALYSIS_FILE!==undefined?fileSource(process.env.CHORA_ANALYSIS_FILE):null;
const service=process.env.CHORA_TILE_ID??process.env.CARTO_TILE_ID;
if(tileIndex&&(!service||service==='sample'||!/^[a-z][a-z0-9-]{0,63}$/.test(service)))
  throw Error('请配置已授权瓦片源 CHORA_TILE_ID');
const custom=tileIndex?openIndex(tileIndex):null;
globalThis.location={href:'http://127.0.0.1:'+port+'/',origin:'http://127.0.0.1:'+port};
const mime={'.svg':'image/svg+xml','.js':'text/javascript','.css':'text/css','.html':'text/html','.pbf':'application/vnd.mapbox-vector-tile','.txt':'text/plain','.png':'image/png','.wasm':'application/wasm','.json':'application/json'};
const server=http.createServer(async(req,res)=>{
  const requestUrl=new URL(req.url,location.origin);
  requestUrl.pathname=requestUrl.pathname.replace(/^\/carto-tiles\//,'/chora-tiles/');
  const path=requestUrl.pathname;
  if(path.startsWith('/chora-analysis/')){
    const end=status=>{res.writeHead(status);res.end()};
    res.setHeader('Cache-Control','private, no-store');res.setHeader('Content-Type','application/json');
    if(req.method!=='GET')return end(405);
    if(req.headers.host!==new URL(location.origin).host||requestUrl.origin!==location.origin||
      req.headers.origin&&req.headers.origin!==location.origin||
      req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))return end(403);
    try{
      if(bound){
        const source=bound();
        if(!source)return end(403);
        if(path==='/chora-analysis/source')return res.end(JSON.stringify(source.info));
        if(!path.startsWith('/chora-analysis/'+source.info.id+'/'))return end(403);
        res.setHeader('X-Chora-Revision',source.revision);
        return res.end(JSON.stringify(source.query(requestUrl)));
      }
      if(path==='/chora-analysis/source')return res.end(JSON.stringify({id:'sample',groups:['甲','乙'],bounds:[[116.28,39.95],[116.36,40.01]]}));
      if(!path.startsWith('/chora-analysis/sample/'))return end(403);
      analysis??=spatialService(Array.from(samplePoints(),(p,i)=>({...p,id:i,objectId:i,group:i%2?'乙':'甲'})));
      res.end(JSON.stringify(analysis(requestUrl)));
    }catch(e){
      if(e instanceof RangeError)return end(400);
      console.error('本机空间查询服务异常',e.name);return end(500);
    }
    return;
  }
  if(custom&&path.startsWith('/chora-tiles/'+service+'/')){
    if(req.method!=='GET'){res.writeHead(405);res.end();return}
    const publicPreview=allowPublic&&req.headers.origin==='null';
    if(req.headers.host!==new URL(location.origin).host||
      (!publicPreview&&(req.headers.origin&&req.headers.origin!==location.origin||req.headers['sec-fetch-site']==='cross-site'))){
      res.writeHead(403);res.end();return;
    }
    if(publicPreview)res.setHeader('Access-Control-Allow-Origin','null');
    return tileRequest(requestUrl,res,custom,service);
  }
  if(path.startsWith('/chora-tiles/sample/')){
    if(req.method!=='GET'){res.writeHead(405);res.end();return}
    // Only this public synthetic sample can be read anonymously from the preview sandbox.
    if(['http://127.0.0.1:3000','null'].includes(req.headers.origin))res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
    return tileRequest(requestUrl,res,index??=spatialIndex(samplePoints()));
  }
  if(path==='/style.json'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify(baseStyle()));return}
  const file=['/analysis.html','/analysis.js','/analysis.css'].includes(path)?'../artifacts/chora-demo'+path:path==='/'?'public/index.html':/^\/(?:[\w-]+\/)*[\w-]+\.[\w.-]+$/.test(path)?'public'+path:null;
  try{if(!file)throw Error();const data=await readFile(new URL(file,import.meta.url));res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');res.end(data)}catch{res.writeHead(404);res.end()}
}).listen(port,'127.0.0.1',()=>{
  location.origin='http://127.0.0.1:'+server.address().port;
  location.href=location.origin+'/';console.log(location.origin);
});
server.once('close',()=>{index?.close();custom?.close()});
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>server.close());
