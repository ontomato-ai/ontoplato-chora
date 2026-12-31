import {feedFailure} from './feed-failure.mjs';
// Only normalized counts, timestamps and allowlisted diagnostics cross the task reader boundary.
const root='/api/data-query/platform/triggers';
const units={minute:60000,hour:3600000,day:86400000};
export function cadence(task){
 const f=task.frequency;
 if(f?.kind!=='interval'||!Object.hasOwn(units,f.unit)||!Number.isSafeInteger(f.every)||f.every<1)return;
 return units[f.unit]*f.every;
}
function summary(run){
 let data;
 try{data=JSON.parse(run.result)?.answer}catch{return {}}
 const stamp=typeof data?.snapshot==='string'?Date.parse(data.snapshot):NaN;
 const gap=Number.isSafeInteger(data?.gapMs)&&data.gapMs>=0?data.gapMs:0;
 return {stamp,gap,probe:data?.state==='fresh'&&Number.isFinite(data?.limitSeconds)};
}
export function measure(task,runs,now){
 const period=cadence(task);
 if(!period)throw Error('invalid-cadence');
 const rows=runs.filter(r=>r.taskId===task.id&&r.trigger==='schedule'&&Number.isFinite(Date.parse(r.scheduledAt)))
   .sort((a,b)=>Date.parse(b.scheduledAt)-Date.parse(a.scheduledAt));
 const done=rows.filter(r=>r.status==='completed'||r.status==='failed');
 const successes=done.filter(r=>r.status==='completed');
 const last=successes[0],report=last?summary(last):{};
 const lastTime=Date.parse(last?.finishedAt);
 const failures=done.length-successes.length;
 const streak=last?done.indexOf(last):done.length;
 const limit=period*1.5;
 const gap=successes.reduce((max,r,i)=>{
   const earlier=successes[i+1];
   const elapsed=earlier?Date.parse(r.scheduledAt)-Date.parse(earlier.scheduledAt):0;
   return Math.max(max,summary(r).gap??0,elapsed);
 },0);
 const late=Number.isFinite(report.stamp)&&now-report.stamp>limit;
 const overdue=Number.isFinite(lastTime)?now-lastTime>limit:now-Date.parse(task.createdAt)>limit;
 const state=streak?'执行失败':late?'快照断档':overdue?'调度断档':!last?'等待首轮':
   failures||gap>limit?'已恢复':'正常';
 const points=[];
 for(const row of successes.slice().reverse()){
   const {stamp,probe}=summary(row),at=Date.parse(row.finishedAt);
   if(probe||!Number.isFinite(stamp)||!(stamp>0&&stamp<=at&&at<=now))continue;
   if(points.length&&(stamp<points.at(-1).stamp||at<=points.at(-1).at))continue;
   points.push({at,stamp});
 }
 return {failure:feedFailure(done.find(r=>r.status==='failed')),id:task.id,points,checked:now,title:task.title,period,state,alert:!!streak||late||overdue,streak,failures,total:done.length,
   gap:gap>limit?gap:0,lastTime,stamp:report.stamp,limit};
}
export async function readHealth(api,identity,now,verified){
 const actor=await identity(api);
 const {tasks}=await api(root);
 const selected=tasks.filter(t=>t.enabled&&t.status==='PUBLISHED'&&t.triggerSource?.kind==='schedule'&&
   t.targetKind==='action'&&String(t.creatorId)===actor.id&&String(t.executorId)===actor.id&&cadence(t));
 const groups=[];
 for(let i=0;i<selected.length;i+=2){
   groups.push(...await Promise.all(selected.slice(i,i+2).map(async task=>{
     if(!/^[\w-]+$/.test(task.id))throw Error('invalid-task');
     const {runs}=await api(root+'/'+task.id+'/runs?limit=30');
     return measure(task,runs,now());
   })));
 }
 const current=await identity(api);
 if(actor.id!==current.id||actor.domainId!==current.domainId)throw Error('actor-changed');
 if(verified)await verified(current,groups);
 return groups;
}
