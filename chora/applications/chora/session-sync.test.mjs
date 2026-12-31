import test from 'node:test';
import assert from 'node:assert/strict';
import {layoutMarker,pendingLayouts,dropLayout,reconcileSessions} from './session-sync.mjs';
const id='12345678-aaaa-4aaa-8888-123456789000';
const path='chora-analysis-links-v1/'+id+'.json';
function setup(){
 const deleted=[],removed=[];
 const record={session:id,agent:'a',refs:[]};
 const files={
   listFiles:async({prefix})=>({entries:path.startsWith(prefix)?[{type:'file',path}]:[]}),
   readFile:async key=>{
     if(key!==path)throw Object.assign(Error(),{status:404});
     return {metadata:{path,revision:'r1',mime:'application/json'},data:new Blob([JSON.stringify(record)])};
   },
   remove:async(key,condition)=>deleted.push([key,condition])
 };
 const args={agent:'a',files,scan:true,candidates:[],signal:new AbortController().signal,
   readPage:async()=>({rows:[]}),removed:async sid=>removed.push(sid),
   readSession:async()=>{throw Object.assign(Error(),{status:404,code:'NOT_FOUND'})}};
 return {deleted,removed,record,args};
}
test('外部删除后，下次进入从关联文件发现缺失会话，只按原版本清理本人文件',async()=>{
 const {deleted,removed,args}=setup();
 await reconcileSessions(args);
 assert.deepEqual(deleted,[[path,{ifMatch:'r1'}]]);
 assert.deepEqual(removed,[id]);
});
test('分页后存在的会话、目录暂缺但仍可读的会话均保留',async()=>{
 const {deleted,removed,args}=setup();
 await reconcileSessions({...args,readPage:async c=>c?{rows:[{primaryKey:id}]}:{rows:[],cursor:'next'}});
 await reconcileSessions({...args,readSession:async()=>[]});
 assert.deepEqual([deleted,removed],[[],[]]);
});
test('403、无明确错误码的 404、超时、目录异常与取消均不能触发清理',async()=>{
 const {deleted,removed,args}=setup();
 for(const status of [403,404,500,undefined]){
   await assert.rejects(reconcileSessions({...args,readSession:async()=>{throw Object.assign(Error(),{status})}}));
 }
 await assert.rejects(reconcileSessions({...args,signal:AbortSignal.abort()}));
 await assert.rejects(reconcileSessions({...args,readPage:async()=>({rows:[],cursor:'same'})}));
 assert.deepEqual([deleted,removed],[[],[]]);
});
test('文件归属不符或发生并行写入时不覆盖，版本冲突报告失败',async()=>{
 const {deleted,record,args}=setup();
 record.agent='other';
 await reconcileSessions(args);
 record.agent='a';record.session='other';
 await reconcileSessions(args);
 record.session=id;
 args.files.remove=async()=>{throw Object.assign(Error(),{status:412})};
 await assert.rejects(reconcileSessions(args));
 assert.deepEqual(deleted,[]);
});
test('仅有截图目录的外部已删会话也清理，已存在会话保留',async()=>{
 const {args,deleted,removed}=setup();
 const known='01234567-aaaa-4aaa-8888-012345678900';
 const prefix='chora-conversation-images-v1/';
 args.files.listFiles=async({prefix:root,cursor})=>root!==prefix?{entries:[]}:cursor?
   {entries:[{type:'directory',path:prefix+id+'/'}]}:
   {entries:[{type:'directory',path:prefix+known+'/'},{type:'file',path:prefix+'other'}],nextCursor:'2'};
 args.readPage=async()=>({rows:[{primaryKey:known}]});
 await reconcileSessions(args);
 assert.deepEqual(removed,[id]);
 assert.deepEqual(deleted,[[path,{ifMatch:'r1'}],[prefix+id,{recursive:true}]]);
});

test('失联布局按账号、智能体和期限恢复，只带回执且按修订清理',async()=>{
 const task={agent:'a',sid:id,question:'不能写入'};
 const {args,deleted}=setup();
 const files=args.files;
 let file;
 files.writeFile=async(path,text,condition)=>{
  assert.deepEqual(condition,file?{ifMatch:'one'}:{ifNoneMatch:'*'});
  assert.ok(!text.includes(task.question));
  const metadata={path,revision:file?'two':'one'};
  file={metadata,data:new Blob([text])};
  return metadata;
 };
 files.listFiles=async()=>({entries:[{path:file.metadata.path,type:'file'}]});
 files.readFile=async()=>file;
 await layoutMarker(files,task,100);
 task.receipt={runId:'r',messageId:'m'};
 await layoutMarker(files,task,100);
 const read=(agent,time)=>pendingLayouts(files,agent,args.signal,time);
 assert.deepEqual(await read('other',101),[]);
 assert.equal((await read('a',99))[0].expired,false);
 const [pending]=await read('a',100);
 assert.equal(pending.expired,true);
 assert.deepEqual(pending.receipt,task.receipt);
 await dropLayout(files,pending);
 assert.deepEqual(deleted,[[file.metadata.path,{ifMatch:'two'}]]);
});
