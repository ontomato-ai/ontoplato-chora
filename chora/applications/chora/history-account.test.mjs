import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountStorage} from './history-account.mjs';
import {historyPosition} from './history-position.mjs';

function setup(){
 const db=new Map(),events=new EventTarget();
 const store={get length(){return db.size},key:i=>[...db.keys()][i],getItem:k=>db.get(k)??null,
   setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
 const login=(id,domainId='d')=>store.setItem('data_agent_user',JSON.stringify({userId:id,domainId}));
 function open(id,domainId='d'){
   const task=new AbortController();
   const scope={id,domainId};
   const scoped=accountStorage(store,scope,events,task.signal,()=>task.abort());
   return {task,history:historyPosition(scoped,scope,'app','agent')};
 }
 function seed(history){
   history.write({selected:'qa',first:'qa',offset:0,top:123,pages:2});
   history.remember('qa','v1',{group:'main',firstKind:'main'});history.flush();
   history.writePreview([{primaryKey:'qa',label:'previous',fields:{updatedAt:'v1'}}]);
 }
 return {db,events,store,login,open,seed};
}
test('复用同账号缓存，切换账号或域清除前一身份，旧异步写入不能复活摘要',()=>{
 for(const [id,domain] of [['b','d'],['a','other']]){
   const {db,store,login,open,seed}=setup();
   store.setItem('other-app','keep');login('a');
   const old=open('a');seed(old.history);
   assert.equal(open('a').history.read().top,123);
   login(id,domain);
   const fresh=open(id,domain);
   assert.equal(fresh.history.read(),null);
   assert.equal(fresh.history.readPreview().length,0);
   assert.equal(fresh.history.classification('qa','v1'),undefined);
   seed(old.history);
   assert.ok(old.task.signal.aborted);
   assert.deepEqual([...db.keys()],['other-app','data_agent_user']);
   seed(fresh.history);
   assert.equal(fresh.history.read().top,123);
 }
});
test('同页退出和跨标签页退出均清理，关闭浏览器且身份仍有效时保留',()=>{
 for(const event of ['pagehide','storage','pageshow','focus']){
   const {db,events,store,login,open,seed}=setup();
   login('a');const old=open('a');seed(old.history);
   events.dispatchEvent(new Event('pagehide'));
   assert.equal(old.history.read().top,123);
   store.removeItem('data_agent_user');
   events.dispatchEvent(Object.assign(new Event(event),{key:'data_agent_user'}));
   assert.equal(db.size,0);assert.ok(old.task.signal.aborted);
 }
});
test('过期身份不能读取缓存，失效请求不清理新账号数据',()=>{
 const {store,login,open,seed}=setup();
 login('b');const fresh=open('b');seed(fresh.history);
 assert.throws(()=>open('a'),/账号已切换/);
 assert.equal(fresh.history.readPreview().length,1);
 store.setItem('data_agent_user','not-json');
 assert.equal(fresh.history.read(),null);
});

import {startupIdentity} from './history-account.mjs';
test('组件初始化即核验身份，仅复用未结束的请求，失败或换账号必须重新核验',async()=>{
 let calls=0,finish,fail;
 const current=startupIdentity(()=>new Promise((resolve,reject)=>{calls++;finish=resolve;fail=reject}));
 assert.equal(calls,1);
 const first=current();
 assert.equal(first,current());
 fail(Error('读取失败'));
 await assert.rejects(first,/读取失败/);
 const second=current();
 assert.equal(calls,2);
 finish({id:'a'});
 assert.equal((await second).id,'a');
 const third=current();
 assert.equal(calls,3);
 finish({id:'b'});
 assert.equal((await third).id,'b');
});
test('首屏位置和摘要不解析分类，首次分类按需读取，账号变化后不再读取旧数据',()=>{
 const {store,login,open,seed}=setup();
 login('u');
 seed(open('u').history);
 const read=store.getItem;
 let count=0;
 store.getItem=key=>{if(key.startsWith('chora-history-kinds'))count++;return read(key)};
 const {history}=open('u');
 assert.equal(history.read().selected,'qa');
 assert.equal(history.readPreview()[0].primaryKey,'qa');
 assert.equal(count,0);
 assert.equal(history.classification('qa','v1').group,'main');
 assert.equal(count,1);
 const old=open('u');
 login('b');
 assert.equal(old.history.classification('qa','v1'),undefined);
 assert.equal(old.task.signal.aborted,true);
 assert.equal(count,1);
});

test('会话工作区只保存有效布局、滚动和轮次数，不保存业务内容',()=>{
 const m=new Map();
 const h=historyPosition({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)},{id:'u',domainId:'d'},'app','a');
 const pos={selected:'s',first:'s',offset:0,top:0,pages:1};
 const workspace={open:false,fold:false,width:420,scroll:82,turns:6,anchor:3,distance:12};
 h.write({...pos,workspace:{...workspace,text:'discard'}});
 assert.deepEqual(h.read(),{...pos,workspace});
 h.write({...pos,workspace:{...workspace,scroll:-1}});
 assert.deepEqual(h.read(),pos);
});
