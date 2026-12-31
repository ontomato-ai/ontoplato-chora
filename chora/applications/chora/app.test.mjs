import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {cardReference,mapResults,mapLink,cleanEditor,historyRun,selectedLayers,messageMapCandidate,storedMapLinks,snapshotMapLink} from './result.mjs';
import {parseReference} from '../../portable/protocol.mjs';
import {compile} from '@vue/compiler-dom';
import {runInNewContext} from 'node:vm';
import {computed,ref,shallowRef,nextTick,watch,isReadonly} from 'vue';
import {businessQuestion} from '../../portable/business-focus.mjs';

test('打包后的画布助手单独投递方案，过期或错配立即提示并保留地图',async()=>{
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const script=files.find(f=>f.path.endsWith('/panel.mjs')).content.replace(/^import .*;$/gm,'').replace(/^export (?=async function)/gm,'');
 const need='地图尽可能大，关联站点平均PM2.5高于5且PM10低于300';
 const request=businessQuestion({name:'关联站点平均 PM2.5',text:need});
 for(const scenario of ['first-session','existing','cancel-delete','mixed','wrong-message','changed-canvas','no-delivery','timeout']){
   const map='draft-'+'a'.repeat(32),editor={version:'canvas-version',editing:true,title:'北京监测站',selected:{id:'selection',kind:'地图'}};
   const state={sourceRef:map,agentId:'agent',sessionId:scenario==='first-session'?null:'session',editorState:JSON.stringify(editor)};
   const calls=[],patches=[],links=[];
   let assistant,message,page,now=0;
   const dispatched=data=>({decision:'confirm',response:{kind:'dispatched',outcome:{kind:'success',data}}});
   const instance={state:{values:ref(state)},operationIdOf:(_,name)=>name,
     writeOperation:async(name,{call})=>{
       calls.push(name);
       if(name==='createSession')return dispatched({sessionId:'temporary'});
       assert.equal(call.target.primaryKey,'temporary');
       if(name==='remove')return scenario==='cancel-delete'?{decision:'cancel'}:dispatched({sessionId:'temporary'});
       message=call.input.message;
       if(scenario==='no-delivery')return {decision:'cancel'};
       if(scenario==='timeout')now=120001;
       return dispatched({sessionId:'temporary',delivery:{delivery:'run',runId:'run',messageId:'user'}});
     },
     memberContext:async()=>({data:{read:async()=>{
       if(scenario==='changed-canvas')instance.state.values.value.editorState=JSON.stringify({...editor,version:'stale'});
       return {status:'ready',value:{session:{id:'temporary',agentId:'agent'},runs:[{id:'run',status:'stopped',stopReason:'stop',answerMessageId:'answer'}],messages:[
         ...scenario==='mixed'?[{id:'extra',runId:'other',message:{role:'user',content:'另一条消息'}}]:[],
         {id:scenario==='wrong-message'?'other':'user',runId:'run',message:{role:'user',content:message}},
         {id:'answer',runId:'run',message:{role:'assistant',content:'关联站点平均PM2.5，高值，地图优先，清透蓝'}}]}};
     }}}),
     requestStateChange:async patch=>{patches.push(patch);Object.assign(instance.state.values.value,patch);return {ok:true}}
   };
   const noop=()=>{};
   const context={computed,ref,shallowRef,nextTick,watch:noop,onMounted:noop,onBeforeUnmount:noop,defineComponent:x=>x,
     provide:(key,fn)=>{if(key==='chora-map-editor-assistant')assistant=fn},location:{hash:''},performance:{now:()=>now},AbortController,AbortSignal,URL,URLSearchParams,setTimeout,clearTimeout,
     mountPanel:async({setup})=>{page=setup();},appIcon:noop,usePanelOperation:noop,
     usePanelContext:()=>({instance,notify:noop,applicationFiles:{readFile:async()=>{throw Object.assign(Error(),{status:404})},writeFile:async(...entry)=>{
       if(entry[0]!=='chora-layout-temp-v1/temporary.json')return links.push(entry);
       const record=JSON.parse(entry[1]);
       assert.equal(record.session,'temporary');
       assert.equal(record.agent,'agent');
       assert.ok(!entry[1].includes(need));
       return {revision:record.receipt?'r2':'r1'};
     },remove:async(path,condition)=>{
       assert.equal(path,'chora-layout-temp-v1/temporary.json');
       assert.equal(condition.ifMatch,'r2');
     }}})};
   await runInNewContext('(async()=>{'+script+'})()',context);
   page.chat.value={component:{send:()=>assert.fail('方案进入了普通问答')}};
   if(['first-session','existing','cancel-delete','mixed'].includes(scenario)){
     await assistant(request,map,'selection',true);
     assert.deepEqual(calls,scenario==='mixed'?['createSession','send']:['createSession','send','remove']);
     if(['cancel-delete','mixed'].includes(scenario))assert.match(page.notice.value,/未确认删除/);
     assert.equal(JSON.parse(patches.at(-1).proposal).run,'run');
     assert.equal(JSON.parse(patches.at(-1).proposal).batch,true);
     assert.equal(links.length,0);
     assert.equal(patches.length,1);
     assert.equal(page.session.value,scenario==='first-session'?null:'session');
   }else{
     await assert.rejects(assistant(request,map,'selection',true),/未应用|没有收到方案发送凭据/);
     assert.deepEqual(calls,['changed-canvas','timeout'].includes(scenario)?['createSession','send','remove']:['createSession','send']);
     assert.equal(patches.length,0);
     assert.equal(links.length,0);
     assert.ok(page.designProblem.value);
   }
   const stop={prevented:false,stopped:false};
   const form={querySelector:key=>key==='textarea'?{value:message}:null};
   page.intercept({type:'submit',target:{closest:()=>form},preventDefault:()=>stop.prevented=true,stopPropagation:()=>stop.stopped=true});
   assert.deepEqual(stop,{prevented:true,stopped:true});
   assert.match(page.designProblem.value,/助手搭建/);
 }
});

const editorPath='/applications/app-editor/map';
const item={sessionId:'session',runId:'run',seq:2,path:'outputs/geo-a1234567-89a.json',sha256:'e'.repeat(64)};
const event={sessionId:'session',runId:'run',ok:true,artifacts:[item]};
test('only completed maps of this session and run, newest first',()=>{
  const second={...item,seq:4,path:'outputs/geo-a1234567-89b.json'};
  const results=mapResults({...event,artifacts:[item,second]},'session');
  assert.deepEqual(results.map(v=>parseReference(v).path),[second.path,item.path]);
  assert.equal(parseReference(results[0]).sha,item.sha256);
  assert.deepEqual(mapResults(event,'other'),[]);
  assert.deepEqual(mapResults({...event,ok:false},'session'),[]);
  for(const patch of [{seq:-1},{path:'outputs/../geo-a1234567-89a.json'},{sha256:'invalid'},{runId:'prior'},{sessionId:'other'}])
    assert.deepEqual(mapResults({...event,artifacts:[{...item,...patch}]},'session'),[]);
});
test('capture only known internal destinations',()=>{
  const ref=mapResults(event,'session')[0],prefix='#'+editorPath+'?sourceRef=';
  const draft='draft-'+'a'.repeat(32);
  assert.equal(mapLink(prefix+draft,editorPath),draft);
  assert.equal(mapLink(prefix+ref,editorPath,'session'),ref);
  assert.equal(mapLink(prefix+ref,editorPath,'other'),null);
  for(const bad of ['https://example.org/'+prefix+draft,prefix+draft+'&standalone=1',prefix+'bad','#/other?sourceRef='+draft])
    assert.equal(mapLink(bad,editorPath,'session'),null);
});
test('会话内嵌预览只识别本条回复的唯一地图引用',()=>{
  const ref=mapResults(event,'session')[0];
  const check=(text,runId='run')=>messageMapCandidate({sessionId:'session',runId,text},'session',[editorPath]);
  const link=value=>'[打开地图]('+editorPath+'?sourceRef='+value+')';
  assert.deepEqual(check(link(ref)),{ref});
  assert.deepEqual(check('![原始地图](outputs/map-a1234567-89a.html)'),{suffix:'a1234567-89a'});
  for(const text of [link(ref.replace('.run.','.other.')),
    link('live-'+'e'.repeat(32)),link(ref)+' '+link(ref.replace('-89a.','-89b.')),
    '[外部地图](https://example.com'+editorPath+'?sourceRef='+ref+')',
    '[相近文件](outputs/map-a1234567-89a.html?other=1)']){
    assert.equal(check(text),null);
  }
  assert.equal(check(link(ref),'other'),null);
});
test('旧回复段落里的地图入口解析为当前会话内的已存地图目标',()=>{
  const live='live-'+'a'.repeat(32),draft='draft-'+'b'.repeat(32);
  const uri=value=>editorPath+'?sourceRef='+value;
  const link=(value,label='打开地图')=>'['+label+']('+uri(value)+')';
  const text='- '+link(draft,'打开地图草稿')+'：可编辑。\n- '+link(live)+'（第 2 版）';
  const resolve=(text,session='session')=>storedMapLinks({sessionId:'session',runId:'run',text},session,[editorPath]);
  assert.deepEqual(resolve(text),[['打开地图草稿','#'+uri(draft)],['打开地图','#'+uri(live)]]);
  assert.deepEqual(resolve(text,'other'),[]);
  for(const value of [link(live)+' '+link(draft),link(live)+' [打开地图](https://example.com/map)',
    '[打开地图](https://example.com'+uri(live)+')',link(live+'&extra=1'),link(mapResults(event,'session')[0]),link('apps')])
    assert.deepEqual(resolve(value),[]);
});
test('缩略图只替换同一条回复里唯一对应的打开地图链接',()=>{
  const [ref]=mapResults(event,'session');
  const url=editorPath+'?sourceRef='+ref;
  const link='[打开地图 ↗]('+url+')';
  const match=(text,session='session')=>snapshotMapLink({sessionId:'session',runId:'run',text},session,[editorPath],ref);
  assert.deepEqual(match('**望京**\n\n'+link),{label:'打开地图 ↗',href:'#'+url});
  assert.equal(match(link+' '+link),null);
  assert.equal(match(link,'other'),null);
  assert.equal(match('[打开地图 ↗]('+url.replace('.run.','.other.')+')'),null);
  assert.equal(match('[打开地图 ↗]('+url.replace(ref,'live-'+'a'.repeat(32))+')'),null);
  assert.equal(match('[打开地图 ↗](https://example.com'+url+')'),null);
  const broken=editorPath+'?sourceRef='+ref.split('.').slice(0,3).join('.')+'.run-id-mistyped';
  assert.deepEqual(match('**台风观测回放**\n\n[打开地图 ↗]('+broken+')'),{label:'打开地图 ↗',href:'#'+broken});
});
test('protect editing and pending reviews',()=>{
  assert.ok(cleanEditor(null));
  assert.ok(cleanEditor('{"dirty":false}'));
  for(const value of ['{"dirty":true}','{"dirty":false,"receipt":{"status":"review"}}',
    '{"dirty":false,"receipt":{"status":"pending"}}','?','{}'])assert.ok(!cleanEditor(value));
});
test('history finds a preceding map after an edit without trusting user text',()=>{
  const make=id=>({id,status:'stopped',stopReason:'stop',answerMessageId:'answer'+id,createdAt:'2026-12-0'+id});
  const msg=(id,role)=>({id:'answer'+id,message:{role,content:[{type:'text',text:'?sourceRef=s.'+id+'.ignored'}]}});
  const history={session:{agentId:'a',id:'s'},runs:[make('1'),make('2'),{...make('3'),status:'running'}],
    messages:[msg('1','assistant'),msg('2','user'),msg('3','assistant')]};
  assert.equal(historyRun(history,'s','a'),'1');
  assert.equal(historyRun(history,'s','wrong'),null);
  assert.equal(historyRun(history,'other','a'),null);
});
test('only nonnegative counts for this source are available to quote',()=>{
  const rows=[{name:'点位',layer:'layer-1',map:'map',count:0}];
  const value=JSON.stringify({source:'a',rows});
  assert.deepEqual(selectedLayers(value,'a'),rows);
  assert.deepEqual(selectedLayers(value,'b'),[]);
  for(const patch of [{count:-1},{count:0.2},{layer:'name\ntext'}]){
    assert.deepEqual(selectedLayers(JSON.stringify({source:'a',rows:[{...rows[0],...patch}]}),'a'),[]);
  }
});
test('private application, unique resources, stable wiring',async()=>{
  const agentId='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const files=await build({appId:'app-local',agentId,editorPath});
  const [app,panel,...projections]=files.filter(f=>f.path.endsWith('.json')).map(f=>JSON.parse(f.content));
  assert.deepEqual(app.initialOpenEntryIds,[]);
  assert.equal(projections[0].conversationEntry.target.id,agentId);
  assert.ok([panel,...projections].every(v=>v.visibility==='private'));
  assert.equal(panel.manifest.state.agentId.default,agentId);
  for(const member of Object.values(panel.manifest.members)){
    const f=files.find(f=>f.path==='projections/'+member.target.projectionId+'.json');
    for(const dir of ['inputs','outputs'])for(const [key,binding] of Object.entries(member[dir]||{}))
      assert.deepEqual(panel.manifest.state[binding.state].type,JSON.parse(f.content)[dir][key]);
  }
  const code=files.find(f=>f.path.endsWith('panel.mjs')).content;
  assert.doesNotMatch(code,/\.\/result|__EDITOR_PATH__|fetch\(|localStorage/);
  assert.ok(code.includes('function mapResults('));
  const html=files.find(f=>f.path.endsWith('panel.html')).content;
  const inner=html.trim().match(/^<div id="app">([\s\S]+)<\/div>$/);
  assert.ok(inner);
  const compiled=compile(inner[1],{mode:'module'}).code;
  assert.match(compiled,/onClickCapture/);
  assert.match(compiled,/onRunComplete/);
});
test('plain Markdown map button resolves only a unique map from its own assistant turn',()=>{
 const ref=mapResults(event,'session')[0];
 const answer=(id,role='assistant')=>({id,message:{role,content:'**望京**\n\n[打开地图 ↗]('+editorPath+'?sourceRef='+ref.replace('.run.','.'+id+'.')+')'}});
 const run=id=>({id,status:'stopped',stopReason:'stop',answerMessageId:id});
 const history={session:{agentId:'a',id:'session'},messages:[answer('run'),answer('other','user')],runs:[run('run'),run('other')]};
 const resolve=(name='望京')=>cardReference(history,'session','a',editorPath,name);
 const current='/applications/app-local/workbench';
 const paths=[current,editorPath];
 assert.equal(cardReference(history,'session','a',paths,'望京'),ref);
 const modern=JSON.parse(JSON.stringify(history).replaceAll(editorPath,current));
 assert.equal(cardReference(modern,'session','a',paths,'望京'),ref);
 assert.equal(resolve(),ref);
 assert.equal(resolve('别的地图'),null);
 assert.equal(cardReference(history,'session','b',editorPath,'望京'),null);
 history.messages[1]=answer('other');
 assert.equal(resolve(),null);
 history.runs[1].status='running';
 assert.equal(resolve(),ref);
});
import {workspaceTabs} from '../../portable/library.mjs';
test('workspace categories omit empty shares and count by record type',()=>{
 const rows=['已发布','草稿','数字孪生应用'].map(kind=>({kind}));
 assert.deepEqual(workspaceTabs(rows),['草稿','已发布','数字孪生应用']);
 assert.deepEqual(workspaceTabs([...rows,{board:true,kind:'共享给我'}]),['草稿','已发布','数字孪生应用','共享给我']);
 assert.deepEqual(workspaceTabs([]),['草稿']);
});
test('地图应用无旧入口也能构建，并引用原智能体',async()=>{
 const agentId='12345678-abcd-1234-abcd-123456789abc';
 const files=await build({appId:'app-local',agentId});
 const app=JSON.parse(files.find(f=>f.path==='application.json').content);
 assert.equal(app.allowStandalone,true);
 assert.equal(app.declaration.names['zh-CN'],'地理 Chora');
 assert.equal(app.declaration.names.en,'Chora Geography');
 assert.equal(app.declaration.names.ja,'Chora 地理');
 assert.equal(app.declaration.names.fr,'Chora Géographie');
 assert.equal(app.declaration.names.de,'Chora Geografie');
 assert.equal(app.declaration.names.it,'Chora Geografia');
 assert.equal(app.declaration.names.ar,'جغرافيا Chora');
 assert.deepEqual(app.panelUses.map(p=>p.path),['/applications/app-local/workbench']);
 assert.equal(app.panelUses[0].names['zh-CN'],'地理 Chora');
 assert.equal(app.panelUses[0].names.en,'Chora Geography');
 const panel=JSON.parse(files.find(f=>f.path.endsWith('/panel.json')).content);
 assert.equal(panel.name,'地理 Chora');
 assert.equal(panel.manifest.state.agentId.default,agentId);
 assert.ok(files.find(f=>f.path.endsWith('panel.mjs')).content.includes('/applications/app-local/workbench'));
 assert.equal(JSON.parse(files.find(f=>f.path.endsWith('workspace-chat.json')).content).conversationEntry.target.id,agentId);
});
import {legacyTarget,compatibilityContent} from './legacy-entry.mjs';
test('旧入口仅转发原有地图标识，保留独立浏览并拒绝夹带参数',()=>{
 const path='/applications/app-local/workbench',live='live-'+'b'.repeat(32);
 assert.equal(legacyTarget(path,live,true),path+'?sourceRef='+live+'&standalone=1');
 assert.equal(legacyTarget(path,null),path+'?sourceRef=apps');
 const session=mapResults(event,'session')[0];
 assert.equal(legacyTarget(path,session,true),path+'?sourceRef='+session);
 for(const bad of ['//other',live+'&role=admin',session+'0',{}])assert.equal(legacyTarget(path,bad),null);
 assert.equal(legacyTarget('https://other',live),null);
 compile(compatibilityContent(path).html);
});

import {workspaceHref} from './result.mjs';
test('历史会话只转换登记的旧路径，原文、引用轮次、摘要和独立展示不变',()=>{
  const paths=['/applications/app-new/workbench',editorPath];
  const ref=mapResults(event,'session')[0],tail='?sourceRef='+ref;
  const convert=url=>workspaceHref(url,paths,'session');
  for(const prefix of [editorPath,'#'+editorPath,editorPath.slice(1),'http://app-editor/map']){
    const url=prefix+tail;
    assert.equal(convert(url),'#'+paths[0]+tail);
    const message=Object.freeze({sessionId:'session',runId:'run',text:'[打开地图]('+url+')'});
    assert.deepEqual(messageMapCandidate(message,'session',paths),{ref});
    assert.equal(snapshotMapLink(message,'session',paths,ref).href,'#'+paths[0]+tail);
    assert.equal(messageMapCandidate({...message,runId:'later'},'session',paths),null);
  }
  for(const key of ['board','draft','live','apps']){
    const suffix='?sourceRef='+key+'-'+'a'.repeat(32);
    const message={sessionId:'session',runId:'run',text:'[打开地图]('+editorPath+suffix+')'};
    assert.deepEqual(storedMapLinks(message,'session',paths),[['打开地图','#'+paths[0]+suffix]]);
    if(['board','live'].includes(key))assert.equal(convert(editorPath+suffix+'&standalone=1'),'#'+paths[0]+suffix+'&standalone=1');
  }
  for(const bad of ['https://example.com'+editorPath+tail,'//app-editor/map'+tail,editorPath+tail+'0',
    editorPath+tail+'&x=1',editorPath+tail.replace('session','other'),editorPath+'?sourceRef=...',paths[0]+tail])
    assert.equal(convert(bad),null);
});
test('历史会话按真实目标接管不同文案，不绑定重复、图片、外站或跨会话快照',()=>{
  const paths=['/applications/app-new/workbench',editorPath],key='b'.repeat(32);
  const message=text=>({sessionId:'session',runId:'later',text});
  const resolve=text=>storedMapLinks(message(text),'session',paths,true);
  const board=editorPath+'?sourceRef=board-'+key;
  const link='[打开已保存应用]('+board+')';
  const list='[查看数字孪生应用列表](<'+editorPath+'?sourceRef=apps-'+key+'>)';
  assert.deepEqual(resolve(link+' '+list),[['打开已保存应用','#'+paths[0]+'?sourceRef=board-'+key],['查看数字孪生应用列表','#'+paths[0]+'?sourceRef=apps-'+key]]);
  const ref=mapResults(event,'session')[0];
  const text='[看上一轮]('+editorPath+'?sourceRef='+ref+')';
  assert.deepEqual(resolve(text),[['看上一轮','#'+paths[0]+'?sourceRef='+ref]]);
  for(const bad of [link+link,'!'+link,text.replace('session','other'),link.replace(editorPath,'https://example.invalid'+editorPath)])assert.deepEqual(resolve(bad),[]);
});

test('分析运行时可切换和新建会话，迟到事件不影响当前地图，历史关联收起时仍可追问和改图',async()=>{
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const script=files.find(f=>f.path.endsWith('/panel.mjs')).content.replace(/^import .*;$/gm,'').replace(/^export (?=async function)/gm,'');
 const values=ref({sessionId:'session',agentId:'agent',chatBusy:true,sourceRef:'live-'+'a'.repeat(32)});
 const instance={state:{values},requestStateChange:async patch=>{
   Object.assign(values.value,patch);
   return {ok:true};
 }};
 let page;
 const noop=()=>{};
 const context={crypto,computed,ref,shallowRef,nextTick,document:{hidden:true},watch:(target,fn,options)=>{if(isReadonly(target))watch(target,fn,options)},onMounted:noop,onBeforeUnmount:noop,
   defineComponent:x=>x,provide:noop,appIcon:noop,usePanelOperation:noop,location:{hash:''},
   AbortController,AbortSignal,URL,URLSearchParams,setTimeout:noop,clearTimeout:noop,
   mountPanel:async({setup})=>{page=setup()},usePanelContext:()=>({instance,notify:noop})};
 await runInNewContext('(async()=>{'+script+'})()',context);
 page.chat.value={component:{busy:true,cancel:()=>assert.fail('切换不应取消任务')}};
 const other={className:'platform:AgentSession',primaryKey:'other'};
 await page.choose(other);
 assert.equal(page.session.value,'other');
 assert.equal(page.source.value,null);
 const draft='draft-'+'c'.repeat(32);
 values.value.chatBusy=false;
 page.chat.value.component.busy=false;
 values.value.sourceRef=draft;
 for(const state of [{editing:true,dirty:false},{dirty:true},{dirty:false,receipt:{status:'review'}},{dirty:false,receipt:{status:'pending'}}]){
   const raw=JSON.stringify(state);
   values.value.editorState=raw;
   page.ask();
   page.browse();
   assert.equal(page.mode.value,'library');
   assert.equal(page.pausedEditor.value,true);
   assert.equal(page.notice.value,'');
   if(!cleanEditor(raw)){
     const nextDraft='draft-'+'d'.repeat(32);
     await page.open(nextDraft,true);
     assert.equal(page.source.value,draft);
     assert.ok(page.notice.value);
     assert.equal(page.pendingSwitch.value?.ref,nextDraft);
   }
   await page.open(draft,true,true);
   assert.equal(page.mode.value,'detail');
   assert.equal(page.notice.value,'');
   assert.equal(values.value.editorState,raw);
 }
 // Discarding unsaved edits from My Maps immediately opens the blocked published map or draft.
 {
   const targetLive='live-'+'e'.repeat(32);
   values.value.editorState='{"dirty":true}';
   page.browse();
   await page.open(targetLive,true);
   assert.equal(page.source.value,draft);
   assert.equal(page.pendingSwitch.value?.ref,targetLive);
   await page.discardAndContinue();
   assert.equal(page.source.value,targetLive);
   assert.equal(page.mode.value,'detail');
   assert.equal(page.notice.value,'');
   assert.equal(page.pendingSwitch.value,null);
   values.value.sourceRef=draft;
   values.value.sessionId='other';
 }
 values.value.editorState='{"dirty":false}';
 page.browse();
 assert.equal(page.pausedEditor.value,false);
 page.resume();
 values.value.chatBusy=true;
 page.chat.value.component.busy=true;
 const current='live-'+'b'.repeat(32);
 values.value.sourceRef=current;
 page.complete(event);
 page.complete({...event,ok:false});
 assert.equal(page.source.value,current);
 assert.equal(page.pending.value.length,0);
 assert.equal(page.notice.value,'');
 values.value.editorState=JSON.stringify({dirty:true});
 await page.choose(null);
 assert.equal(page.session.value,'other');
 values.value.editorState=null;
 await page.choose(null);
 assert.equal(page.session.value,null);
 assert.equal(values.value.sessionTarget,null);
 assert.equal(page.source.value,null);
 assert.equal(page.mode.value,'chat');
 assert.equal(page.attachedMap.value,false);
 page.complete(event);
 assert.equal(page.source.value,null);
 page.chat.value.component.busy=false;
 values.value.chatBusy=false;
 // A late editor report must not lock the welcome page after the map is gone.
 values.value.editorState='{"dirty":true}';
 await page.choose(other);
 assert.equal(page.session.value,'other');
 assert.equal(values.value.editorState,null);
 await page.choose(null);
 values.value.sourceRef=draft;
 await nextTick();
 for(const state of [{dirty:true},{dirty:false,receipt:{status:'review'}},{dirty:false,receipt:{status:'pending'}}]){
   values.value.editorState=JSON.stringify(state);
   page.ask();
   await nextTick();
   assert.equal(page.pausedEditor.value,true);
   await page.choose(other);
   assert.equal(page.session.value,null);
   assert.ok(page.notice.value);
   page.notice.value='';
   assert.equal(page.pausedEditor.value,true);
   page.resume();
   assert.equal(page.mode.value,'detail');
   assert.equal(values.value.editorState,JSON.stringify(state));
   await page.choose(other);
   assert.ok(page.notice.value);
   values.value.editorState='{"dirty":false}';
   await nextTick();
   assert.equal(page.notice.value,'');
 }
 await page.choose(other);
 assert.equal(page.session.value,'other');
 await page.choose(null);
 for(const ref of [current,'draft-'+'c'.repeat(32),'board-'+'d'.repeat(32)]){
   Object.assign(values.value,{sourceRef:ref,editorState:'{"dirty":false}',selectionSummary:'selected',
     analysisFocus:'preview',proposal:'old',draft:'未发送'});
   page.mode.value='detail';
   await page.choose(null);
   assert.equal(page.source.value,ref);
   assert.equal(values.value.draft,'未发送');
   values.value.draft='';
   await page.choose(null);
   for(const field of ['sourceRef','closedSourceRef','editorState','selectionSummary','analysisFocus','proposal'])
     assert.equal(values.value[field],null,field);
   assert.equal(page.visible.value,false);
   assert.equal(page.attachedMap.value,false);
 }
 page.closedMap.value=current;
 page.accessNotice.value='正在重新检查地图访问权限。';
 page.warming.value=true;
 page.historyGate.value='error';
 page.analysisBlocked.value=true;
 page.designProblem.value='旧地图方案错误';
 await page.choose(null);
 assert.equal(page.historyGate.value,'');
 assert.equal(page.analysisBlocked.value,false);
 assert.equal(page.designProblem.value,'');
 assert.equal(page.closedMap.value,'');
 assert.equal(page.accessNotice.value,'');
 assert.equal(page.warming.value,false);
 await page.open(current,true);
 assert.equal(page.attachedMap.value,true);
 const previews=[];
 page.historyGate.value=''; // 此夹具未挂载平台会话权限观察器。
 page.mapMember.value={component:{previewChatEdit:(...args)=>{previews.push(args)}}};
 values.value.editorState=JSON.stringify({dirty:false,version:'v1',title:'望京候选网点'});
 const submit=text=>{
   let stopped=false;
   const input={value:text};
   const form={querySelector:selector=>selector==='textarea'?input:null};
   page.intercept({type:'submit',target:{closest:()=>form},preventDefault(){stopped=true},stopPropagation(){}});
   return stopped;
 };
 assert.equal(submit('地图换成深色底图'),true);
 assert.deepEqual(previews[0].slice(0,3),[current,'v1','地图换成深色底图']);
 assert.equal(submit('如何把地图换成深色底图？'),false);
 assert.equal(submit('月租改为八千后还有多少候选网点'),false);
 assert.equal(submit('新建一张地图，地图换成深色底图'),false);
 page.analysisBlocked.value=true;
 assert.equal(submit('地图换成深色底图'),true);
 assert.equal(previews.length,1);
 page.analysisBlocked.value=false;
 await page.detachMap();
 assert.equal(page.source.value,null);
 assert.equal(submit('地图换成深色底图'),false);
 const reads=[];
 page.previewMember.value={component:{historyMaps:async id=>{
   reads.push(id);
   return {items:[{ref:'session.run.a1234567-89a.'+item.sha256}]};
 }}};
 await page.choose({className:'platform:AgentSession',primaryKey:'session'});
 assert.equal(page.source.value,page.recovered.value[0].ref);
 assert.equal(page.historyGate.value,'checking');
 assert.equal(submit('地图换成深色底图'),true);
 assert.equal(previews.length,1);
 page.historyGate.value='';
 assert.equal(page.visible.value,false);
 assert.equal(page.attachedMap.value,true);
 assert.equal(submit('月租改为八千后还有多少候选网点'),false);
 assert.equal(page.visible.value,false);
 page.resume();
 assert.equal(page.visible.value,true);
 values.value.selectionSummary='selected';
 page.ask();
 assert.equal(page.visible.value,false);
 assert.equal(values.value.selectionSummary,'selected');
 assert.equal(page.source.value,page.recovered.value[0].ref);
 assert.equal(submit('地图换成深色底图'),true);
 assert.equal(page.visible.value,true);
 assert.deepEqual(reads,['session']);
 assert.equal(page.recovered.value[0].ref,'session.run.a1234567-89a.'+item.sha256);
 page.mapMember.value.component.mapAccess=async ref=>({view:ref===current,analysis:true});
 page.previewMember.value.component.historyMaps=async()=>({items:[{ref:current}]});
 await page.choose(other);
 assert.equal(page.visible.value,false);
 assert.equal(page.source.value,current);
 page.historyGate.value='';
 values.value.selectionSummary=JSON.stringify({source:current,version:'v2',layers:[],filters:[],rows:[]});
 const captures=[];
 page.mapMember.value={component:{
   mapAccess:async ref=>({view:ref===current,analysis:true}),
   captureView:ref=>{captures.push(ref);return null}
 }};
 assert.equal(submit('还有多少候选网点？'),true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(captures,[current]);
 assert.match(page.notice.value,/地图尚未就绪/);
 assert.equal(page.visible.value,false);
 page.resume();
 assert.equal(page.visible.value,true);
 await page.choose(other);
 assert.equal(page.visible.value,false);
 assert.equal(page.source.value,current);
});

test('问答匹配只接收同轮的候选编号，须由用户选择才可预览',async()=>{
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const script=files.find(f=>f.path.endsWith('/panel.mjs')).content.replace(/^import .*;$/gm,'').replace(/^export (?=async function)/gm,'');
 for(const mode of ['valid','stale','invalid','timeout','wrongRun','whole']){
   const question='把每笔记录放到左侧';
   const values=ref({agentId:'agent',sessionId:'session',sourceRef:'draft-'+'a'.repeat(32),draft:question,editorState:'{"version":"v1","editing":false}'});
   const noop=()=>{},calls=[];
   let page,message,now=0;
   const instance={state:{values},operationIdOf:(_,op)=>op,writeOperation:async(name,{call})=>{
     calls.push(name);message=call.input.message;
     if(mode==='timeout')now=130000;
     return {decision:'confirm',response:{kind:'dispatched',outcome:{kind:'success',data:{sessionId:'session',delivery:{delivery:'run',runId:'run',messageId:'user'}}}}};
   },memberContext:async()=>({data:{read:async()=>{
     if(mode==='stale')values.value.editorState='{"version":"v2"}';
     return {status:'ready',value:{session:{id:'session',agentId:'agent'},runs:[{id:'run',status:'stopped',stopReason:'stop',answerMessageId:'answer'}],messages:[
       {id:'user',runId:'run',message:{role:'user',content:message}},
       {id:'answer',runId:mode==='wrongRun'?'other':'run',message:{role:'assistant',content:mode==='invalid'?'{"ids":["x"]}':'{"ids":["rows"]}'}}
     ]}};
   }}})};
   await runInNewContext('(async()=>{'+script+'})()',{
     computed,ref,shallowRef,nextTick,watch:noop,onMounted:noop,onBeforeUnmount:noop,defineComponent:x=>x,
     provide:noop,location:{hash:''},performance:{now:()=>now},AbortController,AbortSignal,URL,URLSearchParams,setTimeout,clearTimeout,
     mountPanel:async({setup})=>{page=setup()},appIcon:noop,usePanelOperation:noop,usePanelContext:()=>({instance,notify:noop})
   });
   page.historyGate.value='';
   page.targets.value={question,version:'v1',ref:values.value.sourceRef,sid:'session',picks:{0:''},suggestions:[],
     choices:[{index:0,phrase:'每笔记录',options:[{id:'rows',label:'明细',type:'表格',fields:[]}]}]};
   page.dialogue.value={querySelector:()=>({value:question})};
   let preview;
   page.mapMember.value={component:{previewChatEdit:(...args)=>{preview=args}}};
   if(mode==='whole')Object.assign(page.targets.value.choices[0],{context:question,unknown:true,action:'放到左侧'});
   await page.suggestTargets();
   assert.deepEqual(calls,['send']);
   if(mode==='whole'){
     assert.match(message,/地图对象匹配 v2/);
     assert.ok(message.includes(question));
     assert.equal(page.targets.value,null);
     assert.equal(preview[4][0],'rows');
     continue;
   }
   assert.match(message,/地图对象匹配 v1/);
   assert.equal(!!page.targets.value.suggestions[0],mode==='valid');
   assert.equal(page.targets.value.picks[0],'');
   page.confirmTargets();
   assert.equal(preview,undefined);
   if(mode==='valid'){
     page.targets.value.picks[0]='rows';
     page.confirmTargets();
     assert.equal(preview[4][0],'rows');
   }
 }
});
