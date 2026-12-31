import assert from 'node:assert/strict';
import {exercise,fixture} from './geo-harness.mjs';
import {editorName} from '../portable/protocol.mjs';

import {nativeFixture} from '../portable/native-fixture.mjs';
let testBoard,version='2.0.0';
const owner={domainId:'demo',id:'owner'};
const app={id:'app-one',names:{en:editorName},panelUses:[{id:'map',panelId:'chora-editor',path:'/applications/app-one/map'}]};
const station=fixture([{className:'station',classDesc:'站点',attrs:[
 {name:'id',attrDesc:'编号',type:'varchar',primaryKey:true},
 {name:'longitude',attrDesc:'经度',type:'double'},
 {name:'latitude',attrDesc:'纬度',type:'double'}
],rows:[{id:'s1',longitude:116,latitude:40}]}]);
const config={title:'站点分布',sources:['station'],app:{},nodes:[]};
const saved=new Map();
function service(path,body,method){
 if(path==='/api/component-packages/chora-editor')return {body:{name:'chora-editor',version}};
 if(testBoard&&(path.startsWith('/api/dashboards')||path.includes('/artifacts/')))return {body:testBoard.service(path,method,body)};
 if(path.startsWith('/api/product-projections?'))return {body:{items:[...saved.values()].map(i=>i.projection)}};
 if(path==='/user/getCur')return {body:{data:owner}};
 if(path==='/platform/applications?purpose=navigation')return {body:{data:[app,{id:'app-builder'}]}};
 if(path==='/platform/applications/catalogue/app-one')return {body:{data:app}};
 if(path.startsWith('/platform/applications/resolve-entry?'))return {body:{data:{applicationId:app.id}}};
 if(path.startsWith('/api/product-projections/')){
   if(method==='PUT'){
     assert(!saved.has(path));
     assert.equal(body.revision,0);
     assert.equal(body.visibility,'private');
     assert(!JSON.stringify(body).includes('"datasets"'));
     saved.set(path,{projection:{...body,id:path.split('/').at(-1),domainId:owner.domainId,ownerId:owner.id,editable:true,revision:1}});
   }
   return saved.has(path)?{body:saved.get(path)}:{status:404,body:{}};
 }
 return station(path,body);
}
await exercise(process.argv[2],service,async({run})=>{
 for(const q of ['只预览，不要发布','生成地图，如何发布','生成地图，不要保存，发布到仪表盘','查看站点分布']){
   await assert.rejects(run(q,'create',config,'--publish'));
   assert.equal(saved.size,0);
 }
 const request='生成站点分布地图，保存应用';
 const prior=await run(request,'create',config,'--save-app');
 assert(prior.editorUnavailable&&!prior.draft&&!prior.present);
 assert.equal(saved.size,0);
 version='2.2.0';
 for(const q of ['生成地图，不要保存应用','生成地图，保存草稿','生成地图，发布到仪表盘','只预览','保存应用'])
   await assert.rejects(run(q,'create',config,'--save-app'));
 await assert.rejects(run(request,'create',config,'--draft'));
 assert.equal(saved.size,0);
 for(const [where,kind] of [['地理可视化','live'],['应用内仪表盘','board']]){
   const result=await run('生成站点分布地图，保存并发布到'+where,'create',config,'--publish');
   assert(result.published?.accessible,JSON.stringify(result.warnings));
   assert.equal(result.draft.revision,1);
   assert.equal(result.published.path,result.draft.href.replace('draft-',kind+'-'));
   assert(result.delivery.includes(result.published.path));
   console.log(where,'草稿与正式版本回读成功');
 }
 assert.equal(saved.size,4);
 const result=await run('生成站点分布地图，保存并发布到仪表盘','create',config,'--publish');
 assert.equal(result.published?.destination,'native',JSON.stringify(result.warnings));
 assert.equal(result.published.path,'/dashboards?dashboardId='+testBoard.state.board.id);
 assert.equal(testBoard.state.writes.length,3);
 assert.equal(saved.size,5);
 assert(result.delivery.includes('打开平台仪表盘'));
 assert(result.delivery.includes(result.draft.href)&&result.delivery.includes(result.published.path));
 assert.match(result.delivery,/私有草稿.*本次未发布正式地图/);
 assert(!result.delivery.includes('已保存并发布'));
 console.log('平台原生仪表盘首问生成及三张卡片回读成功');
 const twin=await run(request,'create',config,'--save-app');
 assert.equal(twin.published.destination,'dashboard');
 assert.equal(twin.published.path,twin.draft.href.replace('draft-','board-'));
 assert.equal(twin.published.list,twin.draft.href.replace('draft-','apps-'));
 assert.equal(twin.present.target,twin.published.list);
 assert(twin.delivery.includes(twin.published.path)&&twin.delivery.includes(twin.published.list));
 assert(!/发布|仪表盘/.test(twin.delivery));
 assert.equal(saved.size,7);
 assert.equal(testBoard.state.writes.length,3);
 console.log('新建并保存应用回读通过，present 指向数字孪生应用列表');
},{editor:'unified',runArtifacts(session,run){
 if(!testBoard){
   testBoard=nativeFixture(session,run);
   testBoard.state.data.recipe.files[0].content='station';
   testBoard.state.data.title='站点统计';
   testBoard.state.data.rows=[{status:1,count:1}];
 }
 return testBoard.state.files;
}});
