import {request} from 'node:http';
import {createHash} from 'node:crypto';
import {displayMatcher} from './display-route.mjs';
import {previewCard} from '../portable/preview-card.mjs';

const hash=value=>createHash('sha256').update(value).digest('hex');
const limit=40*1024*1024; // Same document limit as renderComposition.
async function render(socketPath,text,signal){
 const response=await new Promise((resolve,reject)=>{
   const req=request({socketPath,method:'POST',path:'/first-turn',signal},resolve);
   req.on('error',reject);
   req.end(JSON.stringify({text}));
 });
 if(response.statusCode!==200||!response.headers['content-type']?.startsWith('text/html')){
   response.destroy();
   throw Error('独立地图服务未交付已核验的地图，状态码 '+response.statusCode);
 }
 const chunks=[];
 let size=0;
 for await(const chunk of response){
   size+=chunk.length;
   if(size>limit)throw Error('地图快照过大。');
   chunks.push(chunk);
 }
 return {html:Buffer.concat(chunks),digest:response.headers['x-layout-digest'],trace:response.headers['x-trace-id']};
}

// The caller supplies the authenticated turn and commits the two files and answer
// together in its normal run. A failure after a hit must never trigger a second run.
export function serviceRoute(config){
 const {socketPath,appId}=config;
 if(!socketPath?.startsWith('/')||!/^app-[a-z0-9-]{1,60}$/.test(appId))throw Error('缺少私有服务或地图应用登记。');
 const match=displayMatcher(config);
 return async turn=>{
   const hit=match(turn);
   if(!hit)return null;
   if(![turn.sessionId,turn.runId].every(id=>typeof id==='string'&&/^[\w-]+$/.test(id)))
     throw Error('缺少可信的会话和运行标识。');
   const signal=AbortSignal.timeout(20000);
   const stop=turn.signal?AbortSignal.any([signal,turn.signal]):signal;
   stop.throwIfAborted();
   const {html,digest,trace}=await render(socketPath,turn.text,stop);
   stop.throwIfAborted();
   const text=html.toString('utf8');
   const tag='<script type="application/json" id="composition">';
   const start=text.indexOf(tag),end=text.indexOf('</script>',start+tag.length);
   if(start<0||start!==text.lastIndexOf(tag)||end<0||digest!==hit.digest)throw Error('服务布局与登记不一致。');
   const {datasets,...plan}=JSON.parse(text.slice(start+tag.length,end));
   const definition=JSON.stringify(plan);
   if(hash(definition)!==digest||!datasets||Object.keys(datasets).length!==plan.sources.length||
      plan.sources.some(s=>!Object.hasOwn(datasets,s.id)||!datasets[s.id]||datasets[s.id].truncation))
     throw Error('地图快照不完整或摘要不一致。');
   const key=hash(JSON.stringify([turn.sessionId,turn.runId,digest]));
   const suffix=key.slice(0,8)+'-'+key.slice(8,11);
   const reference=[turn.sessionId,turn.runId,suffix,digest].join('.');
   const target='/applications/'+appId+'/workbench?sourceRef='+reference;
   return {trace,reference,content:previewCard(hit.title,target),files:[
     {path:'outputs/geo-'+suffix+'.json',bytes:Buffer.from(definition),sha256:digest},
     {path:'outputs/map-'+suffix+'.html',bytes:html,sha256:hash(html)}
   ]};
 };
}
