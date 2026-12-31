import test from 'node:test';
import assert from 'node:assert/strict';
import {scatterSelection} from './comparative-widget-data.mjs';
import {interactionCandidate,checkInteraction} from '../geo-agent/interactions.mjs';
import {simpleChartRequest} from '../geo-agent/simple-chart.mjs';
const source={name:'服务站',type:'site',key:'id',x:'lng',y:'lat'};
const bindings={sources:[source],fields:{site:[{name:'area',label:'分区',type:'text'},{name:'demand',label:'需求量',type:'number'}]}};
test('明确的分组展示生成统计图并绑定地图，缺图被拦截',()=>{
 for(const [request,expected] of [['分区看数量','ChoraBar'],['分区看占比','ChoraPie'],['需求量画直方图','ChoraHistogram']]){
   const c=interactionCandidate('帮我画张服务站地图，按'+request+'。',bindings);
   assert.equal(c.create.nodes[0].component,expected);
   assert.deepEqual(c.create.filterBindings[0].targets,['locations']);
   assert.throws(()=>checkInteraction(c,{...c.create,sources:[{id:'site',type:'site'}],nodes:[]}),/保留/);
 }
});
test('禁止忽略新增条件、歧义和计量类型',()=>{
 const q='帮我画张服务站地图，按分区看占比';
 for(const s of ['，只看东部','保存','。发布','，加一个排名'])assert.equal(simpleChartRequest(q+s),undefined);
 for(const b of [{...bindings,sources:[source,source]},{...bindings,fields:{site:[...bindings.fields.site,bindings.fields.site[0]]}}])
   assert(interactionCandidate(q,b).clarify);
 assert(interactionCandidate(q.replace('分区','需求量'),bindings).clarify);
});
test('重叠点按可见记录主键一起选中，再次点击清除，不误选邻近值',()=>{
 const rows=[{id:1,x:2,y:0},{id:'1',x:2,y:0},{id:3,x:2.0001,y:0}];
 const select=(pair,previous)=>scatterSelection(rows,'id',{x:'x',y:'y'},pair,previous);
 const active=select([2,0]);
 assert.deepEqual(active,{field:'id',values:[1,'1']});
 assert.equal(select([2,0],active),null);
 assert.deepEqual(select([2.0001,0],active).values,[3]);
 for(const pair of [[NaN,0],[1,null],[3,0],[]])assert.equal(select(pair),undefined);
});
