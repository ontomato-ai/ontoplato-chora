import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {computed,ref,shallowRef,nextTick,watch} from 'vue';
import {build} from './build.mjs';

async function mount(){
  const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
  const script=files.find(f=>f.path.endsWith('/panel.mjs')).content.replace(/^import .*;$/gm,'').replace(/^export (?=async function)/gm,'');
  const values=ref({sessionId:null,agentId:'agent'});
  const noop=()=>{};
  let page,expire;
  const context={computed,ref,shallowRef,nextTick,document:{hidden:true},
    watch:(target,fn,options)=>{if(options?.flush==='sync')watch(target,fn,options)},
    onMounted:noop,onBeforeUnmount:noop,defineComponent:x=>x,provide:noop,appIcon:noop,
    usePanelOperation:noop,location:{hash:''},AbortController,AbortSignal,URL,URLSearchParams,
    setTimeout:fn=>{expire=fn},clearTimeout:noop,mountPanel:async({setup})=>{page=setup()},
    usePanelContext:()=>({instance:{state:{values}},notify:noop})};
  await runInNewContext('(async()=>{'+script+'})()',context);
  const nodes={
    'form.composer':{getClientRects:()=>[{}],getBoundingClientRect:()=>({bottom:676,height:75,width:332}),
      querySelector:()=>({value:'分析当前地图'})},
    '.sdk-agent-chat':{getBoundingClientRect:()=>({top:170})},
    '.user-bubble':{textContent:'历史问题'}
  };
  page.dialogue.value={getBoundingClientRect:()=>({top:56,bottom:700}),querySelector:key=>nodes[key]};
  return {page,nodes,expire:()=>expire(),bind:id=>{values.value.sessionId=id}};
}

test('首次提交只保留待发送的问题与位置，切换会话或核对失败即清除，成功后覆盖消息交接空档',async()=>{
  const {page,nodes,expire,bind}=await mount();
  nodes['.user-bubble.pending']={textContent:'本次提问',getBoundingClientRect:()=>({top:194})};
  bind('first');
  assert.equal(page.historyGate.value,'checking');
  assert.equal(page.submitView.value.question,'本次提问');
  assert.equal(page.submitView.value.style['--submit-top'],'138px');
  bind('other');
  assert.equal(page.submitView.value,null);
  bind(null);
  delete nodes['.user-bubble.pending'];
  bind('history');
  assert.equal(page.submitView.value,null);
  for(const result of ['','denied','error']){
    bind(null);
    page.sending.value=true;
    bind('map');
    assert.equal(page.historyGate.value,'checking');
    assert.equal(page.submitView.value.question,'分析当前地图');
    assert.equal(page.submitView.value.style['--submit-foot'],'24px');
    page.historyGate.value=result;
    if(!result){
      assert.equal(page.submitView.value.question,'分析当前地图');
      expire();
    }
    assert.equal(page.submitView.value,null);
  }
});
