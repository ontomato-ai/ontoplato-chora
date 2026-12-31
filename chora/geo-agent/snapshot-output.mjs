import {link,mkdtemp,open,rm,unlink} from 'node:fs/promises';
import {dirname,join} from 'node:path';

// Stage encrypted data outside outputs. Hard links create destinations exclusively.
export async function writeSnapshotBatch(entries,verify){
 if(!entries.length)return;
 await verify();
 const dir=await mkdtemp(join(dirname(dirname(entries[0].path)),'.chora-stage-'));
 const created=[];
 try{
   for(const [i,{bytes}] of entries.entries()){
     const handle=await open(join(dir,String(i)),'wx',0o600);
     try{await handle.writeFile(bytes)}finally{await handle.close()}
   }
   await verify();
   for(const [i,{path}] of entries.entries()){
     await link(join(dir,String(i)),path);
     created.push(path);
   }
   await verify();
 }catch(error){
   const results=await Promise.allSettled(created.map(path=>unlink(path)));
   if(results.some(r=>r.status==='rejected'))throw new Error('快照撤回失败，请检查本次任务输出',{cause:error});
   throw error;
 }finally{await rm(dir,{recursive:true,force:true})}
}
