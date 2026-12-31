import {identity} from '../../portable/protocol.mjs';
import {layerInput} from '../../geo-agent/personal-map.mjs';
import {binding,filename,listTiles,readTiles} from './business-store.mjs';

const root='/api/data-query/platform/triggers/';
const sessions='/api/assistant/sessions/';
const identifier=value=>typeof value==='string'&&/^[\w-]+$/.test(value);
export function ownsTask(task,draft,actor,agentId){
 const expected='Chora 个人地图例行更新 '+draft.tileKey+' '+draft.mode+' '+JSON.stringify(draft.spec);
 return identifier(draft.task)&&task?.id===draft.task&&String(task.creatorId)===actor.id&&
   task.content?.agentId===agentId&&task.content.instruction===expected&&
   task.revision===draft.taskRevision&&task.frequency?.kind==='daily'&&task.frequency.time===draft.time&&
   task.timeZone==='Asia/Shanghai';
}
async function checkedTask(api,draft,actor,agent){
 if(!identifier(draft.task))throw Error('任务编号异常，请检查定时任务');
 let task;
 try{task=await api(root+draft.task)}
 catch(e){if(e.status===404)return null;throw e}
 if(!ownsTask(task,draft,actor,agent))throw Error('任务归属或版本已变化，请到定时任务核对，地图已保留。');
 return task;
}
export async function retireTask(api,draft,agent){
 if(!draft.task)return;
 const actor=await identity(api);
 const task=await checkedTask(api,draft,actor,agent);
 if(!task)return;
 const url=root+task.id;
 const {runs}=await api(url+'/runs');
 if(runs.some(r=>r.status==='running'))throw Error('任务正在执行，完成后可重试删除。');
 await api(url,{method:'DELETE',ifMatch:task.revision});
 if(await checkedTask(api,draft,actor,agent))throw Error('任务删除未确认，地图已保留。');
}
async function snapshotRun(api,task,agent){
 const list=await api(root+task.id+'/runs');
 const run=list.runs.find(r=>r.status==='completed'&&r.trigger==='schedule');
 if(!run)return null;
 const sid=run.resultLink?.path?.match(/[?&]sessionId=([\w-]+)(?:&|$)/)?.[1];
 if(!sid||!identifier(run.id))throw Error('定时结果缺少会话');
 const history=await api(sessions+sid),last=history.latestRun;
 const users=history.messages.filter(m=>m.message.role==='user');
 if(history.session.id!==sid||history.session.agentId!==agent||last.run.id!==run.id||
   last.run.status!=='stopped'||last.run.stopReason!=='stop'||users.length!==1||users[0].runId!==run.id)
   throw Error('定时会话已变化');
 const content=users[0].message.content;
 const text=Array.isArray(content)?content.filter(p=>p.type==='text').map(p=>p.text).join('\n'):content;
 if(text.trim()!==task.content.instruction)throw Error('定时指令不匹配');
 return {sid,files:last.artifacts.filter(f=>f.sessionId===sid&&f.runId===run.id&&identifier(f.id)&&f.path.endsWith('.bin'))};
}
async function hash(blob){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function syncSnapshots({api,files,actor,agent,appId,draft,plan,data,current,signal}){
 if(!draft.task)return '';
 const task=await checkedTask(api,draft,actor,agent);
 if(!task)return '未找到关联任务';
 const result=await snapshotRun(api,task,agent);
 if(!result)return '等待首次定时结果';
 const id='chora-edit-'+draft.tileKey,entries=await listTiles(files,id),updates=[];
 let stale=false;
 for(const l of plan.layers){
   const candidates=result.files.filter(f=>f.path.startsWith('outputs/chora-tiles-'+l.id+'-'));
   if(candidates.length!==1)throw Error('定时文件不完整');
   const [f]=candidates,path=filename(id,l.id),entry=entries.get(l.id);
   if(!entry)continue;
   const prior=await files.readFile(path);
   if(prior.metadata.revision!==entry.revision)throw Error('版本冲突');
   if(await hash(prior.data)===f.sha256)continue;
   const blob=await api(sessions+result.sid+'/artifacts/'+f.id+'/content',{binary:true});
   if(blob.size!==f.size||blob.size>50*1024*1024||await hash(blob)!==f.sha256)throw Error('快照校验失败');
   const input=layerInput(plan,data,l.id);
   const key=await binding([[actor.domainId,actor.id,appId],path,input.source,input.measure],input.points);
   const checked=await readTiles({readFile:async()=>({metadata:entry,data:blob})},entry,key);
   if(!checked.pairs||checked.mode!==draft.mode){stale=true;continue}
   updates.push({path,entry,blob,sha:f.sha256});
 }
 if(stale)return '快照与当前数据不符，按当前数据加载';
 if(!updates.length)return '后台快照已核对';
 const fresh=await current();
 if(JSON.stringify(fresh.data)!==JSON.stringify(data)||!await checkedTask(api,draft,actor,agent))throw Error('来源或任务变化');
 for(const {path,entry,blob,sha} of updates){
   signal.throwIfAborted();
   const receipt=await files.writeFile(path,blob.slice(0,blob.size,'application/octet-stream'),{ifMatch:entry.revision});
   const saved=await files.readFile(path);
   if(saved.metadata.revision!==receipt.revision||await hash(saved.data)!==sha)throw Error('写入未确认');
 }
 return '已同步并回读后台快照 · '+updates.length+' 个图层';
}
