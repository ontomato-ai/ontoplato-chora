import test from 'node:test';
import assert from 'node:assert/strict';
import {briefTerms,bindTerms,criteriaFor} from '../../src/multi/brief.mjs';
import {compareRows} from '../../src/multi/attention.mjs';
import {checkFocus} from '../../src/multi/metric-focus.mjs';
import {projectColumns} from '../../src/multi/source-columns.mjs';
import {availableMeasures} from '../../geo-agent/brief-relations.mjs';

const fields=[{name:'cost',label:'成本（元）',type:'double'},{name:'time',label:'耗时（分钟）',type:'double'}];
const rules=text=>criteriaFor(bindTerms(briefTerms(text),fields));
test('按字段单位转换金额，包含边界，切换全部和任一，不引入缺项',()=>{
 const cs=rules('请标出成本不少于2.5万元且耗时不超过30分钟的站点');
 assert.deepEqual(cs,[{field:'cost',op:'ge',limit:25000,order:'high'},{field:'time',op:'le',limit:30,order:'low'}]);
 const rows=[{cost:25000,time:30},{cost:20000,time:20},{cost:28000,time:null}];
 assert.equal(compareRows(rows,cs).hits.length,1);
 assert.equal(compareRows(rows,cs,'any').hits.length,2);
 assert.equal(bindTerms(briefTerms('成本超过2米且耗时低于30分钟'),fields),undefined);
 assert.equal(briefTerms('成本高且耗时低或价格高'),undefined);
 assert.equal(briefTerms('成本至少100元并发布'),undefined);
});
test('高于平均值、单项固定值与历史中位数保持独立',()=>{
 const rows=[1,2,9].map(cost=>({cost}));
 assert.equal(compareRows(rows,rules('成本高于平均值')).limits[0],4);
 assert.equal(compareRows(rows,rules('成本超过3元')).limits[0],3);
 assert.equal(compareRows(rows,[{field:'cost',order:'high'}]).limits[0],2);
 const source={display:{labels:{cost:'成本'}}};
 assert.throws(()=>checkFocus({type:'Point',metricFocus:{field:'cost',order:'high',theme:'blue',criteria:[{field:'cost',order:'high',op:'lt',limit:1}]}},source));
});
const parent={type:'station',id:'station',key:'sid',display:{labels:{sid:'编号',cost:'成本（元）'}}};
const child={type:'event',id:'event',key:'eid',display:{labels:{eid:'记录',site:'对应站点',time:'耗时（分钟）'}}};
const b={fields:{station:[fields[0]],event:[fields[1]]},sources:[parent,child],relations:[{parent:{type:'station',field:'sid'},child:{type:'event',field:'site'}}]};
const edge={kind:'key',from:'station',to:'event',left:'sid',right:'site',direction:'both'};
const rows={station:[{sid:'A',cost:20},{sid:'B',cost:10}],event:[{eid:1,site:'A',time:10},{eid:2,site:'A',time:20},{eid:3,site:'A',time:null}]};
test('登记的一对多只按明确汇总方式计算，空关联不算零，缺关系与重复主键拒绝',()=>{
 const options=availableMeasures(b,parent);
 assert.equal(bindTerms(briefTerms('成本高且耗时低'),options),undefined);
 for(const [word,value] of [['平均',15],['合计',30],['最高',20],['最低',10]]){
   const [,c]=bindTerms(briefTerms('成本大于10元且'+word+'耗时超过5分钟'),options);
   const p=structuredClone({sources:[parent,child],relations:[edge]});
   p.sources[0].display.derived=[c.link];
   const data=projectColumns(p,rows);
   assert.deepEqual(data.station.map(r=>r[c.field]),[value,null]);
   assert.throws(()=>projectColumns({...p,relations:[]},rows));
   assert.throws(()=>projectColumns(p,{...rows,event:[...rows.event,rows.event[0]]}));
   assert.equal(rows.station[0][c.field],undefined);
 }
});
test('子表按登记外键读取父表值，缺失关联、重名字段与间接关系不猜补',()=>{
 const [c]=bindTerms(briefTerms('成本大于10元且耗时低'),availableMeasures(b,child));
 const p=structuredClone({sources:[parent,child],relations:[edge]});p.sources[1].display.derived=[c.link];
 assert.deepEqual(projectColumns(p,rows).event.map(r=>r[c.field]),[20,20,20]);
 assert.equal(availableMeasures({...b,relations:[{...b.relations[0],via:'x'}]},child).length,1);
 assert.equal(bindTerms(briefTerms('成本高且耗时低'),[...fields,...fields]),undefined);
});

import {styleLibrary,validateLibrary} from './style-library.mjs';
const style={version:'ChoraStyle-v1',theme:'blue',width:760,height:650};
const template={name:'月报',style,favorite:true};
test('平台模板库只存显示规则，拒绝混入字段、数据或重复名称',()=>{
 assert.deepEqual(validateLibrary([template]),[template]);
 assert.throws(()=>validateLibrary([template,template]));
 assert.throws(()=>validateLibrary([{...template,style:{...style,secret:'x'}}]));
 assert.throws(()=>validateLibrary([{...template,source:'records'}]));
});
test('应用个人文件按版本写入，过期操作不覆盖新版本',async()=>{
 let revision=0,raw;
 const files={
   async readFile(){if(!revision)throw Object.assign(Error('missing'),{status:404});return {data:new Blob([raw]),metadata:{revision}}},
   async writeFile(path,payload,condition){
     assert.deepEqual(condition,revision?{ifMatch:revision}:{ifNoneMatch:'*'});
     revision++;raw=payload;
   }
 };
 const library=styleLibrary(files),first=await library.read(false);
 const next=await library.save(false,first,[template]);
 await assert.rejects(library.save(false,first,[]),/已变化/);
 assert.deepEqual(next.items,[template]);
 await library.save(false,next,[]);
 assert.equal(revision,2);
});
test('团队样式模板核对应用所有者、域和可编辑身份，无关成员不能写入',async()=>{
 const app='app-'+crypto.randomUUID();
 const api=async path=>{
   if(path.endsWith('getCur'))return {data:{id:'member',domainId:'d'}};
   if(path.endsWith('navigation'))return {data:[{id:app,ownerUserId:'owner'}]};
   return {projection:{id:path.split('/').at(-1),ownerId:'owner',domainId:'d',componentId:'domain-package:chora-workspace:ChoraMapEditor',
     visibility:'private',description:'Chora style catalogue',revision:1,config:{styleCatalogue:JSON.stringify([template])}}};
 };
 const library=styleLibrary(null,api,app),current=await library.read(true);
 assert.equal(current.editable,false);
 await assert.rejects(library.save(true,current,[]),/权限/);
 await assert.rejects(styleLibrary(null,async path=>{
   const r=await api(path);if(r.projection)r.projection.domainId='other';return r;
 },app).read(true),/归属/);
});
