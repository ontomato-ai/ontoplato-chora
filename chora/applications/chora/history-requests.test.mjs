import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historyRequests} from './history-requests.mjs';
import {build} from './build.mjs';
import {historyPackage} from './history-package.mjs';

test('只共享同一工作台同时读取的会话，取消单个调用不影响另一个，完成后重新请求',async()=>{
 const life=new AbortController(),one=new AbortController(),two=new AbortController();
 const path='/api/assistant/sessions/abc';
 let calls=0;
 const get=historyRequests(async()=>++calls,life.signal);
 const a=get(one.signal)(path),b=get(two.signal)(path);
 one.abort();
 await assert.rejects(a,{name:'AbortError'});
 assert.equal(await b,1);
 assert.equal(await get(two.signal)(path),2);
 assert.deepEqual(await Promise.all(['a','b'].map(id=>get(two.signal)(path+id))),[3,4]);
});
test('分析记录从独立私有组件启动，保留原图预览和编辑器',async()=>{
 const files=await build({appId:'app-test',agentId:'a'.repeat(36)});
 const json=path=>JSON.parse(files.find(f=>f.path.endsWith(path)).content);
 const members=json('/panel.json').manifest.members;
 const item=json('/'+members.historyReader.target.projectionId+'.json');
 assert.equal(item.componentId,historyPackage.componentId);
 assert.equal(item.visibility,'private');
 assert.notEqual(members.historyReader.target.projectionId,members.conversationMap.target.projectionId);
 assert.ok(members.map);
});

import {analysisWork,sessionPurpose} from './history-reader.mjs';
import {analysisPath} from './result.mjs';

test('一次恢复共用会话分页和来源文件，草稿轮次核实后分类，下一次授权复核重新读取',async()=>{
 const id='12345678-aaaa-4aaa-aaaa-123456789000',agent='geo',ref='live-'+'a'.repeat(32);
 const {signal}=new AbortController();
 let gets=0,reads=0,lists=0;
 const api=historyRequests(async path=>{
   gets++;
   return {session:{id,agentId:agent},messages:[{runId:'r',message:{role:'user',content:'查看情况'}}],
     page:path.includes('?')?{}:{olderCursor:'old'}};
 },signal)(signal);
 const files={
   async listFiles({prefix}){
     if(!analysisPath(id).startsWith(prefix))return {entries:[]};
     lists++;return {entries:[{type:'file',path:analysisPath(id)}]};
   },
   async readFile(){
     reads++;
     return {metadata:{revision:1},data:new Blob([JSON.stringify({session:id,agent,refs:[ref],frames:[{run:'r'}]})])};
   }
 };
 for(let round=1;round<=2;round++){
   const work=analysisWork(api,files,id,agent,[],signal,new Map());
   const purpose=await sessionPurpose(api,id,agent,signal,[],Promise.resolve(['r']));
   assert.equal(purpose.group,'analysis');
   assert.equal(purpose.draftChecked,true);
   assert.deepEqual(await work.refs,{value:[ref]});
   assert.deepEqual(await work.index,{value:[{run:'r'}]});
   assert.deepEqual([gets,lists,reads],[2*round,round,round]);
 }
});
test('来源文件不属于当前会话，两个读取分支都失败，草稿索引失败不能返回主会话',async()=>{
 const {signal}=new AbortController();
 const api=async()=>({session:{id:'s',agentId:'geo'},messages:[]});
 const files={readFile:async()=>({metadata:{revision:1},data:new Blob(['{"session":"other","agent":"geo","refs":[]}'])})};
 const work=analysisWork(api,files,'s','geo',[],signal,new Map());
 for(const part of [work.refs,work.index])assert.match((await part).error.message,/来源/);
 await assert.rejects(sessionPurpose(api,'s','geo',signal,[],Promise.reject(Error('草稿读取失败'))),/草稿读取失败/);
});
test('目录合并两页只增加批量，不放宽会话范围',async()=>{
 const files=await build({appId:'app-test',agentId:'a'.repeat(36)});
 const p=JSON.parse(files.find(f=>f.path.endsWith('workspace-history.json')).content);
 assert.equal(p.config.pageSize,40);
 assert.deepEqual(p.data.rows.params,{limit:{literal:40},agentId:{input:'agentId'},origins:{literal:['user']},workspaceId:{literal:'none'}});
});

test('关联与快照目录并行，按修订复用文件，不复用会话或过期来源',async()=>{
 const id='12345678-aaaa-4aaa-aaaa-123456789000',agent='geo',cache=new Map();
 const {signal}=new AbortController();
 let revision=1,reads=0,pages=0,requests=0,release;
 const held=new Promise(resolve=>{release=resolve});
 const api=async()=>{requests++;return {session:{id,agentId:agent},messages:[]}};
 const files={
   async listFiles({prefix}){
     if(!analysisPath(id).startsWith(prefix)){pages++;return {entries:[]}}
     return {entries:revision?[{type:'file',path:analysisPath(id),revision}]:[]};
   },
   async readFile(){
     reads++;await held;
     return {metadata:{revision},data:new Blob([JSON.stringify({session:id,agent,refs:['live-'+String(revision).repeat(32)]})])};
   }
 };
 const start=()=>analysisWork(api,files,id,agent,[],signal,cache);
 const work=start();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(pages,1);assert.equal(reads,1);
 release();await work.index;
 assert.deepEqual(await work.refs,{value:['live-'+'1'.repeat(32)]});
 for(const rev of [1,2,0,2]){
   revision=rev;
   const again=start();
   assert.deepEqual(await again.refs,{value:rev?['live-'+String(rev).repeat(32)]:[]});
   assert.deepEqual(await again.index,{value:[]});
 }
 assert.deepEqual([reads,pages,requests],[3,4,5]);
});

import {recoverMaps} from './history-maps.mjs';
test('地图预览仅消费一次已核对的完整会话，内容变化或范围不符必须重新读取',async()=>{
 const session={id:'s',agentId:'geo'},messages=[{runId:'r',message:{role:'user',content:'问题'}}];
 const {signal}=new AbortController();
 let reads=0,filesRead=0;
 const api=async path=>{
   if(path.endsWith('/runs/r'))return {run:{sessionId:'s',id:'r'},messages:[]};
   reads++;return {session,messages};
 };
 const files={listFiles:async()=>{filesRead++;return {entries:[]}}};
 async function create(){
   const work=analysisWork(api,files,'s','geo',[],signal,new Map());
   await Promise.all([work.refs,work.index]);
   return work;
 }
 const work=await create();
 const verified=work.match({session,messages});
 assert.ok(verified);
 assert.equal(work.match({session,messages}),undefined);
 await recoverMaps(api,'s','geo',[],signal,files,undefined,verified);
 assert.deepEqual([reads,filesRead],[1,1]);
 await recoverMaps(api,'s','geo',[],signal,files,undefined,{...verified,agent:'wrong'});
 assert.deepEqual([reads,filesRead],[2,2]);
 for(const h of [{session,messages:[]},{session:{...session,id:'z'},messages},
   {session,messages:[{runId:'r',message:{role:'user',content:'不同'}}]}]){
   assert.equal((await create()).match(h),undefined);
 }
});
