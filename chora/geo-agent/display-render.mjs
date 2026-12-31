import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {checkDisplayData} from './display-layout.mjs';
import {load,verifiedEdges,readArcInputs} from './sources.mjs';
import {environment} from './ontology.mjs';
import {deliveryData} from './delivery.mjs';
import {requireRange} from './focus.mjs';
import {validateScope} from './scope.mjs';
import {checkCoverage} from './request-coverage.mjs';
import {effectIntent,checkEffects} from './effects.mjs';
import {evaluate} from './compose.mjs';
// Drain the document while sending the source rows. Large, bidirectional
// pipe traffic can stall a synchronous child until its timeout on macOS.
export function renderComposition(root,input,signal){
 return new Promise((resolve,reject)=>{
   const child=execFile('python3',['-I','-B',join(root,'render.py'),'--composition-stdin'],
     {signal,encoding:'buffer',timeout:30000,maxBuffer:40*1024*1024},(error,html,stderr)=>{
       if(!error)return resolve(html);
       const cause=stderr.toString().trim().split('\n').at(-1);
       const reason=error.killed?'渲染超时，请缩小数据范围':cause||'请检查渲染环境和输出大小';
       reject(Error('地图渲染失败，'+reason));
     });
   child.stdin.on('error',error=>{
     if(error.code!=='EPIPE')reject(Error('无法向渲染器传递地图数据'));
   });
   child.stdin.end(input);
 });
}
export async function renderLayout({api,root,question,p,signal}){
 const arcSources=p.layers.filter(l=>l.type==='Arc').map(l=>l.source);
 const {bindings,zones,schema,arcRows}=await environment(api,root,question,false,
   arcSources.length?visible=>readArcInputs(api,p,visible,arcSources):undefined);
 const loaded=await load(api,p.sources,bindings,zones,p.maps,schema,p.sources.map(s=>s.id),{arcSources,arcRows});
 checkDisplayData(p,loaded);
 const edges=verifiedEdges(p,loaded,bindings);
 requireRange(question,bindings,zones,p);
 const data=deliveryData(p,loaded);
 validateScope(question,p,data,bindings,{create:true,edges,independent:effectIntent(question).independent});
 checkCoverage(question,p,data,bindings);
 const summary=evaluate(p,data.data);
 checkEffects(p,effectIntent(question),data,summary);
 const html=await renderComposition(root,JSON.stringify({...p,datasets:data.datasets}),signal);
 const counts=Object.fromEntries(p.sources.map(s=>[s.id,data.data[s.id].length]));
 const metadata={counts,...summary,warnings:data.warnings};
 return {metadata,html};
}
