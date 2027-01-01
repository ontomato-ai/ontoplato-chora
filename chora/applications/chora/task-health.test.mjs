import test from 'node:test';
import assert from 'node:assert/strict';
import {measure,readHealth,cadence} from './task-health.mjs';
const task={id:'sync',title:'定期导入',enabled:true,status:'PUBLISHED',triggerSource:{kind:'schedule'},
 targetKind:'action',creatorId:'a',executorId:'a',frequency:{kind:'interval',unit:'minute',every:1}};
const clock=Date.UTC(2026,0,2);
const iso=age=>new Date(clock-age*1000).toISOString();
const run=(age,status='completed',snapshot=age)=>({taskId:'sync',trigger:'schedule',status,
 scheduledAt:iso(age+1),finishedAt:iso(age),result:JSON.stringify({answer:{snapshot:iso(snapshot)}})});
test('分别判断调度、来源和失败，手动运行和其他任务不能掩盖断档',()=>{
 const status=(...runs)=>measure(task,runs,clock).state;
 assert.equal(status(run(90)),'正常');
 assert.equal(status(run(91),{...run(1),trigger:'manual'},{...run(1),taskId:'other'}),'快照断档');
 assert.equal(status({...run(91),result:'unknown'}),'调度断档');
 assert.equal(status(run(2,'failed'),run(62)),'执行失败');
 assert.equal(status(run(1),run(61,'failed'),run(121)),'已恢复');
 assert.equal(measure(task,[run(2),run(182)],clock).gap,180000);
 assert.equal(cadence({...task,frequency:{kind:'interval',unit:'day',every:2}}),172800000);
});
test('仅查本人执行且本人创建的任务，切换域后拒绝返回旧结果',async()=>{
 const actor={id:'a',domainId:'d'};
 const calls=[];
 const api=async path=>{
   if(path.endsWith('triggers'))return {tasks:[task,{...task,enabled:false},{...task,executorId:'z'},{...task,creatorId:'z'}]};
   calls.push(path);return {runs:[run(0)]};
 };
 const rows=await readHealth(api,()=>actor,()=>clock);
 assert.equal(calls.length,1);
 assert.equal(rows.length,1);
 assert.ok(!('result' in rows[0]));
 let i=0;
 await assert.rejects(readHealth(api,()=>({...actor,domainId:String(i++)}),()=>clock),/actor-changed/);
});

test('最近一次失败只展示允许的原因与数字，不解析旧轮次或回显日志',()=>{
 const failed={...run(10,'failed'),error:'private feed/v1 FeedReadTimeout attempts=3 elapsedMs=31000 private'};
 const report=measure(task,[failed,run(1)],clock);
 assert.equal(report.failure,'读取超时 · 3 次请求 · 31000 ms');
 assert.equal(report.state,'已恢复');
 assert.equal(measure(task,[{...failed,error:'FeedTLS'}],clock).failure,'证书或 TLS 异常');
 for(const error of ['RuntimeError','feed/v1 Unknown attempts=5 elapsedMs=2','private','constructor']){
   assert.equal(measure(task,[{...failed,error}],clock).failure,'未提供可识别的失败回执');
 }
});

test('嵌套错误只取允许的结构和行号，平台隐藏原因时不推断类型',()=>{
 const failure=message=>measure(task,[{...run(3,'failed'),error:{message}}],clock).failure;
 assert.equal(failure('feed/v1 FeedReadTimeout attempts=2 elapsedMs=125'),'读取超时 · 2 次请求 · 125 ms');
 assert.equal(failure('Exception at main.py line 50'),'脚本异常 · main.py 第 50 行 · 平台未返回具体原因');
 for(const text of ['Exception at main.py line 50 private','Exception at main.py line 0',{},undefined])
   assert.equal(failure(text),'未提供可识别的失败回执');
});
