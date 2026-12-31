import test from 'node:test';
import assert from 'node:assert/strict';
import {pointPair} from '../geo-agent/point-pair.mjs';

const q='UCI 501 北京时间2016-12-21 13:00 双图，左图按 PM2.5 着色，右图按 PM10 着色，普通点图层，全部2站，不聚合，各自圈选。';
const source={type:'hours',name:'UCI 501 小时观测',key:'id',x:'x',y:'y'};
const columns=['id','name','x','y','observed_at','pm25','pm10'];
const fields=columns.map(name=>({name,type:name.startsWith('pm')?'double':'varchar'}));
const bindings={sources:[source,{...source,type:'high'}],fields:{hours:fields,high:fields.slice(0,-1)}};
const time='2016-12-21T13:00+08:00';
const data=[1,2].map(id=>({id,name:'站'+id,x:110,y:30,pm25:id,pm10:id+1,observed_at:time}));
const page={readable_fields:columns,total_count:2,cur_page:1,data};

test('双图只使用同时包含两侧指标的可读来源，标题不作为列名',async()=>{
 const pair=await pointPair(async(path,{body})=>{
   assert.equal(path,'/api/data-query/data/getWholeClassDataByPage');
   assert.equal(body.classname,'hours');
   assert.deepEqual(body.filters,[{field:'observed_at',operator:'eq',value:time}]);
   return {data:page};
 },q,bindings);
 assert.equal(pair.recordsAtTime,2);
 assert.deepEqual(pair.create.sources,['hours']);
 assert.deepEqual(pair.create.layers.map(l=>[l.map,l.measure,l.equals,l.label,'infoTitle' in l]),
   [['left','pm25',time,'name',false],['right','pm10',time,'name',false]]);
 const other=await pointPair(async()=>page,q.replace('左图','另图').replace('右图','左图').replace('另图','右图'),bindings);
 assert.deepEqual(other.create.layers.map(l=>l.measure),['pm10','pm25']);
});
test('来源、时间或指标不明确时不发取数请求',async()=>{
 const stop=()=>assert.fail('不应取数');
 for(const text of [q.replace('北京时间',''),q.replace('PM10','PM2.5'),q.replace('501','502'),q+' 2016-12-23 13:00',q+'只看西区',q+'飞线'])
   assert.equal(await pointPair(stop,text,bindings),undefined);
 assert.equal(await pointPair(stop,q,{...bindings,fields:{hours:fields,high:fields}}),undefined);
});
test('缺列、空值、错时、缺站、重复主键或分页不完整均不提供快捷配置，拒绝访问向上传递',async()=>{
 for(const change of [{readable_fields:columns.slice(0,-1)},{total_count:3},{total_count:1,data:data.slice(0,1)},
   ...[{pm10:null},{observed_at:'other'},{id:2}].map(x=>({data:[{...data[0],...x},data[1]]}))])
   assert.equal(await pointPair(async()=>({...page,...change}),q,bindings),undefined);
 await assert.rejects(pointPair(async()=>{throw Error('403')},q,bindings),/403/);
});
