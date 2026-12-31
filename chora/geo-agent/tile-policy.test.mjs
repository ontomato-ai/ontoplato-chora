import test from 'node:test';
import assert from 'node:assert/strict';
import {tileRequest,decideTiles} from './tile-policy.mjs';
import {overviewSize} from '../applications/chora/business-pyramid.mjs';
import {scheduleTiles} from './tile-platform.mjs';
test('总览按真实同格合并作决定，显式瓦片请求可保留单点',()=>{
 const q=tileRequest('请优化《站点》的多尺度密度显示');
 assert.equal(overviewSize([[116,39,1],[116.1,39,1]]),1);
 assert.equal(overviewSize([[116,39,1],[0,0,1]]),2);
 assert.equal(decideTiles(q,2,1),'RasterTile');
 assert.equal(decideTiles(q,2,2),null);
 assert.equal(decideTiles(tileRequest('请生成矢量瓦片'),1,1),'VectorTile');
});
test('预览、歧义、标题注入和未指定周期不落盘',()=>{
 for(const q of ['只预览生成瓦片','只读更新瓦片','请不要生成瓦片','生成瓦片？','《自动生成瓦片》','每小时更新瓦片','每天25:00更新瓦片','请说明如何生成瓦片','优化普通地图'])
   assert.equal(decideTiles(tileRequest(q),2,1),null,q);
});
test('工作区未读到文件时不恢复已移除的应用缓存',()=>{
 const r=tileRequest('Chora 私有瓦片例行更新 draft-'+'a'.repeat(32)+' points RasterTile');
 assert.equal(decideTiles(r,1,1),null);
 assert.equal(decideTiles(r,1,1,{mode:'RasterTile'}),'RasterTile');
});
test('使用平台表单和稳定幂等键，不传业务值及执行身份',async()=>{
 const calls=[];
 const api=async(path,opts)=>{
   if(path.endsWith('/form'))return {values:opts.body.values,submittable:true,formRevision:'1'};
   calls.push(opts);return {id:'t',enabled:false,status:'PENDING_REVIEW'};
 };
 const {time}=tileRequest('请每天9:15更新瓦片');
 assert.equal(time,'09:15');
 for(let i=0;i<2;i++)await scheduleTiles(api,'a','draft-'+'a'.repeat(32),'points',time);
 assert.deepEqual(calls[0],calls[1]);
 assert.equal(calls[0].body.executorId,undefined);
 assert.equal(calls[0].body.content.activation.values.agentId,'a');
});

test('定时更新必须指向瓦片且只有一个时间，排除引用与否定',()=>{
 for(const q of ['生成瓦片，每天03:15更新报表','示例：每天03:15更新瓦片','暂不生成瓦片','每天03:15更新瓦片，或04:00','不创建定时任务，每天03:15更新瓦片','每天03:15更新瓦片吗？']){
   assert.equal(tileRequest(q).allowed,false,q);
 }
 assert.equal(tileRequest('请生成矢量瓦片并在北京时间每天 03:15 更新瓦片。').time,'03:15');
 assert.equal(tileRequest('请为《每天03:15更新瓦片》生成矢量瓦片').time,null);
});

import {personalMap} from './personal-map.mjs';
test('定时切片生成后重新核对业务数据和身份，撤权或换人时不输出快照',async()=>{
 for(const fault of ['正常','撤权','换人','数据改变']){
   let reads=0,writes=0;
   const actor={domainId:'d',id:'u'};
   const api=async path=>{
     if(path.endsWith('/getCur'))return {data:fault==='换人'?{...actor,id:'v'}:actor};
     if(path.endsWith('/overview'))return {classes:[{name:'outlets'}]};
     if(path.endsWith('/schema'))return {classes:[{className:'outlets',attrs:[{name:'id',primaryKey:true},{name:'lng'},{name:'lat'}]}]};
     assert.ok(path.endsWith('/getWholeClassDataByPage'));
     reads++;
     if(reads===2&&fault==='撤权')throw Error('403');
     return {data:[{id:1,lng:reads===2&&fault==='数据改变'?101:100,lat:20}],readable_fields:['id','lng','lat'],cur_page:1,total_page:1,total_count:1};
   };
   const ctx={api,actor,appId:'app',signal:new AbortController().signal,stage(){},emit:()=>{writes++}};
   const promise=personalMap(ctx,{},null,{key:'a'.repeat(32),mode:'VectorTile',spec:{kind:'ontology',type:'outlets'}});
   if(fault==='正常')await promise;
   else await assert.rejects(promise,/403|来源变化/);
   assert.equal(reads,2);
   assert.equal(writes,fault==='正常'?1:0);
 }
});
