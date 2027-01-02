export function commandPath(id){
 if(!/^[\w-]+$/.test(id))throw Error('会话标识无效');
 return 'chora-command-rounds-v1/'+id+'.json';
}
const belongs=(id,source)=>typeof source==='string'&&(source.startsWith(id+'.')||/^draft-[a-f0-9]{32}$/.test(source));
export async function readCommands(files,id,agent){
 const path=commandPath(id);
 try{
   if(files.listFiles){
     const prefix=path.slice(0,path.lastIndexOf('/')+1);
     const page=await files.listFiles({prefix,limit:100});
     if(!page.nextCursor&&!page.entries.some(entry=>entry.path===path))return {items:[]};
   }
   const {metadata,data}=await files.readFile(path);
   if(metadata.mime!=='application/json'||!metadata.revision)throw Error('记录格式异常');
   const value=JSON.parse(await data.text());
   if(value.session!==id||value.agent!==agent||!Array.isArray(value.items)||
      !value.items.every(r=>r.id&&typeof r.text==='string'&&belongs(id,r.source)&&r.before&&r.after&&r.digest))
     throw Error('记录与会话不一致');
   return {items:value.items,revision:metadata.revision};
 }catch(e){if(e.status===404)return {items:[]};throw e}
}
export async function appendCommand(files,id,agent,item){
 if(!belongs(id,item.source)||!agent)throw Error('请核对地图与会话关联');
 for(let i=0;i<2;i++){
   const {items,revision}=await readCommands(files,id,agent);
   if(items.some(x=>x.id===item.id))return items;
   const next=[...items,item];
   try{
     await files.writeFile(commandPath(id),JSON.stringify({session:id,agent,items:next}),revision?{ifMatch:revision}:{ifNoneMatch:'*'});
     return next;
   }catch(e){if(e.status!==412||i)throw e}
 }
}
export function commandHistory({ref,watch,session,data,source,files,member,blocked,open,notice,focus}){
 const commands=ref([]),roundIssue=ref(''),savingRound=ref(false),pending=new Map();
 const agent=()=>data.value.agentId;
 let serial=0;
 watch([session,agent],async([id,a])=>{
   const ticket=++serial;
   commands.value=[];roundIssue.value='';savingRound.value=false;
   if(!id||!a||!files)return;
   try{
     await pending.get(id);
     const {items}=await readCommands(files,id,a);
     if(serial===ticket)commands.value=items;
   }catch{if(serial===ticket)roundIssue.value='地图修改记录读取失败，请重新打开会话。'}
 },{immediate:true});
 function recordCommand(id,key,text,frame){
   const a=agent(),ticket=++serial;
   const item={id:crypto.randomUUID(),source:key,time:Date.now(),text};
   savingRound.value=true;
   const task=Promise.resolve(frame).then(async snapshot=>{
     if(!snapshot)throw Error('缺少地图快照');
     await previous;
     const list=await appendCommand(files,id,a,{...item,...snapshot});
     if(serial===ticket){commands.value=list;roundIssue.value=''}
   }).catch(()=>{if(serial===ticket)roundIssue.value='本轮修改未同步，重新打开后可能无法回放。'})
   .finally(()=>{
     if(pending.get(id)===task)pending.delete(id);
     if(serial===ticket)savingRound.value=false;
   });
   const previous=pending.get(id);
   pending.set(id,task);
 }
 async function playCommand(item,before=false,follow=false){
   const id=session.value;
   item=commands.value.find(x=>x.id===item.id&&x.source===item.source);
   if(!id||!item||blocked()||!belongs(id,item.source))return;
   const target=item.source;
   await open(target);
   for(let attempt=0;attempt<100;attempt++){
     if(session.value!==id||source.value!==target||blocked())return;
     const api=member.value?.component;
     try{
       if(await api?.showCommandRound?.(target,before?item.before:item.after,item.digest,before?'修改前 · '+item.text:item.text,follow)){
         if(follow){notice.value='已回到所选轮次，继续提问即可。已保存的地图保持不变。';focus()}
         return;
       }
     }catch{notice.value='当前来源、权限或数据已变化，无法还原这一轮。';return}
     await new Promise(resolve=>setTimeout(resolve,200));
   }
   notice.value='地图尚未加载完成，请稍后重试回放。';
 }
 async function forgetCommands(id){
   await pending.get(id);
   try{await files.remove(commandPath(id))}catch(e){if(e.status!==404)throw e}
 }
 return {commands,roundIssue,savingRound,recordCommand,playCommand,forgetCommands};
}
