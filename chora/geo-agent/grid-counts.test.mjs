import assert from 'node:assert/strict';
import test from 'node:test';
import {gridCounts} from './grid-counts.mjs';
for(const type of ['H3','Quadbin'])test(type+' 网格回执按实际单元计数，保留并列与缺失',()=>{
 const plan={sources:[{id:'s',name:'站点',key:'id',x:'x',y:'y'}],layers:[{id:'l',source:'s',type}]};
 const s=[{id:1,x:110,y:30},{id:2,x:115,y:32}];
 const [ties]=gridCounts(plan,{s});
 assert.equal(ties.tied,2);
 assert.equal(ties.occupied,2);
 const [peak]=gridCounts(plan,{s:[...s,{...s[0],id:3},{id:4}]});
 assert.equal(peak.points,3);
 assert.equal(peak.peakCount,2);
 assert.equal(peak.tied,1);
 assert(peak.warning&&peak.exampleBoundary.length>=4);
 assert.deepEqual(gridCounts(plan,{s:[]}),[]);
 assert.throws(()=>gridCounts(plan,{s:[...s,s[0]]}));
});
