import {compareReach,coverageInput} from './reach.mjs';

// Commands are stored separately. Attach to the last completed response, never to a tool call.
export function orderCommands(items,history){
 const times=new Map(history.messages.map(m=>[m.id,m.message?.timestamp]));
 const answers=history.runs.filter(r=>r.answerMessageId).map(r=>({
   id:r.answerMessageId,time:times.get(r.answerMessageId)??Date.parse(r.finishedAt||r.createdAt)
 })).filter(r=>Number.isFinite(r.time)).sort((a,b)=>a.time-b.time);
 return items.slice().sort((a,b)=>a.time-b.time).map(step=>{
   const prior=answers.findLast(r=>r.time<=step.time);
   return {step,anchor:prior?.id};
 });
}
// Match the existing Chora selection evidence budget (selection.mjs).
const maxEvidence=30;
function displayedRows(data,{shown,ids}){
 return {columns:['当轮序号','名称','类别',...ids.map(i=>data.names[i]+(data.unit==='m'?'直线距离（米）':'步行估时（分钟）'))],
   partial:shown.length>maxEvidence,
   rows:shown.slice(0,maxEvidence).map((row,index)=>[index+1,row.name,row.category,...ids.map(i=>row.options[i].cost)])};
}
export function coverageFacts(s,includeRows=false){
 const data=coverageInput(s);
 if(!data)return;
 const view=compareReach(data,s.p.reach??data.initial);
 const {shown,q,groups,stats,ids}=view;
 const categories=data.categories.map(name=>[name,shown.filter(x=>x.category===name).length]).filter(([,n])=>n);
 const totals=ids.map(i=>[data.names[i],stats[i]]);
 return {range:q.limit+(data.unit==='m'?'米':'分钟'),category:q.category||'全部类别',
   scope:{shared:'共同覆盖',all:'去重覆盖',added:'第二站新增',outside:'范围外'}[q.part],
   count:shown.length,totals,categories,shared:groups.shared.length,additional:groups.added.length,
   ...(includeRows?{visibleDetails:displayedRows(data,view)}:{})};
}
export function explainChange(before,now){
 const {range,scope,count,totals,categories,category}=now;
 const change=count-before.count;
 const delta=change?'比上轮'+(change>0?'多':'少')+Math.abs(change)+'处':'数量与上轮相同';
 const sites=totals.map(([name,n])=>name+'站 '+n+' 处').join('，');
 const breakdown=categories.length>1?'其中'+categories.map(([name,n])=>name+' '+n+' 处').join('、')+'。':'';
 const comparison=totals.length===2?'两站共同覆盖 '+now.shared+' 处。':'';
 return range+'内，'+category+'的覆盖情况为'+sites+'。'+(scope==='共同覆盖'?'':comparison)+
   '本轮显示'+scope+' '+count+' 处，'+delta+'。'+breakdown;
}

// Only link to verified snapshots in this conversation. Older questions lack coverage.
export function questionMaps(rows,history){
 const cards=[];
 for(const run of history.runs){
   if(!run.answerMessageId||!run.id)continue;
   const ask=history.messages.find(m=>m.runId===run.id&&m.message.role==='user')?.message;
   if(!ask)continue;
   const raw=typeof ask.content==='string'?ask.content:ask.content?.map?.(x=>x.text??'').join('');
   const marker='【Chora 会话视图 v1】\n';
   if(!raw?.includes(marker))continue;
   const block=raw.slice(raw.lastIndexOf(marker)+marker.length).split('\n【视图结束】');
   if(block.length!==2)continue;
   let context;
   try{context=JSON.parse(block[0].split('\n').at(-1))}catch{continue}
   const candidates=rows.filter(r=>r.step.time<=ask.timestamp&&r.step.after.title===context?.title);
   if(new Set(candidates.map(r=>r.step.source)).size!==1)continue;
   const facts=context?.coverage;
   const row=facts?candidates.findLast(r=>r.facts&&Object.keys(r.facts).every(k=>JSON.stringify(facts[k])===JSON.stringify(r.facts[k]))):candidates.at(-1);
   if(row?.facts)cards.push({...row,anchor:run.answerMessageId,caption:facts?'提问时的地图':'提问前最后一次地图修改'});
 }
 return cards;
}
