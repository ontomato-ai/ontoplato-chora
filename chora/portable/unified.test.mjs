import test from 'node:test';
import assert from 'node:assert/strict';
import {definitions,hasGeoSkill,isGeoAgent,preparePrompt} from '../geo-agent/identity.mjs';
import {agentName,skillName} from './registration.mjs';
import {editorName,editorLocation,entryRoot} from './protocol.mjs';

const agent={id:'original',applicationId:'agents',name:'地理 Chora',enabled:true,systemPrompt:'before',
 modelSelection:{modelId:'chosen'},delegationTargets:[{agentId:'other',providerId:'workbench'}],
 skills:[{name:'chora-spatial',preload:true,namespace:{domainId:'123',kind:'domain'}},{name:'query'}]};

test('两种空格写法共用一个地理智能体，只识别同域且预加载一次的地理技能',()=>{
 assert.equal(agentName,agent.name);
 assert.equal(skillName,agent.skills[0].name);
 assert(isGeoAgent('地理Chora')&&isGeoAgent('地理 Chora'));
 assert(!isGeoAgent('地理 Chora · 编辑版'));
 assert(hasGeoSkill(agent,'123'));
 assert(!hasGeoSkill(agent,'321'));
 assert(!hasGeoSkill({...agent,skills:[...agent.skills,agent.skills[0]]},'123'));
});
test('原位更新仅改变提示词，保留原编号、平台技能、模型和派活，拒绝配置冲突',async()=>{
 let row=structuredClone(agent),writes=0;
 const api=async(path,opts)=>{
   if(path===definitions+'/validate'){
     assert.equal(opts.body.target.id,agent.id);
     assert.equal(opts.body.form.systemPrompt,'after');
     return null;
   }
   assert.equal(path,definitions+'/'+agent.id);
   if(opts){
     assert.equal(opts.method,'PUT');
     for(const key of ['id','applicationId','skills','publicationAccess'])assert(!Object.hasOwn(opts.body,key));
     row={...row,...opts.body};writes++;
   }
   return structuredClone(row);
 };
 await assert.rejects(preparePrompt(api,agent,'unrelated','after'),/备份不一致/);
 const upgrade=await preparePrompt(api,agent,'before','after');
 row.name='自定义';
 await assert.rejects(upgrade(),/已变化/);assert.equal(writes,0);
 row=structuredClone(agent);
 assert.deepEqual(await upgrade(),{...agent,systemPrompt:'after'});
 assert.equal(writes,1);
});
test('查找编辑器时区分没有入口与拒读、重名和已断开的登记',async()=>{
 const error=status=>{throw Object.assign(Error('unavailable'),{status})};
 assert.equal(await editorLocation(async()=>({data:[]}),true),null);
 const entry={id:'app-1',names:{en:editorName}};
 for(const nav of [()=>error(403),()=>({data:[entry,entry]}),()=>({data:[entry]})]){
   const attempts=[];
   const api=async(path,options)=>{
     attempts.push(options?.method??'GET');
     return path.startsWith(entryRoot+'catalogue/')?error(404):nav();
   };
   await assert.rejects(editorLocation(api,true),/unavailable|唯一定位/);
   assert(attempts.every(m=>m==='GET'));
 }
});
test('工作区只解析自身登记，路径、组件或应用不匹配时拒绝打开',async()=>{
 const app='app-local',path='/applications/'+app+'/workbench';
 const use={id:'workbench',panelId:'chora-spatial-workbench',path};
 const api=async url=>{
   assert.equal(url,entryRoot+'catalogue/'+app);
   return {data:{id:app,panelUses:[use]}};
 };
 assert.equal((await editorLocation(api,false,app)).path,path);
 for(const patch of [{id:'app-other'},{panelUses:[use,use]},{panelUses:[{...use,path:'/map'}]},{panelUses:[{...use,panelId:'other'}]}])
   await assert.rejects(editorLocation(async url=>({data:{...(await api(url)).data,...patch}}),true,app),/入口不匹配/);
});
import {privateMapDefine} from '../geo-agent/private-map.mjs';
test('部署绑定只带目标域、所有者、应用编号，禁止跨域复用',()=>{
 const entry={domain:'one',owner:'42',appId:'app-example',site:'unused'};
 assert.deepEqual(JSON.parse(privateMapDefine(entry,'one').CHORA_PRIVATE_MAP),
   {domainId:'one',ownerId:'42',appId:'app-example'});
 assert.throws(()=>privateMapDefine(entry,'two'));
 assert.throws(()=>privateMapDefine({...entry,owner:''},'one'));
 assert.throws(()=>privateMapDefine({...entry,appId:'app-a/map'},'one'));
});

test('新业务优先核对工作区，兼容登记即使有旧译名也不能生成新链接',async()=>{
 const old={id:'app-old',names:{'zh-CN':'历史地图链接（兼容）',en:editorName}};
 const home={id:'app-home',names:{'zh-CN':'地理 Chora'},allowStandalone:false};
 const path='/applications/app-home/workbench';
 const api=rows=>async url=>{
   if(url.endsWith('?purpose=navigation'))return {data:rows};
   assert.equal(url,entryRoot+'catalogue/'+home.id);
   return {data:{...home,panelUses:[{id:'workbench',path,panelId:'chora-spatial-workbench'}]}};
 };
 const target=await editorLocation(api([old,home]));
 assert.equal(target.path,path);
 assert.equal(target.allowStandalone,false);
 assert.equal(await editorLocation(api([old]),true),null);
 await assert.rejects(editorLocation(api([old,home,home])),/唯一/);
});

test('其他账号不能通过导航名称命中私有部署或兼容入口',async()=>{
 const old={id:'app-old',names:{'zh-CN':'历史地图链接（兼容）',en:editorName}};
 const home={id:'app-home',names:{'zh-CN':'地理 Chora'}};
 const api=async path=>{
   if(path.endsWith('/getCur'))return {data:{domainId:'domain',id:'member'}};
   assert.ok(path.endsWith('?purpose=navigation'));
   return {data:[old,home]};
 };
 const prior=Object.getOwnPropertyDescriptor(globalThis,'CHORA_PRIVATE_MAP');
 try{
   globalThis.CHORA_PRIVATE_MAP={domainId:'domain',ownerId:'owner',appId:home.id};
   assert.equal(await editorLocation(api,true),null);
 }finally{
   if(prior)Object.defineProperty(globalThis,'CHORA_PRIVATE_MAP',prior);
   else delete globalThis.CHORA_PRIVATE_MAP;
 }
});
