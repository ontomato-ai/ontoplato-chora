import {digest,identity} from '../../portable/protocol.mjs';

const version=1;
const maxEvents=8;
const validTime=n=>Number.isSafeInteger(n)&&n>0;
const root='chora-freshness-notices-v1/';
function validate(data){
 if(data?.version!==version||typeof data.down!=='boolean'||!validTime(data.checked)||
    !Array.isArray(data.events)||data.events.length>maxEvents||
    data.events.some(e=>!validTime(e.at)||typeof e.down!=='boolean'||e.at>data.checked))
   throw Error('invalid-notice-state');
 return data;
}

// Replay only proven snapshot gaps. A failed read or a single failed execution
// does not establish an outage or recovery. The first visit starts at "now".
export function transitions(prior,{points,limit,checked}){
 if(!points.length||!validTime(checked)||!Number.isFinite(limit)||limit<=0)return;
 if(prior&&validate(prior).checked>=checked)return;
 let down=prior?.down??false;
 const changes=[];
 function enter(next,at){
   if(next===down)return;
   down=next;
   changes.push({down,at});
 }
 const last=points.at(-1);
 if(prior){
   let previous;
   for(const point of points){
     if(point.at>prior.checked){
       if(previous&&point.stamp-previous.stamp>limit&&previous.stamp+limit>prior.checked)
         enter(true,previous.stamp+limit);
       enter(point.at-point.stamp>limit,point.at);
     }
     previous=point;
   }
 }
 if(checked-last.stamp>limit)enter(true,Math.max(last.stamp+limit,prior?.checked??0));
 else if(!prior||last.at>prior.checked)enter(false,last.at);
 if(prior&&!changes.length)return;
 const events=[...(prior?.events??[]),...changes].slice(-maxEvents);
 return {state:{version,checked,down,events},changes};
}

async function readState(files,path){
 let saved;
 try{saved=await files.readFile(path)}
 catch(error){if(error?.status===404)return null;throw error}
 if(!saved.metadata?.revision||saved.data.size>4096)throw Error('invalid-notice-file');
 return {revision:saved.metadata.revision,state:validate(JSON.parse(await saved.data.text()))};
}
export async function deliverNotice(files,actor,task,verify,notify){
 if(!task.points.length)return [];
 const path=root+await digest(JSON.stringify([actor.domainId,actor.id,task.id]))+'.json';
 const prior=await readState(files,path);
 const result=transitions(prior?.state,task);
 if(!result)return prior?.state.events??[];
 await verify();
 const condition=prior?{ifMatch:prior.revision}:{ifNoneMatch:'*'};
 try{
   const receipt=await files.writeFile(path,JSON.stringify(result.state),condition);
   if(!receipt?.revision)throw Error('unconfirmed-notice-state');
 }catch(error){
   if(error?.status!==412)throw error;
   return (await readState(files,path))?.state.events??[];
 }
 // Only the winner may emit. No automatic resend if the tab closes after commit.
 if(result.changes.length){
   await verify();
   for(const {down,at} of result.changes){
     const time=new Date(at).toLocaleString('zh-CN',{hour12:false});
     notify({kind:down?'warning':'success',text:(down?'采集断档':'采集恢复')+' · '+task.title+' · '+time});
   }
 }
 return result.state.events;
}
export async function updateNotices({api,actor,tasks,files,notify,signal}){
 const verify=async()=>{
   signal.throwIfAborted();
   const user=await identity(api);
   signal.throwIfAborted();
   if(user.id!==actor.id||user.domainId!==actor.domainId)throw Error('actor-changed');
 };
 let issue=false;
 for(const task of tasks){
   signal.throwIfAborted();
   try{task.events=await deliverNotice(files,actor,task,verify,notify)}
   catch(error){
     if(signal.aborted||error?.message==='actor-changed'||[401,403].includes(error?.status))throw error;
     issue=true;
   }
 }
 return issue;
}
