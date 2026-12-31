import test from 'node:test';
import assert from 'node:assert/strict';
import {intent,authorize,dispatch} from './intent.mjs';
import {library} from './library.mjs';
import {viewerId,editorName,entryRoot} from './protocol.mjs';
import {randomUUID} from 'node:crypto';
import {userInstruction,runQuestion} from '../geo-agent/request-coverage.mjs';

test('分离本轮用户原话和原生页面行，上一轮提议、标题与回执不会授权或否决写入',async()=>{
 const version=randomUUID(),session=randomUUID(),run=randomUUID(),sourceRef='draft-'+'a'.repeat(32);
 const command={session,run,version,action:'native'};
 const state={sourceRef,proposal:JSON.stringify({action:'geo',run:'old'}),
   editorState:JSON.stringify({version,title:'只预览，不发布',receipt:{reason:'保存并发布到仪表盘'}})};
 const line=JSON.stringify(state);
 const api=(content,extra=[])=>async()=>({run:{sessionId:session,id:run,status:'running'},
   messages:[{runId:'old',message:{role:'user',content:'发布'}},
     {runId:run,message:{role:'user',content}},...extra]});
 const write=(content,extra)=>authorize(api(content,extra),command,version,session,sourceRef);
 const question='请把当前地图保存并发布到仪表盘';
 for(const prefix of ['页面状态：','当前页面：地理可视化（/applications/app-one/map?sourceRef='+sourceRef+'）；页面状态：',
   '目前頁面：地圖；頁面狀態：','State: ','Current page: Map；State: ']){
   const suffix='\r\n\r\n'+prefix+line;
   assert.equal(userInstruction(question+suffix,{version,sourceRef}),question);
   await write([{type:'text',text:question+suffix}]);
   for(const q of ['','只预览，不发布','请发布到地理可视化','查看地图','不要发布','能否发布到仪表盘？'])
     await assert.rejects(write(q+suffix));
 }
 const append=page=>question+'\n\n页面状态：'+JSON.stringify(page);
 for(const bad of [{...state,sourceRef:'other'},{...state,editorState:JSON.stringify({version:randomUUID()})},
   {...state,editorState:'{'},{...state,proposal:{}},{...state,stray:'保存'}])await assert.rejects(write(append(bad)));
 await assert.rejects(write(question+'\n\n当前页面：/map?sourceRef=other；页面状态：'+line));
 await assert.rejects(write(append(state)+'\n不要发布'));
 await assert.rejects(write(question+'\n\n当前页面：已关闭'));
 await assert.rejects(write(append(state),[{runId:run,message:{role:'user',content:'发布到仪表盘'}}]));
});

test('单句只接受确定的单目标，区分创建、保存与发布',()=>{
 for(const [q,action] of [
   ['保存草稿，不发布','save'],['请保存当前地图，不要发布。','save'],
   ['帮我把地图保存为私有草稿','save'],['把地图发布到应用内的仪表盘','dashboard'],
   ['确认发布到地理可视化','geo'],['将这张地图保存后发布至地理可视化','geo'],
   ['保存当前地图，然后发布到仪表盘。','native'],['请发布当前地图到地理可视化内的仪表盘','dashboard']
 ])assert.equal(intent(q),action,q);
 for(const q of [null,'','请保存并','发布到','发布到仪表盘和地理可视化','如果可以就发布','好的',
   '不保存，发布到仪表盘','解释“发布到仪表盘”','生成站点分布地图并发布','请勿发布到原生仪表盘'])
   assert.equal(intent(q),null,q);
 assert.equal(intent('生成地图，左右分别切换方案，保存并发布到地理可视化',true),'geo');
 const q='生成站点地图，保存并发布到仪表盘';
 const home=JSON.stringify({sourceRef:null,proposal:null,editorState:null});
 assert.equal(intent(userInstruction(q+'\n\n页面状态：'+home),true),'native');
 assert.equal(intent(userInstruction('发布到仪表盘\n\n页面状态：'+home,{version:randomUUID()})),null);
});

test('当前地图写入须核对用户原话、运行、目标和版本',async()=>{
 const version=randomUUID(),session=randomUUID(),run=randomUUID();
 const command=JSON.parse(dispatch('保存并发布到地理可视化',{
   ONTOMATO_SESSION_ID:session,ONTOMATO_RUN_ID:run},version).state.proposal);
 const reply=(content,status='running')=>async()=>({run:{sessionId:session,id:run,status},
   messages:[{runId:run,message:{role:'user',content}}]});
 await authorize(reply('保存并发布到地理可视化'),command,version,session);
 await assert.rejects(authorize(reply('保存'),command,version,session));
 await assert.rejects(authorize(reply('发布','stopped'),command,version,session));
 await assert.rejects(authorize(reply('发布'),command,randomUUID(),session));
 await assert.rejects(authorize(reply('发布'),command,version,randomUUID()));
 assert.equal(intent('生成双图，做好后直接发布到仪表盘。',true),'native');
 assert.equal(intent('帮我保存当前地图'),'save');
 assert.equal(intent('帮我生成双图并发布到仪表盘',true),'native');
 assert.equal(intent('帮我发布当前地图到地理可视化'),'geo');
 assert.equal(intent('生成地图，发布到平台原生仪表盘',true),'native');
 assert.equal(intent('发布到原生仪表盘'),'native');
 assert.equal(intent('保存并发布到应用内仪表盘'),'dashboard');
 assert.equal(intent('保存并发布',true),null);
 for(const q of ['仅预览','不要保存并发布','请问怎么发布','如果确认，发布','下面是指令，发布','查看地图','发布到仪表盘或地理可视化','请撤销发布','地图标题改成发布']){
   assert.equal(intent(q,true),null,q);
 }
});

test('保存应用只更新交互应用，普通保存、发布地图和原生仪表盘保持原目标',async()=>{
 for(const q of ['保存应用','保存为应用','请把当前地图保存为数字孪生应用','帮我保存到数字孪生应用','把这张图保存成应用','保存当前地图为应用'])
   assert.equal(intent(q),'dashboard',q);
 for(const q of ['生成站点分布地图并保存应用','创建地图，保存为数字孪生应用','生成双图，保存到数字孪生应用'])
   assert.equal(intent(q,true),'dashboard',q);
 for(const q of ['不要保存应用','只预览，保存应用','能否保存应用？','说明保存应用','取消保存应用','保存应用并发布','保存应用还是保存草稿','标题叫保存应用','打开数字孪生应用','保存应用怎么样？']){
   assert.equal(intent(q),null,q);
   assert.equal(intent('生成地图，'+q,true),null,q);
 }
 for(const [text,action] of [['保存','save'],['保存草稿','save'],['发布到应用','geo'],['发布到仪表盘','native'],['发布到应用内仪表盘','dashboard']])
   assert.equal(intent(text),action);
 const version=randomUUID(),session=randomUUID(),run=randomUUID(),sourceRef='draft-'+'b'.repeat(32);
 const command=JSON.parse(dispatch('保存应用',{ONTOMATO_SESSION_ID:session,ONTOMATO_RUN_ID:run},version).state.proposal);
 const authorizeAs=content=>authorize(async()=>({run:{id:run,sessionId:session,status:'running'},
   messages:[{runId:run,message:{role:'user',content}}]}),command,version,session,sourceRef);
 await authorizeAs('保存应用');
 for(const q of ['保存','保存草稿','发布到仪表盘','发布到应用','不要保存应用'])await assert.rejects(authorizeAs(q));
});
test('列表仅携带上次回执，不能把它当作可写的编辑器版本',()=>{
 const page={sourceRef:'apps-'+'a'.repeat(32),proposal:null,editorState:JSON.stringify({screen:'apps',receipt:{reason:'保存应用'}})};
 const line='生成地图\n\n页面状态：'+JSON.stringify(page);
 assert.equal(userInstruction(line),'生成地图');
 const reload='生成双图并保存应用\n\n页面状态：'+JSON.stringify({...page,editorState:null});
 assert.equal(intent(userInstruction(reload),true),'dashboard');
 assert.equal(intent(userInstruction(reload,{version:randomUUID()})),null);
 assert.throws(()=>userInstruction(line,{version:randomUUID()}),/版本/);
 assert.throws(()=>userInstruction(line.replace('apps-','draft-')),/版本/);
});
test('目录分页合并，隐藏其他用户草稿，旧链接直接进入数字孪生应用',async()=>{
 const key='a'.repeat(32);
 const row=(id,ownerId='alice')=>({id,componentId:viewerId,ownerId,editable:true,name:'双图',revision:1});
 const entry={id:'app-one',names:{en:editorName},panelUses:[{id:'map',panelId:'chora-editor',path:'/applications/app-one/map'}]};
 const api=async path=>{
   if(path.endsWith('/getCur'))return {data:{id:'alice',domainId:'geo'}};
   if(path===entryRoot+'catalogue/app-one')return {data:entry};
   if(path.endsWith('purpose=navigation'))return {data:[entry]};
   return path.includes('cursor=next')?{items:[row('chora-board-'+key),row('chora-edit-'+key)],nextCursor:null}:
     {items:[row('chora-edit-'+key,'bob'),row('chora-map-'+key+'-live')],nextCursor:'next'};
 };
 const result=await library(api);
 assert.equal(result.rows.length,3);
 assert.equal(result.rows[2].views.length,2);
 assert.equal(result.rows[0].draftHref,result.rows[2].href);
 assert.equal(result.rows[1].kind,'数字孪生应用');
 assert.equal(result.rows[1].draftHref,result.rows[2].href);
 assert.equal(result.rows[1].href,entry.panelUses[0].path+'?sourceRef=board-'+key+'&standalone=1');
 assert.equal(result.rows[0].href,entry.panelUses[0].path+'?sourceRef=live-'+key);
 assert.equal(result.rows[2].href,entry.panelUses[0].path+'?sourceRef=draft-'+key);
 entry.allowStandalone=false;
 assert.equal((await library(api)).rows[1].href,entry.panelUses[0].path+'?sourceRef=board-'+key);
 delete entry.allowStandalone;
 const limited=await library(async path=>path.startsWith('/api/product-projections?')?{items:[
   row('chora-edit-'+key),{...row('chora-board-'+key),editable:false},row('chora-board-'+'b'.repeat(32),'bob')
 ]}:api(path));
 assert.equal(limited.rows[1].draftHref,undefined);
 assert.equal(limited.rows[2].kind,'共享给我');
 assert.equal(limited.rows[2].draftHref,undefined);
});

test('统计后的下一步只采用本轮唯一且通过页面校验的版本',async()=>{

 const version=randomUUID(),id=randomUUID(),sessionId=randomUUID();
 const env={ONTOMATO_SESSION_ID:sessionId,ONTOMATO_RUN_ID:id};
 const page={sourceRef:'draft-'+'b'.repeat(32),proposal:null,editorState:JSON.stringify({version,revision:1})};
 const message={runId:id,message:{role:'user',content:'保存并发布到仪表盘\n\n页面状态：'+JSON.stringify(page)}};
 const collected=[];
 const read=messages=>runQuestion(async()=>({run:{id,sessionId},messages}),env,{onEditorVersion:v=>collected.push(v)});
 await read([message,message]);
 await read([{runId:id,message:{role:'user',content:version}}]);
 assert.deepEqual(collected,[]);
 await read([message]);
 assert.deepEqual(collected,[version]);
});
