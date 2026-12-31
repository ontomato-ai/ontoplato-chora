import {verifyGroup} from '../portable/linked-dashboard.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {validVersion} from './request-coverage.mjs';
import {intent,updateMeters} from '../portable/intent.mjs';
import {metricTemplate,tableFor} from '../portable/metric-charts.mjs';
import {runFile,isRunFile,readRunCharts} from '../portable/run-charts.mjs';
import {nativeSource} from '../portable/native-dashboard.mjs';
import {openEditor} from '../portable/storage.mjs';
import {readMap} from '../portable/data.mjs';
import {coverageProfile} from '../portable/coverage.mjs';
import {chartFiles} from './coverage-retrieval.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';

function check(ok){
 if(!ok)throw Error('本轮统计表、图表或草稿来源不匹配，请核对左侧仪表盘，不要重复提交。');
}
const dataset=run=>'outputs/coverage-'+run+'.dataset.json';
export function hasCoverageFiles(run){
 return validVersion(run)&&existsSync(dataset(run));
}
export async function prepareCards(source,id,group){
 const table=tableFor(group,source);
 check(validVersion(id)&&validVersion(source.run)&&source.charts.length===2);
 const originals=chartFiles(dataset(source.run));
 await mkdir('outputs',{recursive:true});
 for(const chart of source.charts){
   check(validVersion(chart.id)&&originals.some(t=>sameConfig(t,chart.template)));
   const card=metricTemplate(chart.template,table);
   await writeFile(runFile(source.run,chart.id),JSON.stringify(card),{flag:'wx'});
 }
 return {awaitingFiles:true,id};
}

// The editor owns the writes for a follow-up. This command only emits
// attachments linked to the exact table created for this run.
export async function cardsForTurn(api,env,question,id){
 const session=env.ONTOMATO_SESSION_ID,run=env.ONTOMATO_RUN_ID;
 check((intent(question)==='native'||updateMeters(question))&&[session,run,id].every(validVersion));
 const base='/api/assistant/sessions/'+session;
 const [snapshot,{data}]=await Promise.all([api(base+'/runs/'+run),api('/api/dashboards/'+id)]);
 check(snapshot.run.id===run&&snapshot.run.sessionId===session&&snapshot.run.status==='running');
 check(data.id===id&&data.groups.length===1&&data.source?.sessionId===session);
 const files=snapshot.artifacts.filter(a=>a.sessionId===session&&a.runId===run&&validVersion(a.id));
 const tables=files.filter(a=>a.path===dataset(run));
 check(tables.length===1);
 const charts=await Promise.all(chartFiles(dataset(run)).map(async template=>{
   const path='outputs/coverage-'+run+'-'+template.series[0].id+'.chart.json';
   const hits=files.filter(a=>a.path===path);
   check(hits.length===1);
   const id=hits[0].id;
   check(sameConfig(JSON.parse(await api(base+'/artifacts/'+id+'/content',{text:true})),template));
   return {id,template};
 }));
 await prepareCards({session,run,dataset:tables[0].id,charts},id,data.groups[0]);
 return {prepared:true,next:'现在另一次运行 geo receipt '+id+' 等待读回三张卡片，然后 observe_display 核对地图回执。不要重新发布。'};
}

export async function finishDashboard(api,env,question,ref){
 const session=env.ONTOMATO_SESSION_ID,run=env.ONTOMATO_RUN_ID;
 check(intent(question,true)==='native'&&/^draft-[a-f0-9]{32}$/.test(ref)&&[session,run].every(validVersion));
 const editor=await openEditor(api,ref);
 const {plan,revision,link}=editor.draft;
 check(editor.editable&&revision===1&&link?.session===session&&link.run===run&&coverageProfile(plan));
 const source=await nativeSource(api,link,plan);
 check(source.charts.length===2&&source.charts.every(c=>c.metric));
 const {data}=await api('/api/dashboards');
 const hits=data.filter(item=>item.name===plan.title.trim());
 check(hits.length===1&&validVersion(hits[0].id));
 const start=performance.now();
 const board=await editor.native(plan,p=>readMap(api,p),source,undefined,undefined,undefined,hits[0].id);
 const target=editor.ids.address;
 return {title:plan.title,present:{target},published:{...board,destination:'native'},timingMs:{finish:Math.round(performance.now()-start)},
   delivery:'若尚未展示则用 present 打开 target。使用实际 title，直接回复 [打开平台仪表盘]('+board.path+') 和 [打开地图草稿]('+target+')。统计已发布，地图仅保存为私有草稿。'};
}

// An explicit read-only wait in the original agent run. It never repeats a
// save, card import or layout change, including after a delayed response.
export async function dashboardReceipt(api,env,question,id,{timeout=45000,interval=1500}={}){
 const session=env.ONTOMATO_SESSION_ID,run=env.ONTOMATO_RUN_ID;
 check((intent(question)==='native'||updateMeters(question))&&[session,run,id].every(validVersion));
 const base='/api/assistant/sessions/'+session;
 const snapshot=await api(base+'/runs/'+run);
 check(snapshot.run.id===run&&snapshot.run.sessionId===session);
 const files=snapshot.artifacts.filter(a=>a.sessionId===session&&a.runId===run&&validVersion(a.id));
 const tables=files.filter(a=>a.path===dataset(run));
 check(tables.length===1);
 const tableId=tables[0].id;
 const data=JSON.parse(await api(base+'/artifacts/'+tableId+'/content',{text:true}));
 check(data.execution?.receiptId&&!data.truncation?.truncated&&data.rows?.length===2);
 const expected={groups:data.rows,percent:data.rows[0].coveragePercent};
 const charts=chartFiles(dataset(run)).map(template=>{
   const entries=files.filter(a=>a.path==='outputs/coverage-'+run+'-'+template.series[0].id+'.chart.json');
   check(entries.length===1);
   return {template,id:entries[0].id};
 });
 const source=await readRunCharts(api,{session,run,dataset:tableId,charts},files.filter(a=>isRunFile(a,run)));
 const start=performance.now();
 do{
   const {data:board}=await api('/api/dashboards/'+id);
   check(board.id===id&&board.groups.length===1&&board.source?.sessionId===session);
   const [group]=board.groups;
   tableFor(group,source);
   if(group.tables.length===1&&group.charts.length===2){
     await verifyGroup(api,id,group,source,expected);
     const path='/dashboards?dashboardId='+id;
     return {status:'success',path,delivery:'统计已核实，直接交付 [打开平台仪表盘]('+path+')。'+
       (updateMeters(question)?'另用 observe_display 核对本轮正式地图更新回执。':'地图保存为私有草稿。')};
   }
   await new Promise(resolve=>setTimeout(resolve,interval));
 }while(performance.now()-start<timeout);
 return {status:'pending',delivery:'仍在处理，继续观察本轮编辑器回执。不要重复提交。'};
}
