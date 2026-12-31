import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import {metricTemplate} from './metric-charts.mjs';
import {waitForCharts,runFile} from './run-charts.mjs';
import {publishChecked} from './native-dashboard.mjs';

function example(){
 const run=randomUUID(),session=randomUUID(),dataset=randomUUID(),id=randomUUID();
 const template={series:[{type:'bar'}],ontomato:{dataset:{path:'outputs/a.dataset.json'}}};
 const table={id:randomUUID(),source:{sessionId:session,artifactId:dataset},query:{kind:'metric',metricId:randomUUID(),parameters:{}}};
 const source={run,session,dataset,charts:[{id:randomUUID(),template}]};
 const record={id:randomUUID(),sessionId:session,runId:run,path:runFile(run,source.charts[0].id)};
 const chart=structuredClone(metricTemplate(template,table));
 const snapshot={run:{id:run,sessionId:session,status:'running'},artifacts:[record]};
 let calls=0;
 const api=async(path,options)=>{
   assert(!options?.method);
   calls++;
   if(path.endsWith('/runs/'+run))return snapshot;
   assert(path.endsWith('/artifacts/'+record.id+'/content'));
   return JSON.stringify(chart);
 };
 return {api,snapshot,record,chart,table,source,id,calls:()=>calls,wait:guard=>waitForCharts(api,source,id,{tables:[table]},board=>assert.equal(board,id),guard,{timeout:0,interval:0})};
}
test('同轮指标图核对原运行、表格和模板，只读等待结束后再检查页面',async()=>{
 const ok=example();
 let checked=0;
 const result=await ok.wait(()=>checked++);
 assert.equal(checked,1);
 assert.equal(result.charts[0].metric.metricId,ok.table.query.metricId);
 for(const change of [f=>f.snapshot.run.id=randomUUID(),f=>f.record.sessionId=randomUUID(),
   f=>f.chart.ontomato.metric.metricId=randomUUID(),f=>f.chart.series[0].type='line',
   f=>f.snapshot.artifacts.push({...f.record}),f=>f.snapshot.artifacts=[]]){
   const f=example();change(f);
   await assert.rejects(f.wait(()=>{}));
   assert(f.calls()<=2);
 }
 await assert.rejects(example().wait(()=>{throw Error('页面变化')}),/页面变化/);
});
test('收尾时原看板消失或被同名替换，禁止再次创建',async()=>{
 for(const data of [[],[{id:randomUUID(),name:'原图'}]]){
   let reads=0;
   const api=async(path,opts)=>{assert(!opts);reads++;return {data}};
   await assert.rejects(publishChecked(api,'原图',{},()=>{},null,undefined,randomUUID()),/已经变化/);
   assert.equal(reads,1);
 }
});
