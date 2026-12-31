import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
// The component package consumes the host's Vue, never its own copy.
const vue=new URL('../node_modules/vue/index.mjs',import.meta.url).href;
const loader=registerHooks({resolve(id,ctx,next){return next(id==='vue'?vue:id,ctx)}});
const {nextTick,reactive,ref}=await import(vue);
const {boundRows,historyFor,projectEditor,compareDraft,compatibleScope,readProjectRows}=await import('./multi/project.mjs');
const {createState}=await import('./multi/state.mjs');
const {previewChanges}=await import('./multi/suggestions.mjs');
const {sharingLink}=await import('./multi/sharing.mjs');
loader.deregister();

test('official links preserve the deployment path and respect the catalogue opening mode',()=>{
  const appId='app-spatial-example',path='/applications/'+appId+'/map';
  const location=new URL('https://example.org/platform/?private=discard#/app-builder?app=other');
  const release={appId,path,revision:2,standalone:'#'+path+'?standalone=1'};
  assert.equal(sharingLink(appId,release,location),'https://example.org/platform/#'+path+'?standalone=1');
  assert.equal(sharingLink(appId,{...release,standalone:null},location),'https://example.org/platform/#'+path);
  assert.throws(()=>sharingLink(appId,{...release,appId:'other'},location));
  assert.throws(()=>sharingLink(appId,{...release,revision:null},location));
  assert.throws(()=>sharingLink(appId,{...release,standalone:'https://other.example/'},location));
});

test('live projections expose only verified aliases and distinguish missing fields from null',()=>{
  const source={fields:{code:'serial',ticket:'work_order'},key:'code'};
  assert.deepEqual(boundRows(source,[{primaryKey:'U1',fields:{work_order:null,hidden:'hidden'}}]),[{code:'U1',ticket:null}]);
  assert.throws(()=>boundRows(source,[{primaryKey:'U1',fields:{}}]),/字段不可读/);
  assert.throws(()=>boundRows({},[]),/缺少本体字段/);
});
test('draft history groups one edit, restores a removed layer and drops a stale redo branch',async()=>{
  const p=reactive({layers:[{id:'one'}],title:'Initial'});
  const h=historyFor({p,active:ref(),reset(){}});
  p.layers.pop();p.title='Empty';await nextTick();
  h.back();await nextTick();
  assert.equal(p.layers[0].id,'one');assert.equal(p.title,'Initial');
  h.forward();await nextTick();assert.equal(p.layers.length,0);
  h.back();await nextTick();p.title='New';await nextTick();
  assert(!h.canForward.value);assert(h.canBack.value);h.stop();
});

test('individual changes produce separate previews without mutating or saving the base',()=>{
  const plan={version:'chora-map-v1',title:'Sites',maps:[{id:'map',source:'s'}],sources:[{id:'s',type:'Sites',kind:'ontology',key:'code'}],
    layers:[{id:'points',name:'Sites',map:'map',type:'Point',source:'s'}],nodes:[],relations:[],filterBindings:[],links:[],controls:[],panels:[]};
  const chart={section:'nodes',insert:{id:'pie',name:'Status',source:'s',component:'ChoraPie',config:{dimension:'status',operation:'COUNT'}},
    binding:{from:'pie',scope:'source'}};
  const overlay={section:'layers',insert:{...plan.layers[0],id:'active',where:'status',equals:'ACTIVE',color:'#ff0000'}};
  assert.equal(previewChanges(plan,[overlay]).nodes.length,0);
  assert.equal(previewChanges(plan,[chart]).layers.length,1);
  const both=previewChanges(plan,[chart,overlay]);
  assert.deepEqual([both.layers.length,both.nodes.length,both.filterBindings.length],[2,1,1]);
  assert.deepEqual([plan.layers.length,plan.nodes.length,plan.filterBindings.length],[1,0,0]);
  assert.throws(()=>previewChanges(plan,[{target:'points',fields:{source:'other'},remove:[]}]),/无效/);
  assert.throws(()=>previewChanges(plan,[{section:'sources',insert:{}}]),/不支持/);
});

function draftHarness(t,respond){
  const route='/api/app-builder/spatial/projects/app-spatial-'+'a'.repeat(32);
  const base={version:'chora-map-v1',spatialProject:route.split('/').at(-1),title:'A',maps:[{id:'m',source:'s'}],
    sources:[{id:'s',kind:'ontology',type:'Site',key:'id'}],layers:[{id:'layer',map:'m',source:'s',name:'Sites',type:'Point'}],
    nodes:[],links:[],filterBindings:[],relations:[],panels:[],controls:[]};
  const state={p:reactive(structuredClone(base)),message:ref(''),edit:ref(true),active:ref('layer'),reset(){}};
  const old={window:globalThis.window,location:globalThis.location};
  globalThis.location={hash:'#/app-builder?app='+base.spatialProject};
  globalThis.window=new EventTarget();
  const first={head:'a'.repeat(40),definition:base};
  const calls=[];
  async function api(path,method='GET',body){
    calls.push({path,method,body});
    if(calls.length===1)return first;
    return respond({path,method,body,base});
  }
  const editor=projectEditor(state,{projection:{editable:true}},api);
  t.after(()=>{editor.close();Object.assign(globalThis,old)});
  return {editor,state,calls,first,base};
}

test('a lost response is reconciled with one read, retaining edits made while saving',async t=>{
  let complete,stored;
  const {editor,state,calls}=draftHarness(t,async({method,body})=>{
    if(method==='PUT'){
      stored=body.definition;
      await new Promise(resolve=>{complete=resolve});
      throw new TypeError('lost');
    }
    return {status:'no-release',head:'b'.repeat(40),definition:stored};
  });
  await editor.open();state.p.title='B';
  const pending=editor.save();
  state.p.title='C';complete();await pending;
  assert.equal(editor.head.value,'b'.repeat(40));assert.equal(state.p.title,'C');
  assert(editor.dirty.value);assert(!editor.blocked.value);
  assert.deepEqual(calls.map(c=>c.method),['GET','PUT','GET']);
  state.p.title='B';assert(!editor.dirty.value);
});

test('save uncertainty blocks repeat writes until the server can be checked',async t=>{
  let offline=true;
  const {editor,state,calls}=draftHarness(t,async({base})=>{
    if(offline)throw new TypeError('network');
    return {status:'no-release',head:'a'.repeat(40),definition:base};
  });
  await editor.open();state.p.title='B';await editor.save();await editor.save();
  assert(editor.blocked.value);assert(editor.reviewing.value);
  offline=false;await editor.review();
  assert.equal(editor.comparison.value,'local');assert(!editor.blocked.value);assert(editor.dirty.value);
  assert.equal(calls.filter(c=>c.method==='PUT').length,1);
});

test('a competing edit is retained and the recovery copy uses the observed server head without overwriting it',async t=>{
  const id='app-spatial-'+'c'.repeat(32);
  let copy;
  const {editor,state,calls}=draftHarness(t,async({base,path,method,body})=>{
    if(method==='PUT')throw Object.assign(Error('conflict'),{status:409});
    if(method==='POST'){copy=body;return {appId:id}}
    if(path.endsWith(id))return {definition:{...copy.localDefinition,spatialProject:id,title:copy.name}};
    return {status:'no-release',head:'b'.repeat(40),definition:{...base,title:'Changed elsewhere'}};
  });
  await editor.open();state.p.title='Local';await editor.save();
  assert.equal(editor.comparison.value,'conflict');assert(editor.blocked.value);
  await editor.save();editor.beginCopy(true);await editor.duplicate();
  assert.equal(copy.expectedHead,'b'.repeat(40));assert.equal(copy.localDefinition.title,'Local');
  assert.equal(calls.filter(c=>c.method==='PUT').length,1);
  assert(location.hash.includes(id));
});

test('incompatible sources and cross-project responses cannot be reused for recovery',t=>{
  const {base,first}=draftHarness(t,async()=>{throw Error('not used')});
  assert.throws(()=>compareDraft(base,base,{...first,head:'partial'}));
  assert.throws(()=>compareDraft(base,base,{...first,definition:{...base,spatialProject:'other'}}));
  assert(!compatibleScope(base,{...base,sources:[]}));
  assert(!compatibleScope(base,{...base,relations:[{from:'s',to:'s'}]}));
});

test('a manual release check leaves edit mode and transient notices alone',async t=>{
  const {editor,state}=draftHarness(t,async({base})=>({status:'verified',last:{commit:'a'.repeat(40)},
    head:'a'.repeat(40),revision:2,definition:base}));
  await editor.open();state.message.value='prior';await editor.review();
  assert.equal(editor.comparison.value,'matched');
  assert.equal(state.message.value,'prior');assert(state.edit.value);
});

function linkedState(){
  return createState({version:'chora-map-v1',spatialProject:'app-spatial-'+'a'.repeat(32),title:'Sites',
    maps:[{id:'canvas',source:'sites'}],
    sources:[{id:'sites',kind:'ontology',type:'Site',key:'id',x:'x',y:'y'},
      {id:'visits',kind:'ontology',type:'Visit',key:'id'}],
    layers:[{id:'points',name:'Sites',map:'canvas',type:'Point',source:'sites'}],
    nodes:[{id:'list',source:'visits',component:'ChoraTable',config:{}}],
    relations:[{kind:'key',from:'sites',left:'id',to:'visits',right:'site',direction:'both'}],
    links:[],filterBindings:[]});
}

test('a refresh clears the old result and publishes only the current authorized sources together',async()=>{
  const state=linkedState(),old=[{id:'old',x:1,y:1}];
  await state.reload(()=>old);
  assert.equal(state.rendered.value.points.data.length,1);
  state.set('pick',{owner:'points',kind:'pick',values:['old'],field:'id',source:'sites'});
  const waiting=Promise.withResolvers(),started=Promise.withResolvers();
  const run=state.reload(source=>{
    if(source.id==='sites')return [{id:'new',x:2,y:2}];
    started.resolve();return waiting.promise;
  });
  await started.promise;
  assert.deepEqual(Object.keys(state.rows),[]);
  assert.equal(state.rendered.value.points.data.length,0);
  assert.equal(state.filters.size,0);
  waiting.reject(new Error('unavailable'));await run;
  assert.equal(state.rendered.value.points.data[0].key,'new');
  assert.equal(state.errors.visits,'unavailable');
  assert(!Object.hasOwn(state.rows,'visits'));
  await state.reload(source=>{if(source.id==='sites')throw Error('denied');return []});
  assert.equal(state.rendered.value.points.error,'数据不可用');
  assert.deepEqual(state.rows.visits,[]);
  assert(!Object.hasOwn(state.errors,'visits'));
  state.dispose();
});

test('stopping or unmounting invalidates the waiting source and never dispatches the next one',async()=>{
  for(const action of ['cancel','dispose']){
    const state=linkedState(),waiting=Promise.withResolvers(),seen=[];
    const pending=state.reload(source=>{seen.push(source.id);return waiting.promise});
    state[action]();
    assert.equal(Object.values(state.loading).some(Boolean),false);
    if(action==='cancel')await state.reload(()=>[{id:'new'}]);
    waiting.resolve([{id:'old'}]);await pending;
    assert.deepEqual(seen,['sites']);
    assert.equal(state.rows.sites?.[0]?.id,action==='cancel'?'new':undefined);
    assert.equal(state.cancelled.value,false);
    state.dispose();
  }
});

test('new refresh invalidates the previous second source before the new first read resolves',async()=>{
  const state=linkedState(),first=Promise.withResolvers(),second=Promise.withResolvers(),started=Promise.withResolvers();
  const previous=state.reload(source=>{
    if(source.id==='sites')return [];
    started.resolve();return second.promise;
  });
  await started.promise;
  const latest=state.reload(source=>source.id==='sites'?first.promise:[]);
  second.resolve([{id:'stale'}]);await previous;
  assert(!Object.hasOwn(state.rows,'visits'));assert(state.loading.visits);
  first.resolve([]);await latest;
  assert.deepEqual(state.rows.visits,[]);state.dispose();
});

test('a denied later page, field removal and transport errors never reuse SDK rows or raw errors',async()=>{
  const source={id:'sites',key:'id',fields:{id:'id',name:'title'}};
  const page={status:'ready',value:{rows:[{primaryKey:'a',fields:{title:'old'}}],hasMore:true,nextCursor:'next'}};
  const denied={status:'forbidden',reason:'private',previous:page};
  await assert.rejects(readProjectRows(source,async(_,p)=>p.cursor?denied:page),/无权读取/);
  for(const code of ['PRODUCT_FORBIDDEN','OBJECT_FORBIDDEN','FORBIDDEN'])
    await assert.rejects(readProjectRows(source,async()=>({status:'error',code,previous:page})),/无权读取/);
  await assert.rejects(readProjectRows(source,async()=>({status:'error',unreachable:true,previous:page})),/检查网络/);
  await assert.rejects(readProjectRows(source,async()=>({status:'error',code:'GRAPH_VERSION_CHANGED'})),/重新打开/);
  await assert.rejects(readProjectRows(source,async()=>{throw Error('private')}),e=>!e.message.includes('private'));
  await assert.rejects(readProjectRows(source,async()=>({status:'ready',value:{rows:[{primaryKey:'a',fields:{}}]}})),/字段不可读/);
  assert.deepEqual(await readProjectRows(source,async()=>({status:'empty'})),[]);
});

test('cancelling a pending paged read stops cursor continuation',async()=>{
  const controller=new AbortController(),waiting=Promise.withResolvers();
  let reads=0;
  const pending=readProjectRows({id:'sites',key:'id',fields:{id:'id'}},async()=>{reads++;return waiting.promise},controller.signal);
  controller.abort();
  waiting.resolve({status:'ready',value:{rows:[{primaryKey:'a',fields:{}}],hasMore:true,nextCursor:'next'}});
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(reads,1);
});

test('AI layout, component and target scope can be reviewed separately without dangling edits',()=>{
  const p={version:'chora-map-v1',title:'Review',maps:[{id:'map',source:'s'}],
    sources:[{id:'s',type:'Site',kind:'ontology',key:'id'}],layers:[{id:'pins',map:'map',source:'s',type:'Point'}],
    nodes:[{id:'old',component:'ChoraFormula',source:'s',config:{operation:'COUNT'}}],
    relations:[],links:[],panels:[],controls:[],filterBindings:[{from:'old',scope:'source'}]};
  const original=structuredClone(p);
  const insert={section:'nodes',insert:{id:'list',component:'ChoraTable',source:'s',side:'left',config:{}},binding:{from:'list',scope:'global'}};
  const focus={patches:[{target:'list',fields:{side:'left',layout:'primary'},remove:['panel']}]};
  const rule={rule:{from:'pins',scope:'targets',targets:['list']}};
  assert.throws(()=>previewChanges(p,[focus]),/目标/);
  assert.throws(()=>previewChanges(p,[rule]),/联动/);
  const next=previewChanges(p,[insert,focus,rule,{deleteNode:'old'}]);
  assert.deepEqual(next.nodes.map(n=>[n.id,n.layout]),[['list','primary']]);
  assert.deepEqual(next.filterBindings,[insert.binding,rule.rule]);
  assert.throws(()=>previewChanges(next,[{deleteNode:'list'}]),/联动/);
  assert.deepEqual(p,original);
});

test('私有地图撤销和重做图层样式保留当前方案，切换数据绑定仍清理选择',async()=>{
 const p=reactive({layers:[{id:'arc',source:'flows',type:'Arc',color:'#21e6ce'}]});
 const studio={preview:null};
 let resets=0;
 const h=historyFor({p,adapters:{studio},active:ref('arc'),reset(){resets++}});
 try{
   p.layers[0].color='#de3838';await nextTick();
   h.back();await nextTick();
   assert.equal(p.layers[0].color,'#21e6ce');
   assert.equal(h.canForward.value,true);
   h.forward();await nextTick();
   assert.equal(p.layers[0].color,'#de3838');
   assert.equal(resets,0);
   p.layers[0].source='other';await nextTick();
   h.back();await nextTick();
   assert.equal(resets,1);
   assert.equal(p.layers[0].source,'flows');
 }finally{h.stop()}
});

test('移动双图卡片、调整尺寸后撤销重做保留选择，修改默认方案仍重置',async()=>{
 const p=reactive({layers:[],nodes:[
   {id:'leftChoice',config:{initialValue:'A'}},{id:'leftCount',panel:'leftPanel'},{id:'rightCount',panel:'rightPanel'}
 ]});
 let resets=0;
 const h=historyFor({p,active:ref(),adapters:{studio:{}},reset(){resets++}});
 try{
   p.nodes=[p.nodes[0],p.nodes[2],{id:'leftCount',side:'bottom',cardStyle:{height:152}}];
   await nextTick();
   h.back();await nextTick();
   assert.equal(p.nodes[1].panel,'leftPanel');
   h.forward();await nextTick();
   assert.equal(p.nodes[2].cardStyle.height,152);
   assert.equal(resets,0);
   p.nodes[0].config.initialValue='B';await nextTick();
   h.back();await nextTick();
   assert.equal(resets,1);
   assert.equal(p.nodes[0].config.initialValue,'A');
 }finally{h.stop()}
});
