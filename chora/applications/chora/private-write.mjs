// Only compensate the exact revision returned by this write.
export async function writePrivate(files,path,entry,prior,verify){
 await verify();
 const text=JSON.stringify(entry);
 const receipt=await files.writeFile(path,text,prior?{ifMatch:prior.revision}:{ifNoneMatch:'*'});
 const revision=receipt?.revision;
 if(!revision)throw Error('未确认写入版本，请刷新后核对');
 try{
   const saved=await files.readFile(path);
   if(revision!==saved.metadata.revision||await saved.data.text()!==text)throw Error('保存版本已变化');
   await verify();
   return {entry,revision};
 }catch(cause){
   try{
     if(prior){
       const previous=JSON.stringify(prior.entry);
       const restored=await files.writeFile(path,previous,{ifMatch:revision});
       const saved=await files.readFile(path);
       if(!restored.revision||saved.metadata.revision!==restored.revision||await saved.data.text()!==previous)
         throw Error('未确认恢复版本');
     }else await files.remove(path,{ifMatch:revision});
   }catch(recovery){
     throw new AggregateError([cause,recovery],'保存复核失败，未确认撤回，请刷新后核对草稿版本');
   }
   throw Error('保存复核失败，已撤回本次写入，请重新打开地图核对权限和来源',{cause});
 }
}
