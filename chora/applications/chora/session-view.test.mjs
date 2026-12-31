import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {computed,ref,shallowRef,nextTick} from 'vue';
import {build} from './build.mjs';
import {historyPrompt} from './result.mjs';

async function mount(applicationFiles,sourceRef,observe,summary){
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const script=files.find(f=>f.path.endsWith('/panel.mjs')).content.replace(/^import .*;$/gm,'').replace(/^export (?=async function)/gm,'');
 const values=ref({sessionId:sourceRef?'s':null,agentId:'agent',sourceRef,selectionSummary:JSON.stringify(summary)});
 const instance={state:{values},refreshObjects:async()=>{},requestStateChange:async patch=>{
   Object.assign(values.value,patch);
   return {ok:true};
 }};
 let page;
 const noop=()=>{};
 const context={computed,ref,shallowRef,nextTick,watch:observe??noop,onMounted:noop,onBeforeUnmount:noop,
   defineComponent:x=>x,provide:noop,appIcon:noop,usePanelOperation:noop,location:{hash:''},
   AbortController,AbortSignal,URL,URLSearchParams,setTimeout,clearTimeout,
   mountPanel:async({setup})=>{page=setup()},usePanelContext:()=>({instance,applicationFiles,notify:noop})};
 await runInNewContext('(async()=>{'+script+'})()',context);
 return page;
}

test('切换时只保存视图，新页面仅恢复当前历史中可访问的同一附件',async()=>{
 const ref='s.run.a1234567-89a.'+'e'.repeat(64);
 const view={schema:1,ref,maps:[{id:'map',camera:{center:[116,40],zoom:12}}],filters:[['name',{values:['怀柔']}]]};
 const store=new Map();
 const files={
   listFiles:async()=>({entries:[...store.keys()].map(path=>({path,type:'file'}))}),
   readFile:async path=>{
     if(!store.has(path))throw Object.assign(new Error('文件不存在'),{status:404});
     return {metadata:{mime:'application/json',revision:'1'},data:new Blob([store.get(path)])};
   },
   writeFile:async(path,text,options)=>{
     assert.equal(options.ifNoneMatch,'*');
     store.set(path,text);
   }
 };
 const first=await mount(files,ref);
 first.historyGate.value='';
 first.mapMember.value={component:{captureView:()=>({...view,objects:['private'],proof:['private']})}};
 await first.choose(null);
 assert.equal(first.source.value,null);
 assert.equal(first.visible.value,false);
 assert.equal(store.size,1);
 const saved=JSON.parse([...store.values()][0]);
 assert.deepEqual(saved.view,view);
 const restored=[];
 for(const available of [false,true]){
   const page=await mount(files,null);
   page.previewMember.value={component:{historyMaps:async()=>({items:available?[{ref}]:[]})}};
   page.mapMember.value={component:{replayView:v=>{restored.push(JSON.parse(JSON.stringify(v)));return true}}};
   await page.choose({className:'platform:AgentSession',primaryKey:'s'});
   assert.deepEqual(restored,available?[view]:[]);
 }
 // A history frame may arrive while the ordinary view waits for the map runtime.
 // Even without a dataset, a second application would expose current rows (ADR-178).
 const late=await mount(files,null);
 let attempts=0;
 late.previewMember.value={component:{historyMaps:async()=>({items:[{ref}]})}};
 late.mapMember.value={component:{replayView:()=>{
   attempts++;
   late.availableFrames.value.push({ref,run:'historical'});
   return attempts>1;
 }}};
 await late.choose({className:'platform:AgentSession',primaryKey:'s'});
 assert.equal(attempts,1);
});

test('会话视图的上下文与已发布地图快照分开，聊天只展示原问题',()=>{
 const q='当前选区有几个站？';
 const text=q+'\n\n【Chora 会话视图 v1】\n{"selection":[{"count":0}]}\n【视图结束】';
 assert.deepEqual(historyPrompt(text),{kind:'mapQuestion',label:q});
});

test('新建分析后旧会话的地图目录迟到，不重新打开右侧地图',async()=>{
 const page=await mount(null,null);
 let started,finish;
 const reading=new Promise(resolve=>{started=resolve});
 const history=new Promise(resolve=>{finish=resolve});
 page.previewMember.value={component:{historyMaps:()=>{started();return history}}};
 const opening=page.choose({className:'platform:AgentSession',primaryKey:'s'});
 await reading;
 await page.choose(null);
 finish({items:[{ref:'s.run.a1234567-89a.'+'e'.repeat(64)}]});
 await opening;
 assert.equal(page.session.value,null);
 assert.equal(page.recovered.value.length,0);
 assert.equal(page.source.value,null);
 assert.equal(page.mode.value,'chat');
});

test('带会话和地图直达时核实已有视图修订，读取异常或归属不符时不覆盖',async()=>{
 const ref='live-'+'c'.repeat(32);
 const view={schema:1,ref,maps:[],filters:[]};
 for(const mode of ['existing','other','denied']){
   let stored=JSON.stringify({session:mode==='other'?'other':'s',agent:'agent',view});
   const writes=[];
   const page=await mount({
     readFile:async()=>{
       if(mode==='denied')throw Object.assign(new Error('拒绝访问'),{status:403});
       return {metadata:{mime:'application/json',revision:'7'},data:new Blob([stored])};
     },
     writeFile:async(path,text,options)=>{writes.push({...options});stored=text}
   },ref);
   page.historyGate.value='';
   page.mapMember.value={component:{captureView:()=>({...view,revision:2})}};
   await page.choose(null);
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(writes,mode==='existing'?[{ifMatch:'7'}]:[]);
   assert.equal(JSON.parse(stored).view.revision,mode==='existing'?2:undefined);
 }
});

test('多图无选择时保留问答布局，选图和换图不展开，预览和无关引用不能绑定',async()=>{
 const page=await mount(null,null);
 const first='s.one.a1234567-89a.'+'a'.repeat(64);
 const second='s.two.a1234567-89b.'+'b'.repeat(64);
 const html='html:s.three.a1234567-89c.'+'c'.repeat(64);
 page.previewMember.value={component:{historyMaps:async()=>({items:[
   {ref:first,turn:1,title:'甲图'},{ref:second,turn:2,title:'乙图'},{ref:html,turn:3}
 ]})}};
 await page.choose({className:'platform:AgentSession',primaryKey:'s'});
 assert.equal(page.source.value,null);
 assert.equal(page.visible.value,false);
 assert.equal(page.analyzable.value.length,2);
 assert.match(page.choicePrompt.value,/2 张可分析地图/);
 assert.equal(page.mapChoices.value[2].access,'仅预览');
 let prompted=false;
 page.mapPicker.value={showModal(){prompted=true},close(){}};
 const input={value:'当前地图有哪些图层？'};
 const form={querySelector:s=>s==='textarea'?input:null};
 page.intercept({type:'submit',target:{closest:()=>form},preventDefault(){},stopPropagation(){}});
 assert.equal(prompted,true);
 assert.equal(input.value,'当前地图有哪些图层？');
 for(const ref of [first,second,first]){
   await page.selectMap(ref);
   assert.equal(page.source.value,ref);
   assert.equal(page.visible.value,false);
 }
 await page.selectMap(html);
 await page.selectMap('unknown');
 assert.equal(page.source.value,first);
});

test('仅查看的正式地图不自动绑定，已选地图在切换前复核分析权限',async()=>{
 const a='live-'+'a'.repeat(32),b='live-'+'b'.repeat(32);
 const page=await mount(null,null);
 let allowed=false;
 page.mapMember.value={component:{mapAccess:async()=>({view:true,analysis:allowed})}};
 page.previewMember.value={component:{historyMaps:async()=>({items:[{ref:a}]})}};
 await page.choose({className:'platform:AgentSession',primaryKey:'a'});
 assert.equal(page.mapChoices.value[0].access,'仅查看');
 assert.equal(page.source.value,null);
 await page.selectMap(a);
 assert.equal(page.source.value,null);
 allowed=true;
 await page.choose({className:'platform:AgentSession',primaryKey:'b'});
 assert.equal(page.source.value,a);
 page.recovered.value=[{ref:a},{ref:b}];
 assert.equal(page.mapChoices.value[1].access,'暂不可用');
 await page.detachMap();
 allowed=false;
 await page.selectMap(a);
 assert.equal(page.source.value,null);
 assert.equal(page.mapChoices.value[0].access,'仅查看');
 assert.match(page.choiceError.value,/不可分析/);
});

test('选择器折叠样式版本和辅助结果，保留当前版本及同名地图的独立选择',async()=>{
 const page=await mount(null,null);
 const items=['a','b','c','d'].map((id,i)=>({
   ref:'s.run.'+id.repeat(8)+'-123.'+id.repeat(64),turn:2,group:i<2?'one':id,
   title:i<2?'覆盖图':'距离',length:i<2?'':i===2?'1011.2 米':'1370.5 米',answer:!i,extra:!!i
 }));
 page.previewMember.value={component:{historyMaps:async()=>({items})}};
 await page.choose({className:'platform:AgentSession',primaryKey:'s'});
 assert.equal(page.analyzable.value.length,3);
 assert.equal(page.visibleChoices.value.length,1);
 assert.match(page.visibleChoices.value[0].origin,/2 个版本/);
 page.toggleMoreMaps();
 assert.equal(page.visibleChoices.value.length,3);
 assert.equal(page.selectedMap.value,false);
 await page.selectMap(items[3].ref);
 assert.equal(page.selectedMap.value,true);
 page.clearPicker();
 assert.equal(page.visibleChoices.value.length,2);
 assert.equal(page.attachedTitle.value,'距离 · 1370.5 米');
 const direct=await mount(null,items[1].ref);
 direct.recovered.value=items;
 assert.equal(direct.mapChoices.value[0].ref,items[1].ref);
 assert.equal(direct.mapChoices.value.length,3);
});

test('带会话和地图的直达链接读取同轮候选，保持原引用和布局',async()=>{
 const {watch}=await import('vue');
 const ref='s.run.a1234567-89a.'+'a'.repeat(64);
 const other='s.run.a1234567-89b.'+'b'.repeat(64);
 const page=await mount(null,ref,(inputs,callback,options)=>{
   if(Array.isArray(inputs)&&inputs.length===2&&inputs[1]?.value==='s'&&options?.flush==='post')
     return watch(inputs,callback,options);
 });
 const before=page.mode.value;
 page.previewMember.value={component:{historyMaps:async()=>({items:[
   {ref:other,title:'范围',answer:true},{ref,title:'距离',length:'1370.5 米',extra:true}
 ]})}};
 await nextTick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(page.source.value,ref);
 assert.equal(page.mode.value,before);
 assert.equal(page.visibleChoices.value.length,2);
 assert.equal(page.attachedTitle.value,'距离 · 1370.5 米');
});

test('回答中的主图自动用于追问，点开另一张卡片后跟随卡片，预览不展开工作区',async()=>{
 const page=await mount(null,null);
 const a='s.run.aaaa1111-aaa.'+'a'.repeat(64),b='s.run.bbbb2222-bbb.'+'b'.repeat(64);
 const items=[{ref:a,turn:2,title:'距离',extra:true},{ref:b,turn:2,title:'覆盖',answer:true}];
 const shown=[];
 page.previewMember.value={component:{historyMaps:async()=>({items}),show:r=>shown.push(r)}};
 await page.choose({className:'platform:AgentSession',primaryKey:'s'});
 assert.equal(page.source.value,b);
 assert.equal(page.visible.value,false);
 page.dialog.value={showModal(){}};
 page.showDialog({ref:a,title:'距离'},null);
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(shown,[a]);
 assert.equal(page.source.value,a);
 assert.equal(page.visible.value,false);
});

test('本轮新地图完成时自动跟随，已打开的地图优先，附件序号不决定主图',async()=>{
 for(const opened of [false,true]){
   const previous='s.prev.aaaaaaaa-aaa.'+'e'.repeat(64);
   const page=await mount(null,previous);
   page.historyGate.value='';
   if(!opened)page.ask();
   const artifacts=['a','b'].map((x,seq)=>({sessionId:'s',runId:'run',seq,path:'outputs/geo-'+x.repeat(8)+'-123.json',sha256:x.repeat(64)}));
   const items=artifacts.map((file,i)=>({ref:'s.run.'+file.path.slice(12,-5)+'.'+file.sha256,turn:2,answer:i===0}));
   page.previewMember.value={component:{historyMaps:async()=>({items})}};
   page.complete({ok:true,runId:'run',sessionId:'s',artifacts});
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(page.source.value,opened?previous:items[0].ref);
 }
});

test('问答不常驻选择或取消，保留多图澄清弹窗',async()=>{
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const html=files.find(f=>f.path.endsWith('/panel.html')).content;
 assert.doesNotMatch(html,/chora-map-options|<summary>管理|切换地图|解除关联|detachMap|chora-choose-map|chora-map-name|chora-stop-map/);
 assert.match(html,/已圈选[^]*已筛选/);
 assert.match(html,/visible\?'收起':'打开'/);
 assert.match(html,/class="chora-context-title" :title="attachedTitle" @click="visible \? ask\(\) : resume\(\)"/);
 assert.match(html,/你指的是哪张地图/);
});

test('双窗口主动选图可更新最近视图，旧窗口迟到的后台保存不会覆盖它',async()=>{
 const refs=['a','b'].map(x=>'s.run.'+x.repeat(8)+'-abc.'+x.repeat(64));
 let serial=0,stored;
 const files={
   listFiles:async()=>({entries:[]}),
   readFile:async()=>{
     if(!stored)throw Object.assign(Error(),{status:404});
     return {metadata:{revision:String(serial),mime:'application/json'},data:new Blob([stored])};
   },
   writeFile:async(_,text,opt)=>{
     if(stored?opt.ifMatch!==String(serial):!opt.ifNoneMatch)throw Object.assign(Error(),{status:412});
     stored=text;serial++;
   }
 };
 const pages=await Promise.all([mount(files,null),mount(files,null)]);
 for(const page of pages){
   page.previewMember.value={component:{historyMaps:async()=>({items:refs.map(ref=>({ref}))})}};
   await page.choose({className:'platform:AgentSession',primaryKey:'s'});
   page.mapMember.value={component:{captureView:ref=>({schema:1,ref,maps:[],filters:[]})}};
   page.historyGate.value='';
 }
 for(const [i,page] of pages.entries()){
   await page.selectMap(refs[i]);
   await new Promise(resolve=>setTimeout(resolve,350));
   assert.equal(JSON.parse(stored).view.ref,refs[i]);
 }
 pages[0].mapMember.value.component.captureView=ref=>({schema:1,ref,maps:[],filters:[['test']]});
 await pages[0].choose(null);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(JSON.parse(stored).view.ref,refs[1]);
 assert.equal(serial,2);
 assert.doesNotMatch(pages[0].notice.value,/未保存/);
});

test('未完成授权、失去分析权限和关闭地图时不显示或引用选区',async()=>{
 const page=await mount({},'live-'+'a'.repeat(32));
 assert.equal(page.contextAllowed.value,false);
 page.historyGate.value='';
 assert.equal(page.contextAllowed.value,false);
 page.analysisBlocked.value=true;
 assert.equal(page.contextAllowed.value,false);
 page.quoteSelection();
 const files=await build({appId:'app-test',agentId:'00000000-0000-0000-0000-000000000001'});
 const html=files.find(f=>f.path.endsWith('/panel.html')).content;
 assert.match(html,/<template v-if="contextAllowed">[^]*?class="chora-selection"[^]*?@click="quoteSelection"/);
});

test('回放成功只清除旧的回放错误，保留其他操作提示',async()=>{
 const page=await mount(null,'live-a');
 page.historyGate.value='';
 page.availableFrames.value.push({ref:'live-a',run:'r'});
 let ready=false;
 page.mapMember.value={component:{
   mapAccess:async()=>({view:true,analysis:true}),
   replayView:()=>{if(!ready)throw Error('地图暂不可用');return true}
 }};
 await page.playFrame('r');
 assert.match(page.notice.value,/未能回放/);
 ready=true;
 assert.equal(await page.playFrame('r'),true);
 assert.equal(page.notice.value,'');
 page.notice.value='保存失败';
 await page.playFrame('r');
 assert.equal(page.notice.value,'保存失败');
});

test('离开无已核实来源的智能分析时不把独立会话带进地理问答',async()=>{
 for(const library of [false,true]){
   const page=await mount(null,'draft-'+'a'.repeat(32));
   if(library)page.browse();
   await page.ask();
   assert.equal(page.mode.value,'chat');
   assert.equal(page.session.value,null);
   assert.equal(page.source.value,null);
 }
});

test('智能分析返回已核实的主会话，忙碌时原地等待',async()=>{
 const ref='live-'+'a'.repeat(32);
 const page=await mount(null,ref);
 page.smart.value={ref,origin:'parent'};
 page.chat.value={component:{busy:true}};
 await page.ask();
 assert.equal(page.session.value,'s');
 page.chat.value.component.busy=false;
 await page.ask();
 assert.equal(page.session.value,'parent');
 assert.equal(page.mode.value,'chat');
});

test('带会话视图的地图追问在智能分析中显示，收起回到地理问答',async()=>{
 const ref='s.run.a1234567-89a.'+'e'.repeat(64);
 const page=await mount(null,ref);
 assert.equal(page.heading.value,'智能分析');
 page.ask();
 assert.equal(page.heading.value,'地理问答');
 assert.equal(page.source.value,ref);
 assert.equal(page.session.value,'s');
 page.resume();
 assert.equal(page.heading.value,'智能分析');
});

test('单张会话地图按入口携带视图，收起后保留普通问题和新制图请求',async()=>{
 const source='s.run.a1234567-89a.'+'f'.repeat(64);
 const page=await mount(null,source,undefined,{source,version:'v1',title:'站点',layers:[],filters:[],rows:[]});
 page.historyGate.value='';
 const sent=[];
 page.chat.value={component:{send:async text=>{sent.push(text);return 's'}}};
 page.mapMember.value={component:{captureView:()=>({ref:source,maps:[]})}};
 const submit=async value=>{
   const form={querySelector:key=>key==='textarea'?{value}:null};
   let stopped=false;
   page.intercept({type:'submit',target:{closest:()=>form},preventDefault(){stopped=true},stopPropagation(){}});
   await nextTick();
   return stopped;
 };
 assert.equal(await submit('有哪些特点？'),true);
 assert.deepEqual(historyPrompt(sent[0]),{kind:'mapQuestion',label:'有哪些特点？'});
 assert.equal(await submit('再新建一张地图'),false);
 page.ask();
 assert.equal(await submit('有哪些特点？'),false);
 assert.equal(await submit('这张图有哪些可见图层？'),true);
 assert.deepEqual(historyPrompt(sent[1]),{kind:'mapQuestion',label:'这张图有哪些可见图层？'});
 assert.equal(sent.length,2);
 assert.equal(page.mode.value,'answer');
 assert.equal(historyPrompt('这张图有哪些可见图层？'),null);
});

test('主对话收起地图后仍显示业务分析，内部核验轮次仍隐藏',async()=>{
 const css=await (await import('node:fs/promises')).readFile(new URL('./panel.css',import.meta.url),'utf8');
 assert.doesNotMatch(css,/\.chora-main-chat\s+\.thread\s*>\s*\[data-chora-analysis\]/);
 assert.match(css,/\.response:has\(\.chora-omitted-run\)\{display:none\}/);
});
