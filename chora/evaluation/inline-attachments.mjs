import {mkdir,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {chartFiles} from '../geo-agent/coverage-retrieval.mjs';
import {runFile} from '../portable/run-charts.mjs';
import {metricTemplate} from '../portable/metric-charts.mjs';

// Only the external attachment transport is simulated. The packaged CLI creates metric charts.
export async function seedRun(cwd,id,run){
 await mkdir(join(cwd,'outputs'),{recursive:true});
 await writeFile(join(cwd,'outputs/coverage-'+run+'.dataset.json'),'{}',{flag:'wx'});
}
export function coverageAttachments(state){
 const [dataset,...charts]=state.files;
 dataset.path='outputs/coverage-'+state.run+'.dataset.json';
 chartFiles(dataset.path).forEach((template,i)=>{
   charts[i].path='outputs/coverage-'+state.run+'-'+template.series[0].id+'.chart.json';
   charts[i].body=template;
 });
}
export async function ingest(state,read){
 const group=state.board.groups[0];
 const table=group.tables.find(t=>t.source.artifactId===state.dataset);
 const bound=await Promise.all(state.files.slice(1).map(async a=>{
   const path=runFile(state.run,a.id);
   const body=JSON.parse(await read(path));
   assert.deepEqual(body,metricTemplate(a.body,table));
   return {sessionId:state.session,runId:state.run,id:randomUUID(),body,path};
 }));
 state.files.push(...bound);
}
export async function bindInPage(page,state,question,{run,read}){
 await page.waitForFunction(()=>!!window.state.receipt?.next);
 const {next}=await page.evaluate(()=>window.state.receipt);
 assert.equal(next,'geo cards '+state.board.id);
 const reply=await run(question,'cards',state.board.id);
 assert.equal(reply.prepared,true);
 await ingest(state,read);
 const checked=await run(question,'receipt',state.board.id);
 assert.equal(checked.status,'success');
 assert.equal(checked.path,'/dashboards?dashboardId='+state.board.id);
 assert(checked.delivery.includes('[打开平台仪表盘]('+checked.path+')'));
}
