import assert from 'node:assert/strict';
import test from 'node:test';
import {installedIds} from './installation.mjs';
import {grantsFor} from './sharing.mjs';
import {mapAccess} from './access.mjs';
import {editorLocation} from '../../portable/protocol.mjs';
import {observedRef} from './history-reader.mjs';
const app='app-example',panel=app+'-panel-7',path='/applications/'+app+'/workbench',pageKey=app+':workbench';
const use={id:'workbench',panelId:panel,path,pageKey};
const manifest=()=>({
 components:{'published-map':'domain-package:chora-editor:ChoraPublishedMap'},
 members:Object.fromEntries(['map','chat','history','historyReader'].map((k,i)=>[k,{target:{projectionId:app+'-projection-'+(9-i)}}]))
});
test('重装不按投影编号猜测角色，使用当前面板登记',async()=>{
 const m=manifest(),ids=installedIds(app,panel,m);
 const grant=grantsFor(app,'a'.repeat(36),'b'.repeat(32),true,ids);
 assert.deepEqual(grant.panelGrants,{[panel]:'use'});
 assert.equal(grant.projectionGrants[app+'-projection-7'],'use');
 assert.equal(grant.projectionGrants[ids.historyReader],undefined);
 const locate=u=>editorLocation(async()=>({data:{id:app,panelUses:[u]}}),false,app);
 assert.equal((await locate(use)).panel,panel);
 for(const patch of [{panelId:'app-else-panel-7'},{pageKey:'app-else:workbench'},{path:path+'/other'},{panelId:app+'-panel-0'}])
   await assert.rejects(locate({...use,...patch}),/入口不匹配/);
 m.members.map=m.members.chat;
 assert.throws(()=>installedIds(app,panel,m));
 assert.throws(()=>installedIds('app-else',panel,manifest()));
});
test('拒绝错绑的查看器，历史引用同时校验入口、会话和智能体',async()=>{
 const m=manifest();
 m.components['published-map']='domain-package:other:ChoraPublishedMap';
 assert.throws(()=>installedIds(app,panel,m));
 await assert.rejects(mapAccess(()=>assert.fail('禁止发起读取'),'live-'+'a'.repeat(32),m.components),/查看器/);
 const state={sessionId:'s',agentId:'a',sourceRef:'live-'+'a'.repeat(32)};
 function read(key,s='s',a='a'){
  const target={kind:'page',pageKey:key,state,url:path};
  return observedRef({role:'toolResult',toolName:'observe_display',content:JSON.stringify({
   status:'observed',reason:'current_display',current:{known:true,target}})},s,a,[path]);
 }
 assert.equal(read(pageKey),state.sourceRef);
 assert.equal(read('app-else:workbench'),null);
 assert.equal(read(pageKey,'other'),null);
 assert.equal(read(pageKey,'s','other'),null);
});
test('正式地图投影须属于本应用且不能复用工作区成员',()=>{
 const m=manifest();
 m.members.publishedMap={target:{projectionId:app+'-projection-10'}};
 assert.throws(()=>installedIds(app,panel,m));
 delete m.components;
 assert.equal(installedIds(app,panel,m).panel,panel);
 for(const id of [m.members.chat.target.projectionId,'app-other-projection-1',undefined]){
   m.members.publishedMap.target.projectionId=id;
   assert.throws(()=>installedIds(app,panel,m));
 }
});
test('重定位的会话地图只随分析授权，拒绝重复或跨应用目标',()=>{
 const m=manifest(),slot=app+'-projection-12';
 m.members.conversationMap={target:{projectionId:slot}};
 const ids=installedIds(app,panel,m);
 const grant=analysis=>grantsFor(app,'a'.repeat(36),'b'.repeat(32),analysis,ids);
 assert.equal(grant(true).projectionGrants[slot],'use');
 assert.equal(grant(false).projectionGrants[slot],undefined);
 for(const id of [ids.historyReader,ids.chat,'app-unrelated-projection-1',undefined]){
   m.members.conversationMap.target.projectionId=id;
   assert.throws(()=>installedIds(app,panel,m),/会话地图/);
 }
});
test('源码安装沿用固定会话投影，不能将无关对象作为会话地图授权',()=>{
 const m=manifest();
 for(const [name,slot] of Object.entries({map:'map',history:'history',chat:'chat',conversationMap:'conversation-map'}))
   m.members[name]={target:{projectionId:'chora-workspace-'+slot}};
 m.members.historyReader={target:{projectionId:'chora-history-reader'}};
 assert.equal(installedIds(app,'chora-spatial-workbench',m).conversationMap,'chora-workspace-conversation-map');
 m.members.conversationMap=m.members.chat;
 assert.throws(()=>installedIds(app,'chora-spatial-workbench',m),/会话地图/);
});
