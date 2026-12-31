import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {computed,ref,shallowRef,nextTick} from 'vue';
import {build} from './build.mjs';
import {localLayout} from './result.mjs';
import {layoutQuestion,keepLayout,rebuildLayout} from '../../portable/layout-advice.mjs';

function request(mode,component='ChoraTable',count=1,box={},width=1200){
 const p={nodes:[{component,id:'one'}],maps:Array.from({length:count},()=>({}))};
 const boxes=new Map([['one',{x:0,y:0,w:250,h:400,content:400,natural:400,title:0,zone:'free',row:24,...box}]]);
 return layoutQuestion(p,{mode,boxes,width,available:600});
}
test('沿用编辑器 v3 摘要，按内容高度选择密度，按余宽及图数选择重排偏好',()=>{
 assert.equal(localLayout(request(keepLayout)),'紧凑');
 assert.equal(localLayout(request(keepLayout,'ChoraFormula')),'均衡');
 assert.equal(localLayout(request(keepLayout,'ChoraBar',1,{h:180})),'展开');
 assert.equal(localLayout(request(rebuildLayout)),'左右分栏');
 assert.equal(localLayout(request(rebuildLayout,'ChoraBar',2)),'上下分区');
 assert.equal(localLayout(request(rebuildLayout,'ChoraBar',1,{},700)),'上下分区');
 assert.equal(localLayout(request(rebuildLayout,'ChoraFormula')),'地图优先');
 assert.throws(()=>localLayout(request(keepLayout).replace('摘要 v3','摘要 v4')),/尺寸/);
 assert.throws(()=>localLayout(request(keepLayout).replace('250','null')),/尺寸/);
});

test('私有面板两种布局只交付当前画布预览，不创建、发送或删除会话，拒绝旧版本和损坏摘要',async()=>{
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const script=files.find(f=>f.path.endsWith('/panel.mjs')).content.replace(/^import .*;$/gm,'').replace(/^export (?=async function)/gm,'');
 const map='draft-'+'a'.repeat(32),editor={version:'v',editing:true,selected:{kind:'地图',id:'target'}};
 const values=ref({sourceRef:map,sessionId:'keep',draft:'原问题',editorState:JSON.stringify(editor)});
 const changes=[],calls=[],noop=()=>{};
 const instance={state:{values},writeOperation:async()=>calls.push('write'),requestStateChange:async patch=>{changes.push(patch);return {ok:true}}};
 let assistant,n=0;
 const context={computed,ref,shallowRef,nextTick,watch:noop,onMounted:noop,onBeforeUnmount:noop,defineComponent:x=>x,
   provide:(key,fn)=>{if(key==='chora-map-editor-assistant')assistant=fn},location:{hash:''},crypto:{randomUUID:()=>String(++n)},
   performance:{now:()=>0},AbortController,AbortSignal,URL,URLSearchParams,setTimeout,clearTimeout,
   mountPanel:async({setup})=>{setup()},appIcon:noop,usePanelOperation:noop,
   usePanelContext:()=>({instance,notify:noop,applicationFiles:{writeFile:async()=>calls.push('file')}})};
 await runInNewContext('(async()=>{'+script+'})()',context);
 for(const mode of [keepLayout,rebuildLayout]){
   const q=request(mode);
   await assistant(q,map,'target',true);
   assert.deepEqual(Object.keys(changes.at(-1)),['proposal']);
   assert.deepEqual(JSON.parse(changes.at(-1).proposal),{version:'v',run:String(changes.length),text:localLayout(q),request:q,batch:true,selectedOnly:'target'});
 }
 await assert.rejects(assistant('【布局优化 v1】坏摘要',map,'target',true),/尺寸/);
 const pending=assistant(request(keepLayout),map,'target',true);
 values.value.editorState=JSON.stringify({...editor,version:'new'});
 await assert.rejects(pending,/更新/);
 assert.deepEqual(calls,[]);
 assert.equal(changes.length,2);
 assert.equal(values.value.draft,'原问题');
});
