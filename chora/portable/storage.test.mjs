import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openEditor,manageMap} from './storage.mjs';
import {parseReference,entryRoot,digest,portablePlan,resourceKey} from './protocol.mjs';
import {installEditor} from './install.mjs';
import {components} from './registration.mjs';
import {catalogue,navigation,editorFixture} from './catalogue-fixture.mjs';
const plan={version:'chora-map-v1',title:'站点分布',layers:[{id:'pin',source:'sites',type:'Point',map:'map',color:'#124567'}],
 maps:[{id:'map',source:'sites'}],sources:[{kind:'ontology',id:'sites',type:'site',key:'id',x:'x',y:'y',
 display:{labels:{id:'编号',x:'经度',y:'纬度'}}}],nodes:[],links:[],filterBindings:[],relations:[]};
const check=async p=>portablePlan(p);
async function fixture(registered=true){
 const owner={domainId:'domain',id:'alice'},session=randomUUID(),run=randomUUID(),file=randomUUID();
 const text=JSON.stringify(plan),sha=await digest(text);
 const ref=[session,run,'abcdefab-001',sha].join('.');
 const state={owner,allow:true,enter:true,resources:new Map(),writes:[],text,
   artifact:{runId:run,sessionId:session,id:file,sha256:sha,path:parseReference(ref).path}};
 const missing=status=>{throw Object.assign(Error('denied'),{status})};
 if(registered){editorFixture(state.resources);state.app=navigation(state.resources,true).data[0].id}
 const create=catalogue(state.resources,state.writes,owner);
 async function api(path,{method='GET',body}={}){
   if(path.startsWith('/api/product-projections?'))return {items:[...state.resources.values()].flatMap(x=>x.projection?[x.projection]:[])};
   if(path==='/api/dashboards')return {data:state.boards??[]};
   if(path.endsWith('/user/getCur'))return {data:structuredClone(owner)};
   if(path.endsWith('/component-packages/chora-editor'))return {components};
   if(path==='/api/data-query/platform/applications?purpose=navigation')return navigation(state.resources,state.allow);
   if(path.startsWith(entryRoot+'resolve-entry?')&&state.fail!=='resolve-entry')return state.enter?{data:{applicationId:state.app}}:missing(403);
   if(path.startsWith('/api/assistant/')){
     if(state.expired)return missing(403);
     return path.endsWith('/content')?state.text:{artifact:state.artifact};
   }
   if(state.fail&&path.includes(state.fail))return missing(503);
   if(path.startsWith('/api/panel-operations/')||path.startsWith('/api/app-builder/projects/')){
     const reply=create(path,method,body,state.confirmation);
     if(reply.outcome)state.app=reply.outcome.data.id;
     return reply;
   }
   if(method==='GET')return structuredClone(state.resources.get(path))??missing(404);
   assert.equal(method,'PUT');
   assert(path.startsWith('/api/product-'));
   state.writes.push(path);
   const kind=path.includes('projections')?'projection':'panel';
   const id=path.split('/').at(-1),prior=state.resources.get(path)?.[kind];
   if((prior?.revision??0)!==body.revision)return missing(409);
   const record={[kind]:{...structuredClone(body),ownerId:owner.id,domainId:owner.domainId,id,editable:true,revision:body.revision+1}};
   state.resources.set(path,record);
   if(state.lost)return missing(503);
   return structuredClone(record);
 }
 return {api,state,ref,open:()=>openEditor(api,ref)};
}

test('保存与两个发布目标在写入前仍核对页面，等待期间页面变化不会落盘',async()=>{
 const f=await fixture(),a=await f.open();
 const stale=()=>{throw Error('页面变化')};
 await assert.rejects(a.save(plan,check,stale),/页面变化/);
 assert.deepEqual(f.state.writes,[]);
 await a.save(plan,check);
 for(const target of ['geo','dashboard'])await assert.rejects(a.publish(plan,check,target,stale),/页面变化/);
 assert.equal(f.state.writes.length,1);
 assert.equal(a.live,null);assert.equal(a.board,null);
});
test('正式缩略图在已核对版本上调用，单独保存草稿时不触发',async()=>{
 const f=await fixture(),images=[];
 const data={sites:[{id:'a',x:116,y:40}]};
 const editor=await openEditor(f.api,f.ref,undefined,{
   async onRelease(ref,saved,rows){
     const current=await f.api('/api/product-projections/'+editor.ids.live);
     assert.equal(current.projection.revision,saved.revision);
     assert.deepEqual(rows,data);
     images.push({ref,revision:saved.revision,color:saved.plan.layers[0].color});
   }
 });
 const validate=async()=>({data});
 const ref='live-'+editor.ids.live.slice('chora-map-'.length,-'-live'.length);
 await editor.save(plan,validate);
 assert.deepEqual(images,[]);
 await editor.publish(plan,validate);
 assert.deepEqual(images,[{ref,revision:1,color:'#124567'}]);
 const next={...plan,layers:[{...plan.layers[0],color:'#2457e6'}]};
 await editor.save(next,validate);
 assert.equal(images.length,1);
 await editor.publish(next,validate);
 assert.deepEqual(images.at(-1),{ref,revision:2,color:'#2457e6'});
});
test('打开预览不写入，原始字节、会话、运行、路径、摘要和可读权限分别检查',async()=>{
 const f=await fixture();
 assert.deepEqual((await f.open()).original,plan);
 for(const field of ['runId','sessionId','path','sha256']){
   const old=f.state.artifact[field];
   f.state.artifact[field]='other';await assert.rejects(f.open(),/地图附件/);f.state.artifact[field]=old;
 }
 f.state.text+=' ';await assert.rejects(f.open(),/摘要/);
 f.state.expired=true;await assert.rejects(f.open(),{status:403});
 assert.deepEqual(f.state.writes,[]);
});
test('声明不携带行、脚本、凭据或非直接来源，阻止目录穿越',async()=>{
 for(const bad of ['../bad','a/b','draft-ab',null])assert.throws(()=>parseReference(bad));
 for(const bad of [{datasets:{}},{spatialProject:'other'},{metadata:{script:'x'}},{metadata:{credentials:'example'}},
   {sources:plan.sources.map(s=>({...s,kind:'snapshot'}))}])assert.throws(()=>portablePlan({...plan,...bad}));
});
test('每个账号及域使用不同草稿，保存前再次检查身份与权限',async()=>{
 const f=await fixture(),a=await f.open();
 const keys=await Promise.all([['domain','alice'],['domain','bob'],['another','alice']].map(
   ([domainId,id])=>resourceKey(f.ref,{domainId,id})));
 assert.equal(new Set(keys).size,3);
 f.state.owner.id='bob';await assert.rejects(a.save(plan,check),/身份/);
 f.state.owner.id='alice';f.state.allow=false;await assert.rejects(a.save(plan,check),/入口|权限/);
 assert.equal(f.state.writes.length,0);
});
test('只有最近回读的私有版本可以发布，重新核对数据读取，拒绝覆盖和重复提交',async()=>{
 const f=await fixture(),a=await f.open(),b=await f.open();
 await assert.rejects(a.publish(plan,check),/先保存/);
 await a.save(plan,check);
 await assert.rejects(b.save(plan,check),/版本/);
 await assert.rejects(a.save({...plan,sources:plan.sources.map(s=>({...s,type:'other'}))},check),/来源/);
 await assert.rejects(a.publish({...plan,title:'其它'},check),/先保存/);
 await assert.rejects(a.publish(plan,async()=>{throw Error('主键变更')}),/主键/);
 assert.equal(f.state.writes.length,1);
 f.state.enter=false;
 assert.equal((await a.publish(plan,check)).accessible,false);
 assert.equal(f.state.writes.length,2);
 await a.publish(plan,check);assert.equal(f.state.writes.length,2);
 const next={...plan,title:'新地图'};
 await a.save(next,check);assert.deepEqual(a.live.plan,plan);
 f.state.expired=true;
 const c=await openEditor(f.api,a.ids.address.split('=')[1]);
 assert.deepEqual(c.original,next);
 assert.equal((await c.publishedEntry()).accessible,false);
 f.state.enter=true;
 assert.deepEqual(await c.publishedEntry(),{path:c.ids.view,revision:1,accessible:true});
 assert.equal(f.state.writes.length,3);
 assert.equal((await c.publish(next,check)).revision,2);
 await assert.rejects(a.publish(next,check),/版本/);
 assert.equal(f.state.writes.length,4);
});
test('请求回执丢失需核实，入口核对中断后按原身份继续',async()=>{
 const f=await fixture(),a=await f.open();
 f.state.lost=true;await assert.rejects(a.save(plan,check),{status:503});
 f.state.lost=false;await assert.rejects(a.save(plan,check),/版本/);
 const b=await f.open();
 f.state.fail='resolve-entry';await assert.rejects(b.publish(plan,check),{status:503});
 f.state.fail=null;
 assert.equal((await b.publish(plan,check)).revision,1);
 assert.equal(f.state.writes.length,2);
});
test('只读预检、重复登记、同名冲突均不覆盖',async()=>{
 const f=await fixture(false);
 const apply=flag=>installEditor(f.api,f.state.owner,flag);
 assert.equal((await apply(false)).registered,false);
 assert.deepEqual(f.state.writes,[]);
 assert.equal((await apply(true)).canEnter,true);
 assert.equal((await apply(true)).registered,true);
 assert.equal(f.state.writes.length,4);
 f.state.resources.get(f.state.writes[0]).projection.ownerId='another';
 await assert.rejects(apply(true),/停止/);assert.equal(f.state.writes.length,4);
});
test('原生新建应用需要额外确认时不提交，不触碰原业务权限',async()=>{
 const f=await fixture(false);
 f.state.confirmation='impact';
 await assert.rejects(installEditor(f.api,f.state.owner,true),/额外核对/);
 assert.equal(f.state.app,undefined);
 assert.deepEqual(f.state.writes,['/api/product-projections/chora-editor-map','/api/product-panels/chora-editor']);
});

test('一份草稿独立更新地图和应用内仪表盘，保留旧版配置且不登记新应用',async()=>{
 const f=await fixture(),a=await f.open();
 await a.save(plan,check);
 const first=await a.publish(plan,check,'dashboard');
 assert.equal(first.path,a.ids.dashboard);
 assert.equal(first.list,a.ids.address.replace('draft-','apps-'));
 assert.equal(first.revision,1);
 assert.equal(a.live,null);
 await a.publish(plan,check,'dashboard');
 assert.equal(f.state.writes.length,2);
 await a.publish(plan,check);
 assert.deepEqual(a.live.plan,plan);
 const next={...plan,title:'新版仪表盘'};
 await a.save(next,check);await a.publish(next,check,'dashboard');
 assert.equal(a.board.revision,2);
 assert.equal(a.live.revision,1);
 assert.deepEqual(a.live.plan,plan);
 assert.equal((await a.publish(next,check)).path,a.ids.view);
 assert.equal(a.live.revision,2);
 assert.notEqual(a.ids.dashboard,a.ids.view);
 assert(f.state.writes.every(p=>p.startsWith('/api/product-projections/')));
 await assert.rejects(a.publish(next,check,'native'),/位置无效/);
 assert.equal(f.state.writes.length,6);
});

test('2.6.1 旧面板名称与地图描述可原位预检，不接受其他描述或被修改的绑定',async()=>{
 const f=await fixture(false);
 const initial=await installEditor(f.api,f.state.owner,true);
 const {projection}=f.state.resources.get(f.state.writes[0]);
 const {panel}=f.state.resources.get(f.state.writes[1]);
 const before=f.state.writes.length;
 projection.name=projection.description=panel.name='Chora 地图编辑器';
 assert.equal(panel.description,'Chora 地图');
 const verify=()=>installEditor(f.api,f.state.owner,false,initial.editor);
 assert.equal((await verify()).canEnter,true);
 panel.description='其他业务';
 await assert.rejects(verify(),/已有不同的 panel/);
 panel.description='Chora 地图';
 projection.componentId='other:editor';
 await assert.rejects(verify(),/已有不同的 projection/);
 assert.equal(f.state.writes.length,before);
});

test('新来源与地图、看板同名时自动编号，更新保留原入口，不碰旧成果',async()=>{
 const f=await fixture(),a=await f.open();
 await a.save(plan,check);
 const original=await a.publish(plan,check);
 const old=structuredClone(f.state.resources);
 f.state.boards=[{name:plan.title+'(2)'}];
 const ref=f.ref.replace(f.state.artifact.runId,randomUUID());
 const b=await openEditor(f.api,ref,plan);
 const d=await b.save(plan,check);
 assert.equal(d.plan.title,plan.title+'（3）');
 assert.notEqual(a.ids.draft,b.ids.draft);
 const next=await b.publish(d.plan,check);
 assert.notEqual(next.path,original.path);
 const edited={...d.plan,layers:[{...d.plan.layers[0],color:'#ffcc00'}]};
 assert.equal((await b.save(edited,check)).plan.title,d.plan.title);
 assert.equal((await b.publish(edited,check)).path,next.path);
 for(const [k,v] of old)assert.deepEqual(f.state.resources.get(k),v);
});

test('私有地图目录：改名、复制、发布、取消、重发与受保护删除',async()=>{
 const f=await fixture(),a=await f.open();
 const key=a.ids.draft.slice('chora-edit-'.length);
 const row={key,mine:true,editable:true,ref:'draft-'+key,revision:1};
 const api=async(path,options)=>{
   if(options?.method!=='DELETE')return f.api(path,options);
   const [endpoint,rev]=path.split('?revision=');
   const current=f.state.resources.get(endpoint);
   assert.equal(current.projection.revision,Number(rev));
   f.state.resources.delete(endpoint);
   return {success:true};
 };
 const manage=(record,action,title)=>manageMap(api,record,action,title,check,'a'.repeat(32));
 await a.save(plan,check);
 await assert.rejects(manage({...row,mine:false},'发布'),/无权/);
 const copy=await manage(row,'复制');
 assert.equal(copy.plan.title,'站点分布（2）');
 assert.equal(copy.revision,1);
 assert.equal((await manage(row,'发布')).revision,1);
 await assert.rejects(manage(row,'删除草稿'),/版本/);
 row.liveRevision=1;
 await assert.rejects(manage(row,'删除草稿'),/关联/);
 assert.equal((await manage(row,'重命名','站点')).revision,2);
 await assert.rejects(manage(row,'重新发布'),/版本/);
 row.revision=2;
 assert.equal((await manage(row,'重新发布')).revision,2);
 const published={...row,ref:'live-'+key,liveRevision:2};
 await manage(published,'取消发布');
 assert.equal((await f.open()).live,null);
 row.liveRevision=undefined;
 assert.equal((await manage(row,'发布')).revision,1);
 await manage({...published,revision:1,liveRevision:1},'取消发布');
 await manage(row,'删除草稿');
 assert.equal((await f.open()).draft,null);
});

test('工作区并行校验入口和身份，拒绝写权限时保留只读地图',async()=>{
 const {api,state,ref}=await fixture(false);
 state.allow=false;
 const app='app-private',path='/applications/'+app+'/workbench';
 const started=[];
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 const delayed=async url=>{
   started.push(url);
   await gate;
   if(url===entryRoot+'catalogue/'+app)return {data:{id:app,panelUses:[{id:'workbench',path,panelId:'chora-spatial-workbench'}]}};
   return api(url);
 };
 const ready=openEditor(delayed,ref,undefined,{workspaceApp:app});
 const opening=[...started];
 release();
 const result=await ready;
 assert.deepEqual(opening.sort(),['/api/data-query/user/getCur',entryRoot+'catalogue/'+app,entryRoot.slice(0,-1)+'?purpose=navigation'].sort());
 assert.equal(result.editable,false);
 assert.equal(result.ids.home,path);
 assert.equal(started.filter(url=>url.endsWith('?purpose=navigation')).length,1);
 assert.deepEqual(state.writes,[]);
});

test('会话预览避让三维柱，手动将点移到前面后保存、发布和重开保持人工顺序',async()=>{
 const {api,state,ref}=await fixture(false);
 const app='app-private',path='/applications/'+app+'/workbench';
 const query=(url,options)=>url===entryRoot+'catalogue/'+app?
   {data:{id:app,panelUses:[{id:'workbench',path,panelId:'chora-spatial-workbench'}]}}:api(url,options);
 const column={...plan.layers[0],type:'Column',id:'bars',measure:'x'};
 const requested={...plan,layers:[column,plan.layers[0]]};
 state.text=JSON.stringify(requested);
 state.artifact.sha256=await digest(state.text);
 const key=ref.split('.').slice(0,3).concat(state.artifact.sha256).join('.');
 const open=()=>openEditor(query,key,undefined,{workspaceApp:app,workspace:true});
 const a=await open();
 assert.deepEqual(a.original.layers.map(l=>l.id),['pin','bars']);
 assert.deepEqual(state.writes,[]);
 await a.save(requested,check);
 await a.publish(requested,check,'geo');
 const b=await open();
 assert.deepEqual(b.original.layers,requested.layers);
 assert.deepEqual(b.live.plan.layers,requested.layers);
});
