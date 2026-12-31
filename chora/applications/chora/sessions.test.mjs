import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionGroups,sessionPage,questionIssue} from './sessions.mjs';
import {build} from './build.mjs';

const row=(primaryKey,updatedAt)=>({primaryKey,className:'platform:AgentSession',label:'地图',fields:{agentId:'a',updatedAt}});
test('本地自然日跨月与无效时间独立分组',()=>{
  const now=new Date(2026,0,1,14);
  const rows=[now,new Date(2025,11,31,23),new Date(2025,11,30),null].map((date,i)=>row(String(i),date?.toISOString()));
  assert.deepEqual(sessionGroups(rows,now).map(([k,v])=>[k,v.length]),[['今天',1],['昨天',1],['更早',1],['时间未知',1]]);
});
test('翻页去重并拒绝其他智能体和缺失游标',()=>{
  const a=row('a'),b=row('b');
  assert.deepEqual(sessionPage({rows:[a,b]},'a',[a]).rows,[a,b]);
  assert.throws(()=>sessionPage({rows:[a]},'b',[]));
  assert.throws(()=>sessionPage({rows:[a],hasMore:true},'a',[]));
  assert.throws(()=>sessionPage({rows:[{...b,className:'platform:Other'}]},'a',[]));
});
test('会话操作不引用聊天当前目标，入口仅对人工点击开放',async()=>{
  const files=await build({appId:'app-chora',agentId:'a'.repeat(36)});
  const history=JSON.parse(files.find(f=>f.path.endsWith('history.json')).content);
  assert.deepEqual(Object.values(history.operations).map(v=>v.operation.id),['agentSessions.rename','agentSessions.delete','favorites.add','favorites.remove']);
  for(const op of Object.values(history.operations))assert.equal(op.target.input,'historyTarget');
  const code=files.find(f=>f.path.endsWith('panel.mjs')).content;
  assert.match(code,/usePanelOperation\('history',key,\{entry:false\}\)/);
  assert.doesNotMatch(code,/\.\/sessions.mjs/);
});

test('会话提示保留可执行的说明，网络异常和接口响应不直接显示',()=>{
  const retry='无法加载，请重试。';
  for(const message of ['Failed to fetch','读取失败 /api/maps','{"code":500}','地图服务异常\nstack','请求失败：sourceRef=demo'])
    assert.equal(questionIssue(Error(message),retry),retry);
  assert.match(questionIssue({status:403},retry),/权限/);
  assert.match(questionIssue({name:'TimeoutError'},retry),/超时/);
  const conflict='搭建记录已在另一窗口更新，请重开会话核对。';
  assert.equal(questionIssue(Error(conflict),retry),conflict);
});

test('方案记录按需打开，聊天区保留地图与未完成方案的续作入口',async()=>{
  const files=await build({appId:'app-chora',agentId:'a'.repeat(36)});
  const html=files.find(f=>f.path.endsWith('/panel.html')).content;
  const dialogue=html.slice(html.indexOf('<section ref="dialogue"'),html.indexOf('class="chora-divider"'));
  assert.doesNotMatch(dialogue,/最近预览命中|跨本体搭建记录|firstCompared|firstCard\.current|firstCard\.previous/);
  assert.match(dialogue,/template #welcome[\s\S]*openFirst\(firstPublished\)[\s\S]*resumeFirst/);
  assert.match(html,/v-if="showPlans"[^>]*aria-haspopup="dialog"[^>]*plansBox.showModal/);
  const dialog=html.match(/<dialog v-if="showPlans"[^>]*ref="plansBox"[\s\S]*?<\/dialog>/)?.[0];
  for(const action of ['openFirst(true)','openFirst(false)','resumeFirstScheme(scheme)','compareFirst()','openFirstScheme(draft,true)','reopen()'])
    assert.ok(dialog?.includes('plansBox.close();'+action),action);
});
