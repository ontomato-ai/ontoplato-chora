import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedApplicationOrigin,applicationOrigin,indexApplications,analysisThread} from './application-origin.mjs';
import {continuationLink} from './session-sync.mjs';
import {resourceKey} from '../../portable/protocol.mjs';
const origin='12345678-aaaa-4aaa-8888-123456789000',agent='a';
const other=origin.replace('123','633'),target=origin.replace('123','721');
const actor={id:'1',domainId:'2'},signal=new AbortController().signal;
const refs=['a','b'].map(c=>[origin,target,'12345678-abc',c.repeat(64)].join('.'));
const keys=await Promise.all(refs.map(ref=>resourceKey(ref,actor)));
const absent=()=>Object.assign(Error('missing'),{status:404,code:'NOT_FOUND'});
function store(){
 const db=new Map();
 return {
  async listFiles({prefix}){return {entries:[...db.keys()].filter(path=>path.startsWith(prefix)).map(path=>({path,type:'file'}))}},
  async readFile(path){
   if(!db.has(path))throw absent();
   return {metadata:{path,mime:'application/json',revision:'v'},data:new Blob([db.get(path)])};
  },
  async writeFile(path,value,opt){
   if(opt?.ifNoneMatch&&db.has(path))throw Object.assign(Error(),{status:412});
   db.set(path,value);
  },
  async remove(path,opt){assert.equal(opt.ifMatch,'v');db.delete(path)}
 };
}
test('同源附件生成的不同应用与发布版共享分析，跨账号、域和智能体不串用',async()=>{
 const files=store();
 await indexApplications(files,actor,origin,agent,[...refs,refs[0].replace(origin,other)],signal);
 for(const key of keys)for(const type of ['board','live','draft']){
   assert.equal(await applicationOrigin(files,actor,type+'-'+key,agent,signal),origin);
 }
 const ref='live-'+keys[0];
 for(const owner of [{...actor,id:'3'},{...actor,domainId:'9'}])
   await assert.rejects(applicationOrigin(files,owner,ref,agent,signal));
 await assert.rejects(applicationOrigin(files,actor,ref,'wrong',signal));
 assert.equal(await applicationOrigin(files,actor,'board-'+'0'.repeat(32),agent,signal),null);
});
test('搭建记录的多份草稿可归属，歧义不合并',async()=>{
 const files=store();
 const write=id=>files.writeFile('chora-first-map-v1/'+id+'.json',JSON.stringify({session:id,agent,version:1,question:'制图',draft:'draft-'+keys[0],legacyDrafts:['draft-'+keys[1]],choices:[]}));
 await write(origin);
 for(const key of keys)assert.equal(await applicationOrigin(files,actor,'board-'+key,agent,signal),origin);
 await write(other);
 await assert.rejects(applicationOrigin(files,actor,'live-'+keys[0],agent,signal),/不唯一/);
});
test('再次回到原记录复用续问，智能分析使用不同编号，禁止失败时新建或写入原记录',async()=>{
 const files=store();
 let calls=0;
 const open=(verify=async()=>{})=>continuationLink(files,origin,agent,verify,async()=>{calls++;return target});
 assert.equal(await open(),target);
 assert.equal(await open(),target);
 await assert.rejects(open(async()=>{throw Error('timeout')}));
 const api=async()=>({session:{id:other,agentId:agent}});
 const chat=create=>analysisThread(files,api,origin,agent,signal,create);
 assert.equal(await chat(),null);
 assert.equal(await chat(async()=>other),other);
 assert.equal(await chat(assert.fail),other);
 assert.equal(calls,1);
 await assert.rejects(analysisThread(files,api,origin,'b',signal,assert.fail));
 await assert.rejects(continuationLink(store(),origin,agent,assert.fail,async()=>origin));
 await assert.rejects(analysisThread(store(),api,origin,agent,signal,async()=>origin));
 assert.equal(await analysisThread(files,async()=>{throw absent()},origin,agent,signal),null);
});

test('跨应用提问只显示用户原句，当前地图快照和统计依据仍归为智能分析',async()=>{
 const {frameMessage,historyPrompt}=await import('./result.mjs');
 const ask='当前地图主题？';
 const snapshot=ask+'\n\n【Chora 会话视图 v1】\n{"title":"当前应用"}\n【视图结束】';
 for(const suffix of ['','\n\n【Chora 点图统计 v1】\n统计依据\n【统计结束】']){
   const text=frameMessage(snapshot+suffix,target);
   assert.equal(historyPrompt(text).label,ask);
   const {sessionPurpose}=await import('./history-reader.mjs');
   const result=await sessionPurpose(async()=>({session:{id:other,agentId:agent},messages:[
     {runId:target,message:{role:'user',content:text}}
   ]}),other,agent,signal);
   assert.equal(result.group,'analysis');
 }
});

test('没有可选来源和分析索引时不探测不存在的文件，目录失败不降级为空',async()=>{
 const files=store();
 let reads=0;
 files.readFile=async()=>{reads++;throw absent()};
 assert.equal(await applicationOrigin(files,actor,'live-'+keys[0],agent,signal),null);
 assert.equal(await analysisThread(files,null,origin,agent,signal),null);
 assert.equal(reads,0);
 files.listFiles=async()=>{throw Object.assign(Error('拒绝访问'),{status:403})};
 await assert.rejects(applicationOrigin(files,actor,'live-'+keys[0],agent,signal),{status:403});
});

test('仅来源会话明确不存在时回到当前地图，保留索引，恢复后仍能核验',async()=>{
 const files=store();
 await indexApplications(files,actor,origin,agent,refs,signal);
 for(const ref of ['live-'+keys[0],'board-'+keys[1]]){
   const resolve=api=>verifiedApplicationOrigin(files,api,actor,ref,agent,signal);
   assert.equal(await resolve(async path=>{
     assert.equal(path,'/api/assistant/sessions/'+origin);
     throw absent();
   }),null);
   assert.equal(await resolve(async()=>({session:{id:origin,agentId:agent}})),origin);
 }
});

test('来源权限、临时错误、异常响应和归属冲突不能降级为单图分析',async()=>{
 const files=store();
 await indexApplications(files,actor,origin,agent,refs,signal);
 const resolve=api=>verifiedApplicationOrigin(files,api,actor,'live-'+keys[0],agent,signal);
 for(const status of [401,403,404,429,500,504]){
   const error=Object.assign(Error(),{status,code:status===404?'OTHER':'NOT_FOUND'});
   await assert.rejects(resolve(async()=>{throw error}),e=>e===error);
 }
 for(const session of [null,{id:other,agentId:agent},{id:origin,agentId:'wrong'}])
   await assert.rejects(resolve(async()=>({session})),/无法核实来源记录/);
 const stop=new AbortController();
 await assert.rejects(verifiedApplicationOrigin(files,async()=>{
   stop.abort();throw absent();
 },actor,'live-'+keys[0],agent,stop.signal),{name:'AbortError'});
});
