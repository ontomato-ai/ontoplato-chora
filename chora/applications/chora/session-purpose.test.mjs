import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionPurpose} from './history-maps.mjs';
import {frameMessage,designQuestion,editorQuestion} from './result.mjs';

const analysis=frameMessage('对比站点','12345678-aaaa-4aaa-8888-123456789000');
const design=designQuestion('【地图对象匹配 v2】');
const edit=editorQuestion('放到左侧','组件');
const page=(texts,olderCursor)=>({session:{id:'s',agentId:'a'},page:{olderCursor},
 messages:texts.map((text,i)=>({runId:'run'+i,message:{role:'user',content:[{type:'text',text}]}}))});
const check=api=>sessionPurpose(api,'s','a',new AbortController().signal);

test('只凭完整操作协议归类，保留同名业务问答和空会话',async()=>{
 for(const texts of [[],['地图样式与布局'],['识别当前地图的修改对象'],[design,'普通问题']])
   assert.equal((await check(async()=>page(texts))).group,'main');
 assert.deepEqual(await check(async()=>page([design,edit])),{group:'edit',firstKind:'edit',edits:2,analysis:0});
 assert.deepEqual(await check(async()=>page([analysis,design])),{group:'analysis',firstKind:'analysis',edits:1,analysis:1});
});
test('跨页主问题保留，错误归属、坏分页和缺失轮次拒绝归类',async()=>{
 const result=await check(async path=>path.endsWith('?before=old')?page(['业务问题']):page([design],'old'));
 assert.equal(result.group,'main');
 assert.equal(result.firstKind,'main');
 for(const data of [{...page([design]),session:{id:'s',agentId:'other'}},page([edit],'loop'),page(['']),{...page([]),messages:[{message:{role:'user',content:design}}]}])
   await assert.rejects(check(async()=>data));
});

import {requestsNewMap} from './result.mjs';
import {saveDraftAnalysis,draftAnalysisRuns} from './session-sync.mjs';
test('无需创建地图仍是当前图追问',()=>{
 assert.equal(requestsNewMap('请概括这幅图，无需创建地图。'),false);
 assert.equal(requestsNewMap('请用一句话概括当前地图展示的内容，无需调用工具或创建地图。'),false);
 assert.equal(requestsNewMap('不用创建地图，请介绍当前地图'),false);
 assert.equal(requestsNewMap('新建一张地图，地图换成深色底图'),true);
});
test('草稿仅归类已记录的轮次，后续普通追问仍显示在主列表',async()=>{
 const id='12345678-aaaa-4aaa-8888-123456789000',run='12345678-aaaa-4aaa-8888-123456789001';
 const store=new Map(),files={
   listFiles:async()=>({entries:[...store.keys()].map(path=>({type:'file',path}))}),
   writeFile:async(path,text,opts)=>{assert.equal(opts.ifNoneMatch,'*');store.set(path,text)},
   readFile:async path=>({metadata:{path,revision:'1'},data:new Blob([store.get(path)])})
 };
 await saveDraftAnalysis(files,id,'a',run);
 await saveDraftAnalysis(files,id,'a',run);
 const {runs}=await draftAnalysisRuns(files,id,'a');
 assert.deepEqual(runs,[run]);
 await assert.rejects(draftAnalysisRuns(files,id,'b'));
 const data=page(['问题']);
 data.messages[0].runId=run;
 const read=()=>sessionPurpose(async()=>data,'s','a',new AbortController().signal,runs);
 assert.equal((await read()).group,'analysis');
 data.messages.push(...page(['普通问答']).messages);
 assert.equal((await read()).group,'main');
});

import {operationIndex} from './session-sync.mjs';
import {build} from './build.mjs';
test('地图操作按账号目录、智能体与准确引用关联，草稿旧记录不猜归属',async()=>{
 const id='12345678-aaaa-4aaa-8888-123456789000',run='12345678-aaaa-4aaa-8888-123456789001';
 const ref='draft-'+'a'.repeat(32),other='draft-'+'b'.repeat(32),live='live-'+'c'.repeat(32);
 const store=new Map(),files={
   listFiles:async({prefix})=>({entries:[...store.keys()].filter(p=>p.startsWith(prefix)).map(path=>({type:'file',path}))}),
   writeFile:async(path,text)=>store.set(path,text),
   readFile:async path=>({metadata:{path,mime:'application/json',revision:'1'},data:new Blob([store.get(path)])})
 };
 const lookup=async (map,agent='a')=>(await operationIndex(files,agent,map,new AbortController().signal))(id);
 await saveDraftAnalysis(files,id,'a',run);
 assert.equal(await lookup(ref),null);
 await saveDraftAnalysis(files,id,'a',id,ref);
 assert.deepEqual(await lookup(ref),[run,id]);
 assert.equal(await lookup(other),null);
 await assert.rejects(lookup(ref,'other'));
 store.clear();
 store.set('chora-edit-links-v1/'+id+'.json',JSON.stringify({session:id,agent:'a',run,ref}));
 store.set('chora-analysis-links-v1/'+id+'.json',JSON.stringify({session:id,agent:'a',refs:[live]}));
 assert.deepEqual(await lookup(ref),[]);
 assert.deepEqual(await lookup(live),[]);
 assert.equal(await lookup(live,'other'),null);
 assert.equal(await lookup(other),null);
});
test('左侧只保留分析记录，主对话和当前地图按需展开操作',async()=>{
 const files=await build({appId:'app-chora',agentId:'a'.repeat(36)});
 const html=files.find(f=>f.path.endsWith('panel.html')).content;
 const railStart=html.indexOf('class="chora-nav"');
 assert.ok(railStart>=0);
 const rail=html.slice(railStart,html.indexOf('</aside>',railStart));
 assert.match(rail,/分析记录/);
 assert.doesNotMatch(rail,/地图操作|操作记录|chora-history-tabs/);
 assert.match(html,/查看地图操作/);
 assert.match(html,/本图操作记录/);
});

test('分析历史和操作记录分开，混合会话仅在主列表管理删除',async()=>{
 const files=await build({appId:'app-chora',agentId:'a'.repeat(36)});
 const html=files.find(f=>f.path.endsWith('panel.html')).content;
 const code=files.find(f=>f.path.endsWith('panel.mjs')).content;
 assert.match(html,/aria-label="本图分析历史"/);
 assert.match(html,/aria-label="新建本图对话"/);
 assert.match(html,/v-if="row.independent"/);
 const start=code.indexOf('async function linkedOperation(');
 const end=code.indexOf('async function selectOperation(',start);
 assert.ok(start>=0&&end>start);
 const {runInNewContext}=await import('node:vm');
 const analysisHistory={value:true},historyIssue={value:''};
 const linked=runInNewContext(code.slice(start,end)+';linkedOperation',{
  analysisHistory,historyIssue,previewMember:{value:{component:{sessionPurpose:async id=>({group:id})}}}
 });
 const read=id=>linked({primaryKey:id,fields:{}},async()=>[], 'agent', new AbortController().signal);
 assert.equal((await read('analysis')).independent,true);
 assert.equal((await read('main')).independent,false);
 assert.equal(await read('edit'),null);
 analysisHistory.value=false;
 assert.equal((await read('edit')).independent,true);
 assert.equal(await read('analysis'),null);
 assert.equal(await read('main'),null);
 assert.equal(historyIssue.value,'');
});
