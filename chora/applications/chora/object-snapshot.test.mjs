import test from 'node:test';
import assert from 'node:assert/strict';
import {objectSnapshot,validateObjects} from './object-snapshot.mjs';
import {compareSnapshots} from './turn-difference.mjs';

function sample(rows,type='sensor'){
 const source={id:'src',kind:'ontology',type,key:'pk',x:'lng',y:'lat'};
 const p={maps:[{id:'map'}],layers:[{id:'a',map:'map',type:'Point',source:'src',measure:'temp'}],
   nodes:[{id:'avg',component:'ChoraFormula',name:'平均温度',source:'src',config:{measure:'temp',operation:'AVG'}}],
   sources:[source],links:[]};
 return objectSnapshot({p,filters:new Map(),views:{value:{a:{rows},avg:{rows}}},loading:{},errors:{}},{maps:[{linkage:'自定义'}]});
}
const row=(pk,temp,lng=115)=>({pk,temp,lng,lat:40});
const f={maps:[{id:'map'}],filters:[]};
test('单图无选区，变动、移位、增删、指标按保存前原值计算',()=>{
 const before=sample([row('x',0),row('y',20),row('z',30)]);
 const saved=JSON.stringify(before);
 const after=sample([row('x',1),row('y',20,116),row('q',33)]);
 const r=compareSnapshots(f,f,before,after);
 assert.deepEqual(r.sets[0],{before:3,after:3,added:['q'],removed:['z'],kept:['x','y'],moved:['y'],changed:['x']});
 assert.deepEqual(r.sides[0].rows[1],['平均温度','16.67','18','+1.33']);
 assert.equal(JSON.stringify(before),saved);
});
test('空结果不补零，同名字段不允许跨不同来源比较',()=>{
 const a=sample([]),b=sample([],'other');
 assert.equal(a.metrics[0].value,null);
 assert.throws(()=>compareSnapshots(f,f,a,b),/绑定/);
 assert.throws(()=>validateObjects({...a,values:[[0]]}));
 assert.equal(sample([row('x',1),row('x',2)]),undefined);
});
test('北京观测按站点关联，记录编号变化不产生误增删，同站多条观测拒绝歧义',()=>{
 const a={...row('obs1',368),station_id:'Aotizhongxin'};
 const b={...row('obs2',368),station_id:a.station_id};
 const data=sample([a],'beijing_air_high');
 assert.equal(data.sides[0][0][0],a.station_id);
 assert.equal(sample([a,b],'beijing_air_high'),undefined);
});

import {pointFacts,pointMeanDifference,historyPrompt} from './result.mjs';
test('点图只传筛选后汇总，隐藏附加统计，不输出对象、任意字段文本或坐标',()=>{
 const o=sample([row('secret1',11),row('secret2',15)]);
 const view={objects:{...o,measures:['ignore me']},maps:[{}]};
 const scope={version:1};
 const text=pointFacts(scope,view);
 assert.match(text,/当前筛选后命中 2 个对象，图层测量值算术均值 13/);
 assert.doesNotMatch(text,/secret|ignore/);
 assert.equal(historyPrompt('均值？\n\n'+text).label,'均值？');
 for(const b of [{analysis:false},{issue:true},{limited:true}])assert.equal(pointFacts({...scope,...b},view),'');
 assert.equal(pointFacts(scope,{...view,objects:{...o,values:[[NaN,2]]}}),'');
});

test('双图 PM2.5 均值差先用原始均值相减再保留两位小数',()=>{
 const objects={
   schema:2,sides:[Array(9).fill({}),Array(9).fill({})],
   values:[[...Array(8).fill(433),437],[...Array(8).fill(9),7]],measures:['pm25','pm25'],label:'监测站'
 };
 const view={objects,maps:[{drawing:true},{drawing:true}]};
 const text=pointFacts({version:1},view);
 assert.match(text,/均值差（左减右，按未舍入均值计算） 424\.67 μg\/m³/);
 assert.doesNotMatch(pointFacts({version:1},{...view,objects:{...objects,measures:['pm25','other']}}),/均值差/);
});

import {focusCounts} from './selection.mjs';
test('USGS 问答区分可见总数和符合判断标准的数量，不附加字段名和对象行',()=>{
 const layer={type:'Point',visible:true,map:'m',count:5,metricFocus:{criteria:[
   {field:'depth',order:'high',op:'gt',limit:30},{field:'magnitude',order:'low',op:'lt',limit:7}]}};
 const rows=[[31,5],[35,6],[30,6],[42,7],[10,4]].map(([depth,magnitude])=>({depth,magnitude}));
 const counts=focusCounts(layer,rows);
 assert.deepEqual(counts,{criteriaCounts:{valid:5,matched:2}});
 assert.deepEqual(focusCounts({...layer,visible:false},rows),{});
 const view={maps:[{id:'m'}],objects:{schema:2,label:'对象',sides:[rows],values:[rows.map(()=>null)],measures:[null]}};
 const scope={version:'v',layers:[{...layer,...counts}]};
 const text=pointFacts(scope,view);
 assert.match(text,/可见总数 5 个对象，可比较 5 个，其中符合地图判断标准 2 个/);
 assert.doesNotMatch(text,/depth|magnitude|命中 5/);
 assert.doesNotMatch(pointFacts(scope,{...view,maps:[{id:'m',drawing:{}}]}),/地图判断标准/);
 assert.doesNotMatch(pointFacts({...scope,layers:[...scope.layers,layer]},view),/地图判断标准/);
 assert.equal(pointFacts({...scope,layers:[{...layer,criteriaCounts:{valid:4,matched:5}}]},view),'');
 assert.deepEqual(focusCounts(layer,[{depth:null,magnitude:5}]),{criteriaCounts:{valid:0,matched:0}});
});


test('逐点核对可以显示两个完整 PM2.5 选区的差值，拒绝混合单位和不完整记录',()=>{
 const layer=(side,values)=>({side,listed:true,fields:[{name:'PM2.5',unit:'μg/m³'}],
   counts:[values.length,0,0],groups:[values.map(value=>({values:[value]})),[],[]]});
 const left=layer('左图',[...Array(8).fill(433),437]);
 const right=layer('右图',[...Array(8).fill(9),7]);
 assert.match(pointMeanDifference({proof:[left,right]}),/424\.67 μg\/m³/);
 assert.equal(pointMeanDifference({proof:[left,{...right,counts:[10,0,0]}]}),'');
 assert.equal(pointMeanDifference({proof:[left,{...right,fields:[{name:'PM2.5',unit:'mg/m³'}]}]}),'');
 assert.equal(pointMeanDifference({proof:[left,left,right]}),'');
});
