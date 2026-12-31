import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectTracking} from '../../src/multi/tracking.mjs';
import {objectSnapshot,validateObjects} from './object-snapshot.mjs';
import {compareSnapshots} from './turn-difference.mjs';
import {recordedPoints} from './turn-snapshot.mjs';
function pair(){
 const maps=[{id:'left'},{id:'right'}];
 const sources=maps.map(({id})=>({id,type:id,kind:'ontology',key:'id',x:'x',y:'y',display:{labels:{id:'id',code:'code',a:'a',b:'b'}}}));
 const tracking={version:1,sides:maps.map(({id})=>({map:id,source:id,key:'id',join:'code',metrics:['a','b']}))};
 const layers=maps.map(({id})=>({id,map:id,type:'Point',source:id}));
 return {maps,sources,tracking,layers,nodes:[],links:[]};
}
const row=(id,code,a=1,b=2)=>({id,code,a,b,x:116,y:40});
function snap(p,data){
 const views={value:Object.fromEntries(Object.entries(data).map(([k,rows])=>[k,{rows}]))};
 return objectSnapshot({p,views,loading:{},errors:{},filters:new Map()},{maps:p.maps.map(()=>({linkage:'自定义'}))});
}
test('两个来源使用各自主键，跨图用业务编号去重，多项数值变化每个对象仅计一次',()=>{
 const p=pair(),f={maps:p.maps,filters:[]};
 const data={left:[row('l','a'),row('z','b')],right:[row('r','a')]};
 assert.match(inspectTracking(p,p.tracking,data),/匹配 1/);
 const a=snap(p,data),b=snap(p,{left:[row('l','a',3,4)],right:[row('r','a'),row('j','b')]});
 const d=compareSnapshots(f,f,a,b);
 assert.deepEqual(d.sets[0].changed,['l']);assert.deepEqual(d.sets[2].changed,['a']);
 assert.deepEqual(d.sets[2].kept,['a','b']);assert.deepEqual(d.sets[2].added,[]);
 assert.deepEqual(d.sides[0].rows.slice(1).map(r=>r[0]),['l · a','l · b']);
 assert.deepEqual(recordedPoints(b,['a'],2).map(a=>a[0][0]),['l','r']);
 assert.throws(()=>validateObjects({...a,tracking:[]}));
 b.tracking[0].metrics.reverse();assert.throws(()=>compareSnapshots(f,f,a,b),/绑定/);
});
test('阻止空标识、重复关联值、未授权字段与非数字指标',()=>{
 const p=pair(),d={left:[row('l','s')],right:[row('r','s')]};
 for(const r of [row('x','s'),row('l','b'),row('','y'),row('z','t','假')])
   assert.throws(()=>inspectTracking(p,p.tracking,{...d,left:[...d.left,r]}));
 p.tracking.sides[1].metrics=['missing'];assert.throws(()=>inspectTracking(p,p.tracking,d));
});
