import test from 'node:test';
import assert from 'node:assert/strict';
import {pointPlan,pointSources,coveragePreview} from './start-map.mjs';
import {portablePlan} from '../../portable/protocol.mjs';
import {checkPlan} from '../../src/multi/model.mjs';
import {editRequest} from './result.mjs';

const site={kind:'ontology',id:'site',type:'station',name:'服务站',key:'id',x:'longitude',y:'latitude',display:{labels:{id:'编号',name:'名称',longitude:'经度',latitude:'纬度'}}};
const demand={...site,id:'target',name:'小区',type:'houses'};
const row=(id,x)=>({id,longitude:x,latitude:0,name:'位置'+id});
const data={sites:[row(1,0)],demand:[row(1,0),row(2,0.01)]};
test('入口只提供有经纬度和主键的对象，点图保持可保存结构',()=>{
 assert.deepEqual(pointSources({sources:[site,{...site,x:''},{...site,key:''}]}),[site]);
 const plan=pointPlan(site);
 assert.equal(portablePlan(plan).layers[0].infoTitle,'name');
 assert.equal(site.id,'site');
 assert.equal(editRequest('【Chora 画布方案请求】'),'地图样式与布局');
 assert.equal(editRequest('街道布局'),null);
});
test('覆盖按需求点计数，坐标重合计入，调整半径不污染来源',async()=>{
 const plan=pointPlan(site,demand),signal=new AbortController().signal;
 const answer=await coveragePreview(portablePlan(plan),data,500,signal);
 assert.equal(answer.covered,1);
 assert.equal(answer.total,2);
 assert.equal(checkPlan(answer.plan).layers.length,3);
 assert.equal(answer.data.demand[1].covered,'未覆盖');
 assert.equal((await coveragePreview(plan,data,1200,signal)).covered,2);
 assert.equal(data.demand[0].covered,undefined);
 assert.throws(()=>pointPlan(site,site));
 await assert.rejects(coveragePreview(plan,data,0,signal));
 await assert.rejects(coveragePreview(plan,{...data,sites:[]},500,signal));
 await assert.rejects(coveragePreview(plan,data,500,AbortSignal.abort()),{name:'AbortError'});
});

import {pointDrafts,updatePointDraft} from './point-drafts.mjs';
test('普通成员只保留个人点位绑定，保存回读、去重、删除和冲突保护',async()=>{
 let raw,version=0;
 const files={async readFile(){if(!raw)throw Object.assign(Error(),{status:404});
   return {data:new Blob([raw]),metadata:{revision:version}}},
   async writeFile(path,value,condition){
     assert.deepEqual(condition,version?{ifMatch:version}:{ifNoneMatch:'*'});
     raw=value;version++;
   }};
 const first={type:'stations',key:'id',x:'lon',y:'lat',title:'车站',updatedAt:'2026-12-21T08:00:00Z'};
 await updatePointDraft(files,{...first,rows:data.sites});
 assert.deepEqual((await pointDrafts(files)).rows,[first]);
 const later={...first,updatedAt:'2026-12-21T08:30:00Z'};
 await updatePointDraft(files,later);
 assert.deepEqual((await pointDrafts(files)).rows,[later]);
 await assert.rejects(updatePointDraft(files,first,true),/变化/);
 await updatePointDraft(files,later,true);
 assert.deepEqual((await pointDrafts(files)).rows,[]);
});
test('同名来源显示可区分的字段，保留来源标识',()=>{
 const options=pointSources({sources:[site,{...demand,name:site.name,display:{labels:{...site.display.labels,house:'住户数'}}}]});
 assert.notEqual(options[0].name,options[1].name);
 assert.equal(options[1].type,demand.type);
});

test('根目录里没有点位草稿时不发读取请求，跨页命中才读取，权限错误可见',async()=>{
 let reads=0,found=false;
 const files={
   listFiles:async({prefix,cursor})=>{
     assert.equal(prefix,'');
     return cursor?{entries:found?[{path:'chora-point-drafts-v1.json',type:'file'}]:[]}:{entries:[],nextCursor:'next'};
   },
   readFile:async()=>{reads++;return {data:new Blob(['[]']),metadata:{revision:'1'}}}
 };
 assert.deepEqual(await pointDrafts(files),{rows:[]});
 assert.equal(reads,0);
 found=true;
 assert.equal((await pointDrafts(files)).revision,'1');
 assert.equal(reads,1);
 files.listFiles=async()=>{throw Object.assign(Error('权限不足'),{status:403})};
 await assert.rejects(pointDrafts(files),{status:403});
});
