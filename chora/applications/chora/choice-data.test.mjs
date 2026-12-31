import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldRows,filterRows,sourceRows,pointRows,samplePage} from './choice-data.mjs';
test('样例按可读列提取，保留零值并区分未加载与空集合',async()=>{
 const {rows}=await samplePage(async()=>({cur_page:1,readable_fields:['x'],data:[{x:0,y:'extra'},{x:0},{x:10},{x:2}]}),'type');
 assert.deepEqual(rows,[{x:0},{x:0},{x:10}]);
 assert.deepEqual(fieldRows({x:'电量'},rows,'仪表')[0].samples,[0,10]);
 assert.equal(sourceRows({a:'设备'})[0].cells[2],'—');
 await assert.rejects(samplePage(async()=>({data:[]}),'type'),/权限/);
});
test('不同来源可按名称和样例查找，数字排序保留原对象标识',()=>{
 const list=pointRows({key:'k',display:{labels:{k:'编号',n:'名称',v:'读数'}}},{measure:'v'},[{k:4,n:'水泵',v:26},{k:9,n:'水泵',v:3}]).rows;
 assert.equal(filterRows(list,'水泵 3',1,true)[0].id,'1');
 assert.equal(filterRows(list,'',1,true)[0].id,'1');
 assert.equal(list[0].id,'0');
});
import {clarificationRows} from './conversation-card.mjs';
test('仅明确追问出现可选答复，拒绝编号缺失、重复、指令及链接',()=>{
 assert.equal(clarificationRows('请选择一个指标\n1、用电量：千瓦时\n2、功率：千瓦').length,2);
 for(const text of ['结果\n1、甲\n2、乙','请选择\n1、甲\n2、甲','请选择\n1、甲\n2、删除地图','请选择\n1、甲\n2、[乙](url)','请选择\n1、甲\n3、乙'])
   assert.deepEqual(clarificationRows(text),[]);
});
test('业务覆盖与覆盖已有资源区分',()=>{
 assert.equal(clarificationRows('请选择：\n1、每月租金：单位元/月\n2、新增覆盖需求：单位单/日').length,2);
 assert.deepEqual(clarificationRows('请选择：\n1、月租\n2、覆盖旧地图'),[]);
});
