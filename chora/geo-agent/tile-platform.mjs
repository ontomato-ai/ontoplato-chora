const root='/api/data-query/platform/triggers';
export async function scheduleTiles(api,agentId,ref,layer,time,mode='VectorTile',spec){
 const instruction=spec?'Chora 个人地图例行更新 '+ref.slice(6)+' '+mode+' '+JSON.stringify(spec):'Chora 私有瓦片例行更新 '+ref+' '+layer+' '+mode;
 const values={agentId,instruction},timeZone='Asia/Shanghai';
 const form=await api(root+'/applications/agents/form',{method:'POST',body:{taskId:null,values,changedField:null,timeZone}});
 if(!form.submittable||form.values.agentId!==agentId||form.values.instruction!==instruction)throw Error('任务表单不可提交');
 const body={title:'Chora 私有瓦片 '+ref.slice(6,18)+' '+layer,timeZone,frequency:{kind:'daily',time},notifyEmail:null,
   content:{source:{kind:'schedule'},activation:{kind:'application',id:'agents',formRevision:form.formRevision,values}}};
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([agentId,ref,layer,time,mode,spec]))));
 const uuid=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/,'$1-$2-4$3-8$4-$5');
 const task=await api(root,{method:'POST',body,idempotencyKey:uuid});
 return {task:task.id,revision:task.revision,status:task.status,enabled:task.enabled,time,timeZone};
}

// Recover a lost write acknowledgement only when the stored document is identical.
export async function writeConfirmed(files,path,entry,condition){
 const text=JSON.stringify(entry);
 let receipt;
 try{receipt=await files.writeFile(path,text,condition)}
 catch(error){
   const status=error.status??error.http;
   if(status&&status<500||condition.ifNoneMatch)throw error;
   const saved=await files.readFile(path);
   if(!saved.metadata.revision||await saved.data.text()!==text)throw error;
   return saved.metadata;
 }
 const saved=await files.readFile(path);
 if(!receipt.revision||receipt.revision!==saved.metadata.revision||await saved.data.text()!==text)
   throw Error('保存版本已变化，请刷新后核对');
 return receipt;
}
