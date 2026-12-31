import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canOfferProjectEditor,openDraft,publishedRoute} from './multi/release.mjs';
import {cases,loaded,bindings} from '../evaluation/composition-v4.mjs';
import {compose} from '../geo-agent/compose.mjs';

test('正式空间应用只按目录判断编辑入口，不读取工作区或未发布内容',async()=>{
 const id='app-spatial-'+'a'.repeat(32),calls=[];
 const meta={names:{en:'Sites'},descriptions:{},icon:'globe'};
 const api=async(...args)=>{
   calls.push(args);
   return {success:true,data:args[0].includes('navigation')?[{id:'app-builder'}]:meta};
 };
 assert.equal(await canOfferProjectEditor(id,api),true);
 assert.deepEqual(calls,[['/api/data-query/platform/applications?purpose=navigation'],
   ['/api/data-query/platform/applications/catalogue/'+id+'?purpose=builder-edit']]);
});
test('未开放构建入口、应用不可维护或元数据无效均不显示编辑入口',async()=>{
 const id='app-spatial-'+'b'.repeat(32);
 let count=0;
 const unavailable=async()=>{count++;return {success:true,data:[]}};
 assert.equal(await canOfferProjectEditor(id+'/other',unavailable),false);
 assert.equal(await canOfferProjectEditor(id,unavailable),false);
 assert.equal(count,1);
 const withCatalogue=read=>path=>path.includes('navigation')?{success:true,data:[{id:'app-builder'}]}:read();
 for(const data of [null,{},[],{icon:'globe',names:{en:'x'}},{icon:'globe',names:{},descriptions:{}}])
   assert.equal(await canOfferProjectEditor(id,withCatalogue(()=>({success:true,data}))),false);
 for(const status of [403,404,503])await assert.rejects(canOfferProjectEditor(id,withCatalogue(()=>{
   throw Object.assign(Error('unavailable'),{status});
 })),{status});
});

function fixture(){
 const id='live';
 const plan=compose(cases.table,loaded,bindings);
 const record={id,revision:2,editable:true,name:'站点',visibility:'private',componentId:'chora:ChoraMap',
  config:{definition:JSON.stringify(plan)},data:{sites:{}}};
 const rows=new Map([[id,structuredClone(record)]]);
 const user={id:1,domainId:1},writes=[];
 const api=async(path,method,body)=>{
  if(path.endsWith('/getCur'))return {data:user};
  const key=path.split('/').at(-1);
  if(method==='PUT'){
   assert.equal(body.revision,rows.get(key)?.revision??0);
   writes.push(key);
   rows.set(key,{...body,id:key,editable:true,revision:body.revision+1});
  }
  if(!rows.has(key))throw Object.assign(Error('missing'),{status:404});
  return {projection:structuredClone(rows.get(key))};
 };
 return {api,record,user,rows,writes,plan:{...plan,title:'修改后的标题'}};
}
test('正式应用入口与构建入口分离，拒绝无权打开和权限撤销后的写入',async()=>{
 assert(publishedRoute('#/applications/app-geo/map?standalone=1'));
 assert(!publishedRoute('#/app-builder?app=abc'));
 const {api,record,rows,writes,plan}=fixture();
 await assert.rejects(openDraft({...record,editable:false},api),/编辑权限/);
 const work=await openDraft(record,api);
 await assert.rejects(work.publish(),/先保存/);
 rows.get(record.id).editable=false;
 await assert.rejects(work.save(plan),/权限/);
 assert.deepEqual(writes,[]);
});
test('按当前身份隔离草稿，保存不碰正式版，发布时重新检查原版本',async()=>{
 const {api,record,rows,writes,plan,user}=fixture();
 const work=await openDraft(record,api);
 const draft=await work.save(plan);
 assert.equal(draft.visibility,'private');
 assert.deepEqual(rows.get(record.id),record);
 assert.deepEqual((await openDraft(record,api)).saved,draft);
 user.id=2;assert.equal((await openDraft(record,api)).saved,undefined);
 user.id=1;
 rows.get(record.id).revision++;
 await assert.rejects(work.publish(),/正式版本/);
 await assert.rejects(work.save(plan),/正式版本/);
 assert.deepEqual(writes,[draft.id]);
});
test('不得发布已被他人修改的草稿或覆盖来源，原有入口和数据绑定保持不变',async()=>{
 const {api,record,rows,writes,plan}=fixture();
 const a=await openDraft(record,api);
 await assert.rejects(a.save({...plan,sources:plan.sources.map(s=>({...s,type:'other'}))}),/来源/);
 await a.save(plan);
 const b=await openDraft(record,api);
 await b.save({...plan,title:'第二次修改'});
 await assert.rejects(a.publish(),/草稿版本/);
 assert.equal(writes.includes(record.id),false);
 const result=await b.publish();
 assert.equal(result.id,record.id);
 assert.equal(result.revision,record.revision+1);
 assert.equal(JSON.parse(result.config.definition).title,'第二次修改');
 assert.deepEqual(result.data,record.data);assert.equal(result.visibility,record.visibility);
 assert.equal(rows.size,2);
});
