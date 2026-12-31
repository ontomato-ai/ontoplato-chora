import test from 'node:test';
import assert from 'node:assert/strict';
import {planFor,airports,cities,coverage,series,proximity} from './explore.mjs';
test('专题来源与条件拒绝跨用途和无依据参数',()=>{
 const s={mode:'journey',sources:['bjch_track'],focus:'摩羯'},q='回放摩羯交互专题《演示》';
 assert.equal(planFor(q,s).title,'演示');
 for(const patch of [{focus:'甲'},{sources:['person']},{mode:'constructor'},{code:'x'}])assert.throws(()=>planFor(q,{...s,...patch}));
});
test('公开数据版本与机场引用完整，未分区保留',()=>{
 const ports=airports(),ids=new Set(ports.map(p=>p.id));
 assert.equal(ids.size,281);assert.equal(ports.flatMap(x=>x.routes).length,6868);
 for(const p of ports)assert.ok(p.routes.every(([id,km])=>ids.has(id)&&km>0));
 assert.equal(cities().length,2084);assert.equal(cities().filter(x=>x.region==='未分区').length,1);
});
test('双站去重保留服务盲点，缺测不进入风速统计',()=>{
 const site={latitude:40,longitude:116},homes=[{...site,id:'a',meters:1100}];
 const result=coverage(proximity([site,site],homes),homes,1);
 assert.deepEqual([result.total,result.help,result.overlap],[1,1,1]);
 const [s]=series([{name:'甲',hpa:990,wind_kt:null}]);assert.equal(s.peak,null);
});
