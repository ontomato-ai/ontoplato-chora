import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {saveRound,roundIndex,restoreRounds,replayRound,removeRounds} from './snapshot-store.mjs';
const session=randomUUID(),agent='owner';
const rows=Array.from({length:1300},(_,id)=>({id,name:'站点'+id,value:id}));
const frame={ref:'live-'+'1'.repeat(32),schema:1,revision:3,filters:[],maps:[],
 dataset:{version:1,sources:[{id:'a',rows},{id:'b',rows:rows.slice(40)}],layers:[]},
 proof:[{groups:[rows,[],[]]}],objects:{sides:[rows]}};
function storage(){
 const db=new Map();
 let rev=0,writes=0;
 return {db,count:()=>writes,
   async listFiles({prefix}){return {entries:[...db.keys()].filter(p=>p.startsWith(prefix)).map(path=>({type:'file',path}))}},
   async readFile(path){if(!db.has(path))throw Object.assign(Error(),{status:404});return db.get(path)},
   async writeFile(path,value,condition){
     if(condition.ifMatch!==db.get(path)?.metadata.revision)throw Object.assign(Error(),{status:412});
     const data=new Blob([value]);
     if(path.endsWith('.json'))assert.ok(data.size<2*1024*1024);
     else {assert.ok(data.size<2*1024*1024);writes++}
     db.set(path,{metadata:{revision:String(++rev)},data});
   },
   async remove(path,{recursive}){assert.ok(recursive);for(const p of db.keys())if(p.startsWith(path+'/'))db.delete(p)}
 };
}
async function replay(files,id=session){
 const index=await roundIndex(files,id,agent);
 const views=await restoreRounds(files,id,agent,index);
 return replayRound(files,id,agent,views.at(-1));
}
test('重复 260 轮不重写数据，分页索引，单行修改只增加一块及新描述',async()=>{
 const files=storage();
 await saveRound(files,session,agent,frame,randomUUID());
 const writes=files.count();
 for(let i=1;i<260;i++)await saveRound(files,session,agent,frame,randomUUID());
 assert.equal(files.count(),writes);
 assert.equal((await roundIndex(files,session,agent)).length,260);
 assert.equal([...files.db.keys()].filter(p=>p.endsWith('.json')).length,3);
 const next={...frame,dataset:structuredClone(frame.dataset)};
 next.dataset.sources[0].rows[4].value=-1;
 await saveRound(files,session,agent,next,randomUUID());
 assert.equal(files.count(),writes+2);
 assert.deepEqual((await replay(files)).dataset,next.dataset);
 const [one]=await restoreRounds(files,session,agent,await roundIndex(files,session,agent));
 assert.deepEqual((await replayRound(files,session,agent,one)).dataset,frame.dataset);
});
test('超过 2 MiB 的单行和中文可跨块还原，跨会话清理隔离，拒绝损坏块',async()=>{
 const files=storage(),other=randomUUID();
 const large={...frame,dataset:{...frame.dataset,sources:[{id:'a',rows:[{id:1,text:'经纬度'.repeat(400000)}]}]}};
 await saveRound(files,session,agent,large,randomUUID());
 await saveRound(files,other,agent,frame,randomUUID());
 assert.deepEqual((await replay(files)).dataset,large.dataset);
 assert.deepEqual(await roundIndex(files,session,'another'),[]);
 await removeRounds(files,session,agent);
 assert.ok([...files.db.keys()].every(k=>k.includes(other)));
 assert.deepEqual((await replay(files,other)).proof,frame.proof);
 for(const [key,record] of files.db)if(key.endsWith('.bin'))record.data=new Blob([new Uint8Array([0,1])]);
 await assert.rejects(()=>replay(files,other),/校验/);
});
test('并发条件写不丢轮次，失败不创建索引，重试复用成功的块',async()=>{
 const files=storage(),write=files.writeFile;
 files.writeFile=async(path,...args)=>{
   if(path.endsWith('.json'))throw Object.assign(Error(),{status:413});
   return write(path,...args);
 };
 await assert.rejects(()=>saveRound(files,session,agent,frame,randomUUID()),{status:413});
 assert.deepEqual(await roundIndex(files,session,agent),[]);
 files.writeFile=write;
 const before=files.count();
 await Promise.all([0,1].map(()=>saveRound(files,session,agent,frame,randomUUID())));
 assert.equal(files.count(),before);
 assert.equal((await roundIndex(files,session,agent)).length,2);
});
test('授权轮询复用原轮次，相同内容不重复读取，移除授权后不保留',async()=>{
 const files=storage();
 await saveRound(files,session,agent,frame,randomUUID());
 const index=await roundIndex(files,session,agent);
 const previous=await restoreRounds(files,session,agent,index);
 const original=files.readFile;
 let calls=0;
 files.readFile=path=>{calls++;return original(path)};
 const fresh=await restoreRounds(files,session,agent,index,previous);
 assert.equal(calls,0);
 assert.equal(fresh[0].proof,previous[0].proof);
 assert.deepEqual(await restoreRounds(files,session,agent,[],previous),[]);
 await assert.rejects(()=>replayRound(files,randomUUID(),agent,fresh[0]),/此会话/);
});

test('多片快照共享前缀只读一次，下一次回放独立校验',async()=>{
 const files=storage(),text='a'.repeat(1024*1024+100);
 const sources=['a','b'].map(id=>({id,rows:[{text,id}]}));
 await saveRound(files,session,agent,{...frame,dataset:{...frame.dataset,sources}},randomUUID());
 const index=await roundIndex(files,session,agent);
 const [view]=await restoreRounds(files,session,agent,index);
 const paths=new Set(),original=files.readFile;
 let count=0;
 files.readFile=path=>{paths.add(path);count++;return original(path)};
 for(let i=1;i<=2;i++){
   const result=await replayRound(files,session,agent,view);
   assert.deepEqual(result.dataset.sources,sources);
   assert.equal(paths.size,3);assert.equal(count,3*i);
 }
});
