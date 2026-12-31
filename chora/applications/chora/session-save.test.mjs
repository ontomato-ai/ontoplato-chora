import test from 'node:test';
import assert from 'node:assert/strict';
import {checkedCopy,saveSession} from './session-save.mjs';
import {blank} from '../../portable/new-map.mjs';
test('会话另存隔离标题、来源和业务数据',()=>{
 const p=blank('原图');
 assert.equal(checkedCopy(p,p,' 新图 ').title,'新图');
 assert.equal(p.title,'原图');
 assert.throws(()=>checkedCopy(p,p,' '));
 assert.throws(()=>checkedCopy({...p,sources:[{}]},p,'新图'));
 assert.throws(()=>checkedCopy({...p,rows:[{}]},p,'新图'));
});
test('另存前身份变更拒绝写入',async()=>{
 const plan=blank('原图');
 let writes=0;
 await assert.rejects(saveSession({api:async()=>({data:{id:'2',domainId:'d'}}),files:{writeFile(){writes++}},
   plan,title:'新图',item:{plan,owner:{id:'1',domainId:'d'}}}),/身份已变化/);
 assert.equal(writes,0);
});

import {resourceKey} from '../../portable/protocol.mjs';
import {personalVersion} from './session-draft.mjs';
import {directory} from '../../geo-agent/personal-map.mjs';
test('同一地图在会话内稳定，按用户、域、轮次隔离',async()=>{
 const owner={domainId:'d',id:'u'};
 const ref='s.r.12345678-abc.'+'0'.repeat(64);
 const key=await resourceKey(ref,owner);
 assert.equal(await resourceKey(ref,{...owner}),key);
 for(const other of [{...owner,id:'v'},{...owner,domainId:'e'}])assert.notEqual(await resourceKey(ref,other),key);
 assert.notEqual(await resourceKey(ref.replace('.r.','.r2.'),owner),key);
});
test('私有草稿跨页查找，保留版本，拒绝归属变化',async()=>{
 const owner={domainId:'d',id:'u'},key='f'.repeat(32);
 const entry={version:2,key,sessionCopy:{owner}};
 const files={listFiles:async({cursor})=>cursor?{entries:[{path:directory+key+'.json'}]}:{entries:[],nextCursor:'2'},
   readFile:async()=>({metadata:{revision:'v2'},data:new Blob([JSON.stringify(entry)])})};
 assert.equal((await personalVersion(files,key,owner)).revision,'v2');
 assert.equal(await personalVersion(files,'a'.repeat(32),owner),null);
 await assert.rejects(personalVersion(files,key,{...owner,id:'x'}),/私有草稿/);
});

import {createSSRApp,reactive,ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {SessionActions} from './session-save.mjs';

test('收起确认独占操作区，取消后恢复原稿状态',async()=>{
 const state={p:reactive(blank('未修改')),edit:ref(true)};
 const services={guard:{},close:()=>assert.fail('不能提前收起')};
 let render;
 const app=createSSRApp({setup(){
   render=SessionActions.setup({state,item:{},services});
   return render;
 }});
 const before=await renderToString(app);
 assert.match(before,/保存草稿/);
 const guard=services.guard;
 assert.equal(guard.keep(),false);
 state.p.title='修改后';
 assert.equal(guard.keep(),true);
 const dialog=render();
 const choices=dialog.children[1].children;
 assert.deepEqual(choices.map(v=>v.children),['取消','放弃修改','保存并收起']);
 assert.deepEqual(choices.filter(v=>v.props.class==='mx-primary').map(v=>v.children),['保存并收起']);
 choices[0].props.onClick();
 assert.equal(state.p.title,'修改后');
 assert.equal(render().filter(v=>v?.children==='保存草稿').length,1);
 assert.equal(guard.keep(),true);
 render().props.onKeydown({key:'Escape',stopPropagation(){}});
 assert.ok(Array.isArray(render()));
});

test('地图结构完全相同，仅私有文件的关联半径改变也必须保存',async()=>{
 const plan=blank('同一地图');
 const state={p:reactive(plan),edit:ref(false)};
 const services={guard:{}};
 const layers=meters=>[{type:'a',join:{op:'radius',type:'b',meters}}];
 const item={expanded:true,restored:plan,choraLayers:layers(300),prior:{entry:{spec:{layers:layers(500)}}}};
 const app=createSSRApp({setup(){return SessionActions.setup({state,item,services})}});
 const html=await renderToString(app);
 assert.match(html,/有未保存修改/);
 assert.match(html,/保存草稿/);
 assert.doesNotMatch(html,/草稿已保存/);
 assert.equal(services.guard.keep(),true);
 assert.equal(services.guard.stash().layers[0].join.meters,300);
});

import {writePrivate} from './private-write.mjs';
test('保存途中撤权只补偿本次修订，保留并发修改',async()=>{
 for(const mode of ['first','update','conflict','success']){
   const prior=mode==='update'?{revision:'old',entry:{title:'original'}}:null;
   let rev=prior?.revision,value=prior?.entry;
   const files={
     async writeFile(path,text,condition){
       assert.equal(condition.ifMatch,rev);
       if(!rev)assert.equal(condition.ifNoneMatch,'*');
       value=JSON.parse(text);
       rev=rev==='new'?'restored':'new';
       return {revision:rev};
     },
     async readFile(){return {metadata:{revision:rev},data:new Blob([JSON.stringify(value)])}},
     async remove(path,{ifMatch}){
       if(rev!==ifMatch)throw Error('conflict');
       value=rev=undefined;
     }
   };
   const pending=writePrivate(files,'test',{title:'new'},prior,async()=>{
     if(rev!=='new'||mode==='success')return;
     if(mode==='conflict'){rev='other';value={title:'other'}}
     throw Error('denied');
   });
   if(mode==='success')assert.equal((await pending).revision,'new');
   else await assert.rejects(pending,mode==='conflict'?/未确认撤回/:/已撤回/);
   assert.equal(value?.title,({update:'original',conflict:'other',success:'new'})[mode]);
 }
});
