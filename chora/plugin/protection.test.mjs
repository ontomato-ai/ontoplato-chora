import test from 'node:test';
import assert from 'node:assert/strict';
import {protect,absentJournal} from './protection.mjs';
import {domainViewer} from '../portable/viewer-id.mjs';
import {definitions} from '../geo-agent/agent-path.mjs';

function fixture(){
 const state={version:1,history:'private edit',message:'private message',role:'viewer',field:'name',agent:true};
 const journal={appId:'app-test',agentId:'agent',before:{domainId:'test'}};
 const id='chora-edit-'+'a'.repeat(32);
 const api=async(path,options)=>{
   const {pathname,searchParams:q}=new URL(path,'https://example.org');
   if(path===definitions+'/agent')return {id:'agent',enabled:state.agent};
   if(pathname==='/api/product-projections'){
     if(q.get('componentId')!==domainViewer)return {items:[]};
     if(!q.has('cursor')||state.loop)return {items:[],nextCursor:'more'};
     return {items:[{id,revision:state.version}]};
   }
   if(pathname.endsWith('/'+id))return {projection:{id,domainId:'test',componentId:domainViewer,revision:state.version}};
   if(pathname.startsWith('/api/application-files/')){
     if(state.missing)throw Object.assign(Error('history unavailable'),{status:404});
     return {path:'chora-edit-history-v1/'+id+'.json',items:[state.history]};
   }
   if(pathname==='/api/assistant/sessions')return {sessions:[{id:'s'}]};
   if(pathname.endsWith('/sessions/s'))return {session:{id:'s',agentId:'agent'},messages:[state.message],pendingQuestions:[]};
   assert.equal(options.method,'POST');
   if(path.endsWith('/getPostInfoPage'))return {data:{totalPages:1,data:[{id:'p',postDesc:'地理 Chora 共享专用 · app-test'}]}};
   if(path.endsWith('/usage'))return {data:{roles:[{id:state.role}],roleCount:1,userCount:1}};
   if(path.endsWith('/getRoleUsers'))return {data:[{userId:'private user'}]};
   if(path.endsWith('/objects'))return {data:[{verb:'USE'}]};
   if(path.endsWith('/getEffectivePermissions'))return {data:{effectiveRoles:[],objectGrants:[],effectiveDataPermission:{field:state.field}}};
   assert.fail('unexpected request');
 };
 return {api,journal,state};
}
const progress=()=>{};
for(const [field,value,label] of [['version',2,'地图'],['history','changed','编辑历史'],['message','changed','会话'],
 ['role','another','共享授权'],['field','salary','共享授权'],['agent',false,'智能体']]){
 test('阻止数据漂移及基线重置 '+field,async()=>{
   const {api,journal,state}=fixture();
   const verify=await protect(api,journal,false,progress);
   const saved=JSON.stringify(journal);
   assert(!saved.includes('private'));
   assert.equal(journal.proof.projections,1);
   await verify();
   state[field]=value;
   await assert.rejects(verify(),new RegExp(label));
   await assert.rejects(protect(api,JSON.parse(saved),true,progress),new RegExp(label));
   assert.equal(JSON.stringify(journal),saved);
 });
}
test('缺少续作基线、游标重复或历史不可读均阻断',async()=>{
 const {api,journal,state}=fixture();
 await assert.rejects(protect(api,journal,true,progress),/缺少保护基线/);
 state.loop=true;
 await assert.rejects(protect(api,journal,false,progress),/分页异常/);
 state.loop=false;
 state.missing=true;
 await assert.rejects(protect(api,journal,false,progress),{status:404});
 assert.equal(journal.proof,undefined);
});
test('只有独立核实不存在的日志可以建立缺失基线，后续新增必须被发现',async()=>{
 const {api,journal,state}=fixture();
 const read=(path,options)=>path.startsWith('/api/application-files/')&&!state.created?
   Promise.reject(Object.assign(Error('missing'),{status:404,code:'FILE_NOT_FOUND'})):api(path,options);
 journal.verifyAbsentJournal=()=>false;
 await assert.rejects(protect(read,journal,false,progress),{status:404});
 journal.verifyAbsentJournal=(app,path)=>app===journal.appId&&path.startsWith('chora-edit-history-v1/');
 const verify=await protect(read,journal,false,progress);
 await verify();
 state.created=true;
 await assert.rejects(verify(),/编辑历史/);
});
test('独立目录复核扫描到末页，文件存在、游标循环或缺少分页状态均不可确认缺失',async()=>{
 const path='chora-edit-history-v1/chora-edit-'+'1'.repeat(32)+'.json';
 const first={entries:[],nextCursor:'page2'};
 const check=page=>absentJournal(async url=>url.includes('cursor=page2')?page:first,'app-test',path);
 assert.equal(await check({entries:[],nextCursor:null}),true);
 assert.equal(await check({entries:[{type:'file',path}],nextCursor:null}),false);
 await assert.rejects(check(first),/分页/);
 await assert.rejects(check({entries:[]}),/分页/);
});
