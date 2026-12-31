import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {h,ref,watch} from 'vue';
import {commandHistory} from './command-rounds.mjs';

test('问答地图卡、追问和修改前操作保留当轮目标、筛选和回放语义',async()=>{
  const source=readFileSync(new URL('./turn-thread.mjs',import.meta.url),'utf8');
  const render=runInNewContext(source.slice(source.indexOf('function icon('),source.indexOf('export function commandThreads'))+';turn',{h});
  const step={id:'a',source:'session.map',time:1,text:'选择到达较多',summary:'到达较多',
    before:{turnFilter:null},after:{turnFilter:{value:'到达较多'}},digest:'example'};
  const opened=[],shown=[];
  let focused=0;
  const {commands,playCommand}=commandHistory({
    ref,watch,session:ref('session'),data:ref({agentId:'demo'}),source:ref(step.source),
    member:ref({component:{showCommandRound(...args){shown.push(args);return true}}}),
    blocked:()=>false,open:async key=>opened.push(key),notice:ref(''),focus:()=>focused++
  });
  commands.value=[step];
  const view=render({step,text:'结果'},playCommand,name=>name);
  const [card,actions]=view.children.slice(-2);
  const [follow,previous]=actions.children;
  assert.equal(follow.children[0].type,'message-square');
  assert.equal(previous.children[0].type,'clock');
  for(const button of [card,previous,follow]){
    assert.equal(button.props.type,'button');
    assert.equal(button.props.style,undefined);
    await button.props.onClick();
  }
  assert.deepEqual(opened,[step.source,step.source,step.source]);
  assert.deepEqual(shown.map(([key,plan,digest,,follow])=>[key,plan,digest,follow]),[
    [step.source,step.after,step.digest,false],
    [step.source,step.before,step.digest,false],
    [step.source,step.after,step.digest,true]
  ]);
  assert.equal(focused,1);
});

test('最新图关闭后，历史预览按命令来源读取，退出恢复最新图，追问才留在旧图',async()=>{
  const previous='session.latest',target='session.earlier';
  const source=ref(previous),session=ref('session'),mode=ref('chat'),folded=ref(true),notice=ref('');
  const item={id:'one',source:target,before:{value:1},after:{value:2},digest:'old',text:'改图'};
  const calls=[];
  let close,allow=true;
  const {commands,playCommand:playRound}=commandHistory({
    ref,watch,session,data:ref({agentId:'demo'}),source,notice,focus:()=>{},
    open:async key=>{if(allow){source.value=key;mode.value='answer';folded.value=false}},
    member:ref({component:{showCommandRound(key,plan,digest,title,follow){
      calls.push([key,plan.value,digest,follow]);return true;
    }}}),blocked:()=>false
  });
  commands.value=[item];
  const panel=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
  const play=runInNewContext(panel.slice(panel.indexOf('async function playCommand('),panel.indexOf('    function previewEdit('))+';playCommand',{
    session,source,mode,folded,playRound,previewMember:ref(null),choosingMap:ref(false),sending:ref(false),switching:false,
    historyGate:ref(''),analysisBlocked:ref(false),editTask:null,activeDesign:null,
    canvas:ref({querySelector:()=>({addEventListener:(event,cb)=>{assert.equal(event,'close');close=cb}})}),
    bindHistory:async(id,key)=>{assert.equal(id,session.value);source.value=key;return true}
  });
  await play({...item,source:'other.map'});
  allow=false;
  await play(item);
  assert.equal(calls.length,0);
  allow=true;
  for(const before of [false,true]){
    await play(item,before);
    assert.equal(source.value,target);
    await close();
    assert.equal(source.value,previous);
    assert.equal(mode.value,'chat');
  }
  await play(item,false,true);
  assert.equal(source.value,target);
  assert.deepEqual(calls,[[target,2,'old',false],[target,1,'old',false],[target,2,'old',true]]);
  // Same source still opens the split view. Both read-only actions must restore chat.
  for(const before of [false,true]){
    mode.value='chat';folded.value=true;
    close=null;
    await play(item,before);
    assert.equal(mode.value,'answer');
    await close();
    assert.equal(source.value,target);
    assert.equal(mode.value,'chat');
    assert.equal(folded.value,true);
  }
  source.value=previous;
  await play(item);
  session.value='another';source.value='another.map';
  await close();
  assert.equal(source.value,'another.map');
});

test('上一张地图的关闭事件不能清空刚重新打开的预览',()=>{
  const panel=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
  const dialog=ref({open:true}),activeMap=ref({ref:'session.next'}),calls=[];
  const close=runInNewContext(panel.slice(panel.indexOf('function closeDialog('),panel.indexOf('    function editDialog('))+';closeDialog',{
    dialog,activeMap,opener:null,previewMember:ref({component:{show:key=>calls.push(key)}})
  });
  close();
  assert.equal(activeMap.value.ref,'session.next');
  assert.deepEqual(calls,[]);
  dialog.value.open=false;
  close();
  assert.equal(activeMap.value,null);
  assert.deepEqual(calls,[null]);
});

test('历史预览和修改前直接在右侧只读面板打开，追问才进入工作地图',async()=>{
  const panel=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
  const item={id:'x',source:'session.old',before:{v:1},after:{v:2},digest:'hash',text:'地图'};
  const calls=[],source=ref('session.new'),mode=ref('chat'),blocked=ref(false),folded=ref(true),activeMap=ref(null);
  const play=runInNewContext(panel.slice(panel.indexOf('async function playCommand('),panel.indexOf('    function previewEdit('))+';playCommand',{
    session:ref('session'),source,mode,folded,commands:ref([item]),choosingMap:ref(false),
    editTask:null,activeDesign:null,sending:ref(false),switching:false,historyGate:ref(''),
    analysisBlocked:blocked,scope:ref(null),opener:null,document:{activeElement:null},activeMap,
    previewMember:ref({component:{showRound(key,plan,digest){calls.push([key,plan.v,digest])}}}),
    playRound:async()=>calls.push('workspace')
  });
  await play({...item,source:'session.wrong'});
  blocked.value=true;
  await play(item);
  blocked.value=false;
  await play(item);
  assert.equal(folded.value,false);
  assert.equal(activeMap.value.round,true);
  assert.equal(activeMap.value.latest,true);
  assert.equal(activeMap.value.stepId,'x');
  await play(item,true);
  assert.equal(activeMap.value.before,true);
  assert.equal(activeMap.value.latest,false);
  assert.deepEqual(calls,[['session.old',2,'hash'],['session.old',1,'hash']]);
  assert.equal(source.value,'session.new');
  assert.equal(mode.value,'chat');
  await play(item,false,true);
  assert.equal(calls.at(-1),'workspace');
});
