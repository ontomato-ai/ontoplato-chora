import {createServer} from 'node:http';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {displayMatcher} from './display-route.mjs';
import {ownerDigest} from './display-layout.mjs';
import {checkPlan} from '../src/multi/model.mjs';
import {renderLayout} from './display-render.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const reads=new Set(['user/getCur','ontology/query/overview','ontology/query/schema','data/getWholeClassDataByPage']
 .map(name=>'/api/data-query/'+name));

// The private socket belongs to one authenticated host. It only creates independent first turns.
export function displayService({domainId,agentId,root,api}){
 const manifest=JSON.parse(readFileSync(join(root,'display-layouts.json'),'utf8'));
 const match=displayMatcher({domainId,agentId,manifest});
 const plans=new Map(manifest.entries.map(e=>[e.digest,e.plan]));
 let busy=false;
 return createServer({requestTimeout:10000,headersTimeout:5000},async(req,res)=>{
   const reply=(code,value)=>res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
   if(req.method!=='POST'||req.url!=='/first-turn')return reply(404,{});
   if(busy)return reply(429,{error:'busy'});
   busy=true;
   const stop=new AbortController();
   res.once('close',()=>stop.abort());
   const signal=AbortSignal.any([stop.signal,AbortSignal.timeout(15000)]);
   const trace=randomUUID();
   let stage='input';
   try{
     let body='';
     req.setEncoding('utf8');
     for await(const chunk of req){
       body+=chunk;
       if(body.length>4096)return reply(413,{});
     }
     const input=JSON.parse(body);
     if(!input||Object.keys(input).length!==1||typeof input.text!=='string'||!input.text.trim())return reply(400,{});
     stage='identity';
     const {data:user}=await api('/api/data-query/user/getCur',{signal});
     if(ownerDigest(user)!==manifest.owner||String(user.domainId)!==domainId)return reply(403,{trace,stage});
     const hit=match({user,agentId,sessionId:randomUUID(),runId:trace,text:input.text,
       firstTurn:true,kind:'user',hasContext:false,attachments:[]});
     if(!hit)return reply(200,{handled:false,trace});
     stage='render';
     const p=checkPlan(structuredClone(plans.get(hit.digest)));
     const read=(path,options={})=>{
       signal.throwIfAborted();
       if(!reads.has(path))throw Error('只允许读取登记地图所需的数据');
       return api(path,{...options,signal});
     };
     const {html,metadata}=await renderLayout({api:read,root,question:input.text,p,signal});
     signal.throwIfAborted();
     stage='verify';
     if(metadata.warnings.length||hash(p)!==hit.digest)throw Error('地图声明校验失败');
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
       'X-Trace-Id':trace,'X-Layout-Digest':hit.digest}).end(html);
   }catch{
     if(!res.destroyed)reply(stage==='input'?400:signal.aborted?504:502,{trace,stage});
   }finally{busy=false}
 });
}
