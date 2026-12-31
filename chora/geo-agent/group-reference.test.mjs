import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCoverage,requestedFacts} from './capabilities.mjs';
const prompt='用柱状图比较出发较多、到达较多和两边相同的网格数，按这个分类联动地图';
const loaded={sources:[{id:'a',type:'grid',display:{labels:{direction:'流向',other:'其他'}}}],data:{a:['出发较多','到达较多','相同'].map(direction=>({direction,other:'测试'}))}};
const plan=dimension=>({nodes:[{source:'a',component:'ChoraBar',config:{dimension}}]});
test('指代按已读取的类别值归一且仍要求正确维度',()=>{
 assert.deepEqual(requestedFacts(prompt),['前述分类']);
 checkCoverage(prompt,plan('direction'),loaded);
 assert.throws(()=>checkCoverage(prompt,plan('other'),loaded),/缺少可核验/);
 assert.throws(()=>checkCoverage('按这个分类联动地图',plan('direction'),loaded),/无法唯一/);
 assert.throws(()=>checkCoverage(prompt,plan('direction'),{...loaded,data:{a:loaded.data.a.map(r=>({...r,other:r.direction}))}}),/无法唯一/);
 assert.deepEqual(requestedFacts('按商圈分类联动地图'),['商圈']);
});
