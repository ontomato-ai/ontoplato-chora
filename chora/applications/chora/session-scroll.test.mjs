import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFile} from 'node:fs/promises';
import {ref,shallowRef,computed,watch,nextTick,effectScope} from 'vue';

const source=await readFile(new URL('./sessions.mjs',import.meta.url),'utf8');
const directory=runInNewContext(source.replaceAll('export function','function')+'\nsessionDirectory',{
  ref,shallowRef,computed,watch,nextTick,AbortController,setTimeout:(...args)=>setTimeout(...args),clearTimeout:id=>clearTimeout(id),
  usePanelOperation:()=>({}),onMounted:()=>{},onBeforeUnmount:()=>{},ResizeObserver:class{observe(){} disconnect(){}}
});
const entry=id=>({className:'platform:AgentSession',primaryKey:id,label:id,fields:{agentId:'a',updatedAt:'2026-12-01'}});
function setup(t,read,options={}){
 const scope=effectScope(),session=ref(options.initialSession??null);
 t.after(()=>scope.stop());
 const list=scope.run(()=>directory({...options,session,data:ref({agentId:'a'}),standalone:ref(false),
   instance:{memberContext:async()=>({data:{read}})},readDraftIndex:options.readDraftIndex??(async()=>async()=>[]),
   reader:options.reader??ref(async id=>({group:id.startsWith('hidden')?'edit':'main'}))}));
 return {list,session};
}
const result=(ids,nextCursor)=>({status:'ready',value:{rows:ids.map(entry),nextCursor,hasMore:!!nextCursor}});
test('隐藏操作不占屏，自动续页，连续滚动只加载一次，选择旧记录不重置',async t=>{
 const pages=[result(['hidden'],'1'),result(['a','b'],'2'),result(['c','d'])],calls=[];
 const {list,session}=setup(t,async(_,params)=>{calls.push(params.cursor);return pages[Number(params.cursor||0)]});
 list.historyList.value={clientHeight:100,scrollTop:0,get scrollHeight(){return list.grouped.value.length?200:0}};
 await list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[undefined,'1']);
 list.historyList.value.scrollTop=100;
 list.fillHistory();list.fillHistory();
 await new Promise(resolve=>setImmediate(resolve));
 session.value='d';await nextTick();
 assert.equal(list.loading.value,false);
 assert.deepEqual(calls,[undefined,'1','2']);
 assert.equal(list.grouped.value[0][1].length,4);
 assert.equal(list.historyList.value.scrollTop,100);
});
test('刷新保留已加载范围，新增记录挤到下一页时原末项仍可见',async t=>{
 let ids=['a','b','c','d','e'];
 const {list}=setup(t,async(_,params)=>{
   const n=Number(params.cursor||0);
   return result(ids.slice(n,n+2),n+2<ids.length?String(n+2):'');
 });
 await list.load();await list.load(true);
 ids.unshift('new');await list.load();
 assert.ok(list.listed().includes('d'));
 assert.equal(list.listed()[0],'new');
});
test('追加失败保留旧页，重试从原游标继续，循环游标停止自动请求',async t=>{
 let attempt=0;
 const {list}=setup(t,async(_,params)=>{
   if(!params.cursor)return result(['a'],'p');
   if(++attempt===1)throw Error('network');
   return attempt===2?result(['a','b'],'q'):result(['bad'],'p');
 });
 await list.load();await list.load(true);
 assert.ok(list.failure.value);assert.equal(list.listed().join(),'a');
 await list.retryHistory();assert.equal(list.listed().join(),'a,b');
 await list.load(true);assert.ok(list.failure.value);assert.equal(list.listed().join(),'a,b');
});

import {historyPosition} from './history-position.mjs';
test('浏览位置只保留定位字段，按域、账号、应用和智能体隔离',()=>{
 const db=new Map(),store={getItem:key=>db.get(key),setItem:(k,v)=>db.set(k,v),removeItem:key=>db.delete(key)};
 const open=(domainId='d',id='u',app='app',agent='a')=>historyPosition(store,{domainId,id},app,agent);
 const position={selected:'b',first:'a',top:80,offset:-4,pages:3};
 open().write({...position,question:'不应保存'});
 assert.deepEqual(open().read(),position);
 for(const other of [open('x'),open('d','v'),open('d','u','y'),open('d','u','app','z')])assert.equal(other.read(),null);
 assert.throws(()=>open().write({...position,pages:-1}));
 open().write(null);assert.equal(db.size,0);
});
test('重进跨页恢复同一会话和行内偏移，新建清空选择',async t=>{
 let saved={selected:'c',first:'b',top:120,offset:-8,pages:1},selected;
 const read=async(_,p)=>p.cursor?result(['b','c']):result(['a'],'next');
 const {list}=setup(t,read,{positionStore:()=>({read:()=>saved,write:v=>{saved=v}}),restoreSelection:row=>{selected=row.primaryKey}});
 list.historyList.value={clientHeight:100,scrollTop:0,getBoundingClientRect:()=>({top:20}),
   querySelectorAll:()=>[{dataset:{historyId:'b'},getBoundingClientRect:()=>({top:180})}]};
 await list.load();
 assert.equal(selected,'c');
 assert.equal(list.historyList.value.scrollTop,168);
 list.selectHistory(null);assert.equal(saved,null);
});
test('已删除及内部会话不自动打开，恢复期间新建优先',async t=>{
 for(const selected of ['gone','hidden-1','valid']){
   let saved={selected,first:null,top:0,offset:0,pages:1},opened=false;
   const {list}=setup(t,async()=>result(['hidden-1','valid']),{
     positionStore:()=>({read:()=>saved,write:v=>{saved=v}}),restoreSelection:()=>{opened=true}});
   const task=list.load();
   if(selected==='valid')list.selectHistory(null);
   await task;
   assert.equal(opened,false);assert.equal(saved,null);
 }
});
test('浏览器重启后只读变化、正在运行和选中的会话，不缓存内容或跨账号复用',async t=>{
 const db=new Map(),tab={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
 const open=(id='u')=>historyPosition(tab,{domainId:'d',id},'app','a');
 const calls=[];
 const reader=ref(async id=>{calls.push(id);return {group:'main',firstKind:'main',extra:'敏感内容'}});
 const page=result(['a','b','c','d']);
 const visit=async()=>setup(t,async()=>page,{reader,positionStore:()=>open(),restoreSelection:()=>{}}).list.load();
 await visit();
 assert.equal(calls.length,4);
 assert.ok(![...db.values()].join().includes('敏感内容'));
 assert.equal(open('v').classification('a','2026-12-01'),undefined);
 open().write({selected:'b',first:'b',top:0,offset:0,pages:1});
 page.value.rows[2].fields.updatedAt='2026-12-02';
 page.value.rows[3].fields.running=true;
 calls.length=0;await visit();
 assert.deepEqual(calls.sort(),['b','c','d']);
 open().forget('a');
 assert.equal(open().classification('a','2026-12-01'),undefined);
});
test('无响应的目录超时后可重试，迟到的旧页不能覆盖',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let release;
 const late=new Promise(resolve=>{release=resolve});
 let calls=0;
 const {list}=setup(t,()=>++calls===1?late:result(['ok']));
 const first=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 t.mock.timers.tick(20000);await first;
 assert.match(list.failure.value,/超时/);assert.equal(list.loading.value,false);
 await list.retryHistory();release(result(['late']));await nextTick();
 assert.equal(list.listed().join(),'ok');
});
test('其他会话分类失败不阻止目标恢复，未核实项保持隐藏',async t=>{
 let opened;
 const reader=ref(async id=>{if(id==='bad')throw Error('failed');return {group:'main'}});
 const {list}=setup(t,async()=>result(['ok','bad']),{reader,
   positionStore:()=>({read:()=>({selected:'ok',pages:1})}),restoreSelection:r=>{opened=r.primaryKey}});
 await list.load();
 assert.equal(opened,'ok');assert.equal(list.partial.value,true);
 assert.equal(list.grouped.value[0][1].length,1);
});
test('跨浏览器进程按域、账号、入口和智能体复用，旧页面写入不复活删除项',()=>{
 let db=new Map();
 const open=(domainId='d',id='u',app='app',agent='a')=>historyPosition({
   getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)
 },{domainId,id},app,agent);
 const purpose={group:'edit',firstKind:'edit'};
 const first=open();
 first.remember('hidden','v1',purpose);first.flush();
 db=new Map(JSON.parse(JSON.stringify([...db])));
 const older=open();
 assert.equal(older.classification('hidden','v1').group,'edit');
 assert.equal(older.classification('hidden','v2'),undefined);
 for(const other of [open('x'),open('d','v'),open('d','u','y'),open('d','u','app','z')])
   assert.equal(other.classification('hidden','v1'),undefined);
 open().forget('hidden');
 older.remember('another','v2',purpose);older.flush();
 assert.equal(open().classification('hidden','v1'),undefined);
 assert.equal(open().classification('another','v2').group,'edit');
});
test('持久分类限制条目数，非法分类不参与展示',()=>{
 let raw=JSON.stringify([['bad',{stamp:'v1',group:'other',firstKind:'main'}]]);
 const open=()=>historyPosition({getItem:()=>raw,setItem:(_,v)=>{raw=v}},{id:'u',domainId:'d'},'app','a');
 const cache=open();
 assert.equal(cache.classification('bad','v1'),undefined);
 for(let i=0;i<=200;i++)cache.remember(String(i),'v1',{group:'main',firstKind:'main'});
 cache.flush();
 assert.equal(JSON.parse(raw).length,200);
 assert.equal(open().classification('0','v1'),undefined);
 assert.equal(open().classification('200','v1').group,'main');
});
test('本地首帧仅有主对话摘要，与搜索、业务目录和敏感字段隔离',()=>{
 const db=new Map(),store={getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
 const open=(id='u')=>historyPosition(store,{domainId:'d',id},'app','a');
 open().writePreview([{...entry('a'),content:'私有正文'}, {...entry('hidden'),operation:'edit'}]);
 assert.ok(![...db.values()].join().includes('私有正文'));
 assert.equal(open('v').readPreview().length,0);
 assert.deepEqual(open().readPreview().map(r=>r.primaryKey),['a']);
 open().removePreview('a');assert.deepEqual(open().readPreview(),[]);
});
test('目录返回前已定位，点击缓存行等待核验，期间滚动保留，最终按实时结果替换',async t=>{
 let finish,selected,stored;
 const pending=new Promise(resolve=>{finish=resolve});
 const store={read:()=>({selected:'a',first:null,top:50,pages:1}),readPreview:()=>[entry('a'),entry('b')],
   writePreview:items=>{stored=items},write:()=>{}};
 const {list}=setup(t,()=>pending,{positionStore:()=>store,restoreSelection:r=>{selected=r.primaryKey}});
 const el={scrollTop:0,clientHeight:100,scrollHeight:300,querySelectorAll:()=>[],getBoundingClientRect:()=>({top:0})};
 list.historyList.value=el;
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(list.cachedHistory.value,true);assert.equal(list.historySelected.value,'a');
 assert.equal(el.scrollTop,50);assert.equal(list.listed().length,0);
 list.pickPreview('b');el.scrollTop=90;list.historyScrolled();
 assert.equal(selected,undefined);assert.equal(list.historySelected.value,'b');
 finish(result(['b','hidden-op','added']));await work;
 assert.equal(el.scrollTop,90);assert.equal(selected,'b');
 assert.equal(list.cachedHistory.value,false);assert.equal(stored.map(x=>x.primaryKey).join(),'b,added');
});
test('目录拒绝访问清空预览，缓存目标已删除或新建后不自动打开',async t=>{
 for(const mode of ['forbidden','deleted','new']){
   let finish,opened=false,snapshot;
   const pending=new Promise(resolve=>{finish=resolve});
   const store={read:()=>({selected:'a',first:null,top:0,pages:1}),readPreview:()=>[entry('a')],
     writePreview:items=>{snapshot=items},write:()=>{}};
   const {list}=setup(t,()=>pending,{positionStore:()=>store,restoreSelection:()=>{opened=true}});
   const work=list.load();await new Promise(resolve=>setImmediate(resolve));
   if(mode==='new')list.selectHistory(null);
   finish(mode==='forbidden'?{status:'forbidden'}:result([mode==='new'?'a':'other']));
   await work;
   assert.equal(opened,false);assert.equal(list.cachedHistory.value,false);
   if(mode==='forbidden'){assert.equal(snapshot.length,0);assert.equal(list.grouped.value.length,0)}
 }
});
test('选中行在第一页核验完成后并行恢复正文，不等待慢尾页，不重复切换',async t=>{
 let finish,calls=0;
 const pending=new Promise(resolve=>{finish=resolve});
 let saved={selected:'a',first:'a',top:0,offset:0,pages:2};
 const store={read:()=>saved,readPreview:()=>[entry('a'),entry('b')],write:v=>{saved=v}};
 const {list,session}=setup(t,async(_,p)=>p.cursor?pending:result(['a'],'p'),{
   positionStore:()=>store,restoreSelection:async row=>{calls++;session.value=row.primaryKey;await nextTick();list.selectHistory(row.primaryKey)}
 });
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(session.value,'a');assert.equal(list.loading.value,true);
 assert.equal(saved.pages,2);
 finish(result(['b']));await work;
 assert.equal(calls,1);assert.equal(list.listed().join(),'a,b');
});
test('同页慢记录不阻塞已核验的目标，内部目标不打开',async t=>{
 for(const group of ['main','edit']){
   let finish;
   const slow=new Promise(resolve=>{finish=resolve});
   const calls=[],prepared=[];
   const store={read:()=>({selected:'a',first:'a',top:0,pages:1}),readPreview:()=>[entry('a')],write:()=>{}};
   const {list,session}=setup(t,async()=>result(['b','a']),{
     positionStore:()=>store,prepareSelection:id=>prepared.push(id),
     reader:ref(async id=>{if(id==='b')await slow;return {group}}),
     restoreSelection:row=>{calls.push(row.primaryKey);session.value=row.primaryKey}
   });
   const loading=list.load();
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(list.loading.value,true);
   assert.deepEqual(prepared,['a']);
   assert.deepEqual(calls,group==='main'?['a']:[]);
   finish();await loading;
   assert.deepEqual(calls,group==='main'?['a']:[]);
 }
});
test('后部选中行优先核验，结果仍保留原始顺序',async t=>{
 const order=[],ids=['a','b','c','d','target'];
 const store={read:()=>({selected:'target',first:'a',top:0,pages:1}),readPreview:()=>ids.map(entry),write:()=>{}};
 const {list,session}=setup(t,async()=>result(ids),{
   positionStore:()=>store,reader:ref(async id=>{order.push(id);return {group:'main'}}),
   restoreSelection:row=>{session.value=row.primaryKey}
 });
 await list.load();
 assert.equal(order[0],'target');
 assert.equal(session.value,'target');
 assert.equal(list.listed().join(),ids.join());
});
test('跨页恢复先核对目标页，较早页的慢分类不会挡住目标或改变排序',async t=>{
 let finish;
 const pending=new Promise(resolve=>{finish=resolve});
 const store={read:()=>({selected:'c',first:'a',top:0,pages:3}),readPreview:()=>['a','b','c'].map(entry),write:()=>{}};
 const calls=[];
 const pages=[result(['a'],'1'),result(['b'],'2'),result(['c'])];
 const {list,session}=setup(t,async(_,p)=>pages[Number(p.cursor??0)],{
   positionStore:()=>store,reader:ref(async id=>{calls.push(id);if(id==='a')await pending;return {group:'main'}}),
   restoreSelection:row=>{session.value=row.primaryKey}
 });
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(calls[0],'c');assert.equal(session.value,'c');
 finish();await work;
 assert.equal(list.listed().join(),'a,b,c');
});
test('重启主会话时后台分类只占一个请求，普通分页仍可并发',async t=>{
 for(const resume of [true,false]){
   const ids=['target','a','b','c','d'];
   const store={read:()=>({selected:'target',first:'target',top:0,pages:1}),readPreview:()=>ids.map(entry),write:()=>{}};
   let active=0,peak=0;
   const {list,session}=setup(t,async()=>result(ids),{
     positionStore:()=>resume?store:null,
     reader:ref(async id=>{
       if(resume&&id!=='target')assert.equal(session.value,'target');
       peak=Math.max(peak,++active);
       await new Promise(resolve=>setImmediate(resolve));
       active--;
       return {group:'main'};
     }),
     restoreSelection:async row=>{session.value=row.primaryKey;await nextTick()}
   });
   await list.load();
   assert.equal(list.partial.value,false);
   assert.equal(peak,resume?1:4);
   assert.equal(list.listed().join(),ids.join());
 }
});
test('目标与草稿索引并行，等待草稿核实后才能打开，失败时不展示',async t=>{
 for(const mode of ['main','draft','failed']){
   let finish;
   const pending=new Promise(resolve=>{finish=resolve});
   const calls=[],opened=[];
   const store={read:()=>({selected:'a',first:'a',top:0,pages:1}),readPreview:()=>[entry('a')],write:()=>{}};
   const {list,session}=setup(t,async()=>result(['a']),{
     positionStore:()=>store,readDraftIndex:async()=>pending,
     reader:ref(async(id,agent,signal,runs)=>{
       calls.push(runs.length);
       return {group:runs.length?'analysis':'main'};
     }),
     restoreSelection:row=>{opened.push(row.primaryKey);session.value=row.primaryKey}
   });
   const work=list.load();
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(calls,[0]);assert.deepEqual(opened,[]);
   finish(async()=>{
     if(mode==='failed')throw Error('草稿关联不可读');
     return mode==='draft'?['r']:[];
   });
   await work;
   assert.deepEqual(calls,mode==='draft'?[0,1]:[0]);
   assert.deepEqual(opened,mode==='main'?['a']:[]);
   assert.equal(list.partial.value,mode==='failed');
 }
});
test('自动恢复时先让当前授权核验完成，再发其余分类，切换搜索中止旧任务',async t=>{
 for(const cancel of [false,true]){
   const checking=ref(true),calls=[];
   const store={read:()=>({selected:'a',first:'a',top:0,pages:1}),readPreview:()=>[entry('a')],write:()=>{}};
   const {list,session}=setup(t,async()=>result(['a','b']),{
     positionStore:()=>store,checkingHistory:()=>checking.value,
     reader:ref(async id=>{calls.push(id);return {group:'main'}}),
     restoreSelection:async row=>{session.value=row.primaryKey;await nextTick()}
   });
   const work=list.load();
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(calls,['a']);
   if(cancel)list.query.value='other';
   else checking.value=false;
   await work;
   assert.deepEqual(calls,cancel?['a']:['a','b']);
 }
});
test('实时目录重新分组替换节点时，保持可见选中行的位置',async t=>{
 let saved={selected:'b',first:null,top:80,pages:1};
 const store={read:()=>saved,readPreview:()=>['a','b'].map(entry),write:value=>{saved=value}};
 const {list,session}=setup(t,async()=>result(['new','a','b']),{
   positionStore:()=>store,restoreSelection:r=>{session.value=r.primaryKey}
 });
 const el={scrollTop:0,clientHeight:150,scrollHeight:500,getBoundingClientRect:()=>({top:0}),
   querySelectorAll(){
     const cached=list.cachedHistory.value;
     return ['a','b'].map((id,i)=>({dataset:{historyId:id},get isConnected(){return cached===list.cachedHistory.value},
       getBoundingClientRect(){
         const top=80+i*50+(cached?0:i?40:10)-el.scrollTop;
         return {top,bottom:top+40};
       }}));
   }};
 list.historyList.value=el;
 await list.load();
 assert.equal(session.value,'b');
 assert.equal(el.querySelectorAll()[1].getBoundingClientRect().top,50);
 assert.equal(el.scrollTop,120);
});
test('历史组件在宽限期内就绪不启动兼容组件，缺失时只启动一次',async t=>{
 for(const ready of [true,false]){
   const scope=effectScope(),reader=ref(null);
   t.after(()=>scope.stop());
   let start,timer,fallbacks=0,reads=0;
   const create=runInNewContext(source.replaceAll('export function','function')+'\nsessionDirectory',{
     ref,shallowRef,computed,watch,nextTick,AbortController,
     setTimeout:(fn,ms)=>{if(ms===5000)timer=fn;return ms},clearTimeout:()=>{},
     usePanelOperation:()=>({}),onMounted:fn=>{start=fn},onBeforeUnmount:()=>{}
   });
   const list=scope.run(()=>create({reader,session:ref(null),data:ref({agentId:'a'}),standalone:ref(false),
     instance:{memberContext:async()=>({data:{read:async()=>{reads++;return result([])}}})},
     readDraftIndex:async()=>async()=>[],enablePreview:()=>{fallbacks++}}));
   start();
   assert.equal(fallbacks,0);
   if(ready)reader.value=async()=>({group:'main'});
   await nextTick();
   timer();
   await new Promise(resolve=>setImmediate(resolve));
   assert.equal(fallbacks,ready?0:1);
   assert.equal(reads,1);
   assert.equal(list.failure.value,'');
 }
});
test('身份确认后先恢复列表再启动空白聊天，目录无需等待正文',async t=>{
 let identify,complete;
 const identity=new Promise(resolve=>{identify=resolve});
 const pending=new Promise(resolve=>{complete=resolve});
 const events=[];
 const {list}=setup(t,()=>pending,{positionStore:()=>identity,
   previewReady:()=>events.push([list.cachedHistory.value,list.historySelected.value])});
 const work=list.load();
 await nextTick();assert.deepEqual(events,[]);
 identify({read:()=>({selected:'a',first:'a',top:0,pages:1}),readPreview:()=>[entry('a')]});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,[[true,'a']]);
 complete(result(['a']));
 await work;
});

test('只隐藏核实为空的记录，保留搭建记录和未命名的普通提问',async t=>{
 const page=result(['empty','first','question','normal']);
 for(const r of page.value.rows.slice(0,3))r.label='未命名会话';
 const {list}=setup(t,async()=>page,{
   reader:ref(async id=>({group:'main',firstKind:id==='normal'||id==='question'?'main':undefined})),
   inspectHistory:async row=>row.primaryKey==='empty'?{empty:true}:{label:row.primaryKey==='first'?'已存搭建':'北京有多少站？'}
 });
 await list.load();
 assert.deepEqual(Array.from(list.grouped.value.flatMap(x=>x[1]),r=>r.label),['已存搭建','北京有多少站？','normal']);
});
test('布局清理仅接受完整空记录或唯一匹配的结束轮次，不删并发内容',()=>{
 const safe=runInNewContext(source.replaceAll('export function','function')+'\nlayoutHistorySafe');
 const task={sid:'s',agent:'a'},empty={session:{id:'s',agentId:'a'},messages:[],runs:[]};
 assert.ok(safe(empty,task));
 for(const other of [{hasMore:true},{page:{olderCursor:'x'}},{pendingQuestions:[{}]},{messages:undefined},{runs:[{status:'running'}]}])
   assert.equal(safe({...empty,...other},task),false);
 const m={id:'m',runId:'r',message:{role:'user',content:'本次布局'}};
 const h={...empty,messages:[m],runs:[{id:'r',status:'stopped'}]};
 assert.equal(safe(h,task),false);
 assert.ok(safe(h,{...task,question:'本次布局'}));
 const known={...task,receipt:{runId:'r',messageId:'m'}};
 assert.ok(safe(h,known));
 assert.equal(safe(empty,known),false);
 assert.equal(safe({...h,messages:[m,m]},known),false);
 assert.equal(safe({...h,runs:[{id:'r',status:'running'}]},known),false);
 assert.equal(safe(h,{...known,agent:'other'}),false);
});

test('身份待定时首屏目录并行，草稿索引等待核验，命中目标页不抢读尾页',async t=>{
 let verify,release,approve;
 const identity=new Promise(resolve=>{verify=resolve});
 const first=new Promise(resolve=>{release=resolve});
 const check=new Promise(resolve=>{approve=resolve});
 const order=[];
 const {list,session}=setup(t,async(_,params)=>{
   order.push(params.cursor||'first');
   return params.cursor?result(['b']):first;
 },{
   positionStore:()=>{order.push('identity');return identity},
   previewReady:restoring=>order.push(restoring?'resume':'blank'),
   readDraftIndex:async()=>{order.push('index');return async()=>[]},
   reader:ref(async id=>{if(id==='a')await check;return {group:'main'}}),
   restoreSelection:row=>{session.value=row.primaryKey;order.push('open')}
 });
 const work=list.load();
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 await flush();assert.deepEqual(order,['identity','first']);
 verify({read:()=>({selected:'a',pages:2}),readPreview:()=>[entry('a')]});
 await flush();assert.deepEqual(order,['identity','first','resume','index']);
 release(result(['a'],'tail'));await flush();
 assert.equal(order.includes('tail'),false);assert.equal(session.value,null);
 approve();await work;
 assert.deepEqual(order.slice(-2),['open','tail']);
 assert.equal(list.listed().join(),'a,b');
});

test('身份返回前切换搜索，旧目录不再启动文件读取或打开预览',async t=>{
 let verify,files=0,shown=0;
 const pending=new Promise(resolve=>{verify=resolve});
 const {list}=setup(t,async()=>result(['a']),{
   positionStore:()=>pending,
   readDraftIndex:async()=>{files++;return async()=>[]},
   previewReady:()=>{shown++}
 });
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 list.query.value='other';
 await nextTick();
 verify({read:()=>({selected:'a'}),readPreview:()=>[entry('a')]});
 await work;
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(files,0);assert.equal(shown,0);assert.equal(list.cachedHistory.value,false);
});

test('旧链接未列在目录内也能保存当前工作区，不为其他会话保存位置',async t=>{
 let saved=null;
 const {list,session}=setup(t,async()=>result(['a']),{
   positionStore:()=>({read:()=>saved,write:value=>{saved=value}})
 });
 session.value='outside';
 await nextTick(); // 先让切换监听器取消上一轮目录请求。
 await list.load();
 const view={open:false,fold:false,width:380,scroll:12,turns:1};
 list.saveWorkspace('outside',view);
 assert.equal(saved.selected,'outside');
 assert.equal(saved.first,null);
 assert.equal(saved.workspace,view);
 list.saveWorkspace('a',{...view,open:true});
 assert.equal(saved.workspace.open,false);
 assert.deepEqual([...list.listed()],['a']);
});

test('滚动值为零时目录顶部新增记录仍锁定原可见选中行',async t=>{
 const store={read:()=>({selected:'b',first:null,top:0,pages:1}),readPreview:()=>['a','b'].map(entry),write:()=>{}};
 const {list,session}=setup(t,async()=>result(['new','a','b']),{
   positionStore:()=>store,restoreSelection:r=>{session.value=r.primaryKey}
 });
 const el={scrollTop:0,clientHeight:200,scrollHeight:500,getBoundingClientRect:()=>({top:0}),
   querySelectorAll(){
     const cached=list.cachedHistory.value;
     return (cached?['a','b']:['new','a','b']).map((id,i)=>({dataset:{historyId:id},get isConnected(){return cached===list.cachedHistory.value},
       getBoundingClientRect(){const top=42+i*40-el.scrollTop;return {top,bottom:top+40}}}));
   }};
 list.historyList.value=el;
 await list.load();
 assert.equal(session.value,'b');
 assert.equal(el.scrollTop,40);
 assert.equal(el.querySelectorAll()[2].getBoundingClientRect().top,82);
});

test('选中行移到顶部时补偿负滚动位置，主动滚动消耗补偿，搜索清理',async t=>{
 const store={read:()=>({selected:'b',first:'b',top:153,offset:89,pages:1}),readPreview:()=>[entry('b')],write:()=>{}};
 const {list,session}=setup(t,async()=>result(['b']),{
   positionStore:()=>store,restoreSelection:row=>{session.value=row.primaryKey}
 });
 const el={scrollTop:0,clientHeight:200,scrollHeight:520,style:{},getBoundingClientRect:()=>({top:0}),
   querySelectorAll(){
     const cached=list.cachedHistory.value;
     return [{dataset:{historyId:'b'},get isConnected(){return cached===list.cachedHistory.value},
       getBoundingClientRect(){const top=(cached?242:42)+(parseFloat(el.style.paddingTop)||0)-el.scrollTop;return {top,bottom:top+40}}}];
   }};
 list.historyList.value=el;
 await list.load();
 assert.equal(el.scrollTop,0);
 assert.equal(el.style.paddingTop,'47px');
 assert.equal(el.querySelectorAll()[0].getBoundingClientRect().top,89);
 el.scrollTop=20;list.historyScrolled();
 assert.equal(el.style.paddingTop,'27px');
 assert.equal(el.querySelectorAll()[0].getBoundingClientRect().top,69);
 list.query.value='other';await nextTick();assert.equal(el.style.paddingTop,'');
});

test('深页定位使用实时同 ID 结果，第二页未返回时已打开，完整目录仍按分页顺序',async t=>{
 let release;
 const middle=new Promise(resolve=>{release=resolve});
 const calls=[],lookups=[],opened=[];
 const store={read:()=>({selected:'target',pages:3}),readPreview:()=>[entry('target')],
   classification:id=>id==='hidden'?{group:'edit',firstKind:'edit'}:undefined};
 const {list,session}=setup(t,async(_,params)=>{
   if(params.search){
     assert.equal(params.search,'target');
     const response=result(['other','target']);
     response.value.rows[0].label='target';
     return response;
   }
   return params.cursor==='1'?middle:params.cursor?result(['target']):result(['hidden','a'],'1');
 },{
   positionStore:()=>store,readDraftIndex:async()=>async id=>{lookups.push(id);return []},
   reader:ref(async id=>{calls.push(id);return {group:'main',firstKind:'main'}}),
   restoreSelection:row=>{opened.push(row.primaryKey);session.value=row.primaryKey}
 });
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(opened,['target']);assert.deepEqual(calls,['target']);
 release(result(['b'],'2'));await work;
 assert.deepEqual(lookups,['target','a','b']);
 assert.equal(list.listed().join(),'hidden,a,b,target');
 assert.equal(list.grouped.value.flatMap(g=>g[1]).map(row=>row.primaryKey).join(),'a,b,target');
 assert.deepEqual(opened,['target']);
});
test('深页搜索不拖慢顺序分页，不凭同名、错域智能体或内部操作打开，拒绝访问即清预览',async t=>{
 for(const mode of ['slow','other','agent','edit','forbidden','network']){
   let release;
   const pending=new Promise(resolve=>{release=resolve});
   const store={read:()=>({selected:'target',pages:3}),readPreview:()=>[entry('target')]};
   const opened=[];
   const {list}=setup(t,async(_,params)=>{
     if(params.search){
       if(mode==='slow')return pending;
       if(mode==='network')throw Error('offline');
       if(mode==='forbidden')return {status:'forbidden'};
       const response=result([mode==='other'?'other':'target']);
       response.value.rows[0].label='target';
       if(mode==='agent')response.value.rows[0].fields.agentId='other';
       return response;
     }
     if(params.cursor==='1')await new Promise(resolve=>setImmediate(resolve));
     return params.cursor==='1'?result(['b'],'2'):params.cursor?result(['c']):result(['a'],'1');
   },{positionStore:()=>store,reader:ref(async()=>({group:mode==='edit'?'edit':'main'})),
     restoreSelection:row=>opened.push(row.primaryKey)});
   await list.load();release(result(['target']));
   await new Promise(resolve=>setImmediate(resolve));
   assert.deepEqual(opened,[],mode);assert.equal(list.cachedHistory.value,false);
   if(mode==='forbidden')assert.equal(list.listed().length,0);
 }
});
test('身份核验后仅按实时精确命中行启动深页恢复，首页挂起仍可恢复',async t=>{
 let identify,release;
 const identity=new Promise(resolve=>{identify=resolve});
 const first=new Promise(resolve=>{release=resolve});
 const calls=[];
 const {list,session}=setup(t,async(_,p)=>{
   calls.push(p.search||'first');
   return p.search?result(['target']):first;
 },{positionStore:()=>identity,restoreSelection:row=>{session.value=row.primaryKey}});
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,['first']);assert.equal(session.value,null);
 identify({read:()=>({selected:'target',pages:3}),readPreview:()=>[entry('target')]});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,['first','target']);assert.equal(session.value,'target');
 release(result(['target']));await work;
 assert.equal(list.listed().join(),'target');
});

test('首屏按原顺序显示已核验记录，慢分类超时只补试一次',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let reads=0;
 const {list}=setup(t,async()=>{reads++;return result(['first','edit','slow','last'])},{
   reader:ref(async id=>id==='slow'?new Promise(()=>{}):{group:id==='edit'?'edit':'main'})
 });
 const first=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(list.grouped.value.flatMap(g=>g[1]).map(r=>r.primaryKey).join(),'first');
 t.mock.timers.tick(20000);await first;
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,2);
 t.mock.timers.tick(20000);await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,2);
 assert.match(list.failure.value,/超时/);
 assert.equal(list.grouped.value.flatMap(g=>g[1]).map(r=>r.primaryKey).join(),'first');
});

test('直达历史时首轮侧栏读取等待正文核验，核验结束自动恢复',async t=>{
 const checking=ref(true),calls=[];
 const {list}=setup(t,async()=>{calls.push('rows');return result(['a'])},{
   initialSession:'a',checkingHistory:()=>checking.value,
   readDraftIndex:async()=>{calls.push('drafts');return async()=>[]}
 });
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,[]);
 checking.value=false;
 await work;
 assert.deepEqual(calls.sort(),['drafts','rows']);
});

test('直达会话保留账号监听与工作区恢复，核验中不挂载缓存列表',async t=>{
 const checking=ref(true),calls=[];
 const store={read:()=>({selected:'a',workspace:{zoom:5}}),readPreview:()=>{calls.push('preview');return [entry('a')]},write:()=>{}};
 const {list}=setup(t,async()=>result(['a']),{
   initialSession:'a',checkingHistory:()=>checking.value,
   positionStore:()=>{calls.push('account');return store}
 });
 const work=list.load();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls,['account']);
 assert.equal(list.workspace.value.zoom,5);
 checking.value=false;
 await work;
 assert.deepEqual(list.listed().map(String).join(','),'a');
});
