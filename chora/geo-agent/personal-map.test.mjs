import test from 'node:test';
import assert from 'node:assert/strict';
import {creation,materialize,resolveSpec,layerInput} from './personal-map.mjs';
test('仅匹配单个明确来源和新建保存指令',()=>{
 assert.equal(creation('更新本体 abc 的瓦片'),undefined);
 assert.throws(()=>creation('新建地图《A》本体 abc 本体 def 保存草稿并切片'));
 assert.throws(()=>creation('新建地图《A》本体 abc 保存草稿并筛选后切片'));
});
test('指标视图校验发布状态、主键、度量、部分结果和权限',async()=>{
 const {spec}=creation('使用指标视图 sites 主键 id 经度 lon 纬度 lat 度量 count 新建地图《分布》，保存草稿并生成矢量瓦片');
 let status='PUBLISHED',partial=false,deny=false;
 const api=async path=>{
   if(deny)throw Error('禁止');
   if(path.endsWith('/queryList'))return {data:[{id:'sites',status}]};
   if(path.endsWith('/queryById'))return {data:{status}};
   assert(path.endsWith('/execute'));
   return {data:{rows:[{id:'1',lon:116,lat:39,count:7}],partial}};
 };
 const resolved=await resolveSpec(api,spec);
 const {plan,data}=await materialize(api,resolved,'分布');
 assert.deepEqual(layerInput(plan,data,'layer_sites').points,[[116,39,7]]);
 partial=true;await assert.rejects(materialize(api,resolved,'分布'));
 partial=false;status='DRAFT';await assert.rejects(materialize(api,resolved,'分布'));
 deny=true;await assert.rejects(resolveSpec(api,spec));
});
