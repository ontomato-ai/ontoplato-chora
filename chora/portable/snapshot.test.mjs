import test from 'node:test';
import assert from 'node:assert/strict';
import {readSnapshot,bindSnapshot} from './snapshot.mjs';
import {portablePlan,digest,projection} from './protocol.mjs';

const plan=portablePlan({version:'chora-map-v1',title:'站点一览',sources:[
 {id:'sites',key:'id',kind:'ontology',type:'stations',x:'x',y:'y',display:{labels:{id:'编号',x:'经度',y:'纬度'}}}],
 maps:[{id:'map',source:'sites'}],layers:[{id:'locations',type:'Point',source:'sites',map:'map'}],
 nodes:[],links:[],filterBindings:[],relations:[]});
const rows=[{id:'x1',x:110,y:30}];
const file='outputs/map-abcdef01-234.html';
const html=(datasets,definition=plan)=>'<script type="application/json" id="composition">'+
 JSON.stringify({...definition,datasets})+'</script><script>throw Error("never run")</script>';
const original=html({sites:{rows,truncation:null}});
const ref='session.run.abcdef01-234.'+await digest(JSON.stringify(plan));
async function fixture(body=original,meta={}){
 const requests=[];
 const sha256=await digest(body);
 async function api(path,options){
   requests.push(path);
   if(requests.length===1){
     assert.equal(path,'/api/assistant/sessions/session/runs/run/artifacts/resolve?path='+encodeURIComponent(file));
     return {artifact:{sessionId:'session',runId:'run',path:file,id:'f',sha256,createdAt:'2026-12-15T04:53:04Z',...meta}};
   }
   assert.equal(path,'/api/assistant/sessions/session/artifacts/f/content');
   assert.deepEqual(options,{text:true});
   return body;
 }
 return {api,requests};
}
test('普通站点和保存后的样式共用原快照，只有两次同轮附件读取，无业务查询和写入',async()=>{
 const {api,requests}=await fixture();
 const snap=await readSnapshot(api,ref);
 const edited=structuredClone(plan);
 edited.layers[0].color='#123456';edited.title='新标题';
 assert.deepEqual(bindSnapshot(snap,edited).sites,rows);
 assert.equal(snap.plan.title,plan.title);
 assert.equal(requests.length,2);assert.equal(snap.createdAt,'2026-12-15T04:53:04Z');
 assert(!projection(edited,0).config.definition.includes('x1'));
 for(const p of [{sources:[{...plan.sources[0],type:'other'}]},{relations:[{}]},
   {maps:[{...plan.maps[0],focus:{source:'sites',id:'x1'}}]}]){
   assert.throws(()=>bindSnapshot(snap,{...edited,...p}),/来源或范围/);
 }
});
test('正式与草稿深链不回查会话，拒绝错轮、异源、摘要不一致和缺少权限',async()=>{
 const {api,requests}=await fixture();
 for(const prefix of ['draft','live','board'])await assert.rejects(readSnapshot(api,prefix+'-'+'a'.repeat(32)));
 assert.equal(requests.length,0);
 for(const meta of [{runId:'other'},{sessionId:'other'},{path:'outputs/map-00000000-000.html'},
  {id:'../other'},{sha256:'0'.repeat(64)}]){
   await assert.rejects(readSnapshot((await fixture(original,meta)).api,ref),/附件/);
 }
 await assert.rejects(readSnapshot(async()=>{throw Object.assign(Error(),{status:403})},ref),{status:403});
});
test('不执行 HTML，拒绝缺失、截断、重复主键、错图或歧义声明',async()=>{
 const bad=[original+original,'<script>bad()</script>',html({}),html({sites:{rows,truncation:'partial'}}),
   html({sites:{rows:rows.concat(rows)}}),html({sites:{rows}},{...plan,title:'其他图'})];
 for(const text of bad)await assert.rejects(readSnapshot((await fixture(text)).api,ref),/快照|截断|主键|定义/);
});
