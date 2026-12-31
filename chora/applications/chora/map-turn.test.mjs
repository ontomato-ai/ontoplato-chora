import test from 'node:test';
import assert from 'node:assert/strict';
import {mapTurn,editProposal,applyProposal} from './map-turn.mjs';
import {blank} from '../../portable/new-map.mjs';
const plan={title:'园区分布',layers:[{name:'服务窗口'}],nodes:[{name:'等待时间'}]};
test('主聊天依据当前对象区分修改、新业务提问与独立制图',()=>{
 for(const text of ['请把底图切换到深色','把等待时间移到左侧','隐藏服务窗口','不新建地图，把这张图的点位改成绿色'])
   assert.equal(mapTurn(text,plan).kind,'edit',text);
 for(const text of ['另做一张地图','再画一张城市交通图','不要修改这张图，另做一张热力图'])
   assert.equal(mapTurn(text,plan).kind,'new',text);
 for(const text of ['这张图的黄色是什么意思？','哪些服务窗口等得最久','如果把底图换成深色会怎样','能否保存草稿？'])
   assert.equal(mapTurn(text,plan).kind,'ask',text);
});
test('写入意图不能从咨询、否定或混合请求中触发',()=>{
 for(const text of ['保存一下','把这张地图保存为草稿','保存到原草稿'])assert.equal(mapTurn(text,plan).kind,'save',text);
 for(const text of ['发布这张地图','重新发布'])assert.equal(mapTurn(text,plan).kind,'publish',text);
 for(const text of ['不要保存','不要发布','底图换成浅色并发布','保存「其他地图」','删除这张图','保存新的草稿'])
   assert(!['save','publish'].includes(mapTurn(text,plan).kind),text);
});
test('核对后再应用标题修改，过期请求不覆盖当前画布',()=>{
 const state={p:blank('原图')};
 const intent=mapTurn('把这张地图的标题改为「夜间通行」',state.p);
 const change=editProposal(state,intent);
 assert.equal(state.p.title,'原图');
 applyProposal(state,change);
 assert.equal(state.p.title,'夜间通行');
 assert.throws(()=>applyProposal(state,change),/变化/);
});
test('否定新建、标题和咨询不切走当前地图',()=>{
 for(const q of ['不要新建地图，把底图换成深色','把底图换成深色，不另建地图','不用另做一张图，把底图换成深色'])
   assert.equal(mapTurn(q,plan).command?.type,'base',q);
 for(const q of ['标题改成新地图','把标题改为「另做一张地图」'])assert.equal(mapTurn(q,plan).kind,'title');
 for(const q of ['如何创建新地图？','如果重新生成一张图会怎样'])assert.equal(mapTurn(q,plan).kind,'ask');
 assert.equal(mapTurn('换一张新的地图',plan).kind,'new');
});
test('多轮业务追问只向已核对来源加入统计和明细',()=>{
 const p=blank('配送');
 p.sources.push({id:'depots',kind:'ontology',type:'depot',name:'配送中心',display:{labels:{hours:'工时',region:'辖区'}}});
 const state={p,data:{value:{depots:[{hours:4,region:'东'},{hours:6,region:'西'}]}}};
 for(const [q,component] of [['还想知道配送中心平均工时是多少？','ChoraFormula'],['还想知道配送中心按辖区分别合计工时是多少？','ChoraBar'],['还需要逐条核查配送中心','ChoraTable']]){
  const turn=mapTurn(q,p);
  assert.equal(turn.component,component);
  const proposal=editProposal(state,turn);
  applyProposal(state,proposal);
  assert.throws(()=>editProposal(state,turn),/无需重复/);
 }
 assert.deepEqual(p.nodes[0].config,{operation:'AVG',measure:'hours'});
 assert.equal(p.filterBindings.length,3);
 assert.equal(mapTurn('另一个问题，运输路线如何安排？',p).kind,'new');
 for(const q of ['还想知道配送中心平均单价是多少？','还想知道配送中心按季节分别合计工时是多少？','不要再核对配送中心总数','还想知道其他单位的总数'])assert.notEqual(mapTurn(q,p).kind,'analysis');
 p.sources.push({...p.sources[0],id:'other'});
 assert.equal(mapTurn('还想知道配送中心总数是多少？',p).kind,'clarify');
});

test('省略指代只在来源唯一时继续，明确转向新业务时分离',()=>{
 const p=blank('核查');
 p.sources.push({id:'a',kind:'ontology',type:'first',name:'仓库',display:{labels:{qty:'库存'}}});
 assert.equal(mapTurn('那它们一共有多少条记录？',p).source,'a');
 assert.equal(mapTurn('它们平均库存是多少？',p).config.operation,'AVG');
 assert.equal(mapTurn('先不看仓库，改为分析路线的通行能力',p).kind,'new');
 for(const q of ['那其他货场有多少？','那它们超过十件的有多少？','不要统计它们的库存总数'])assert.notEqual(mapTurn(q,p).kind,'analysis');
 p.sources.push({...p.sources[0],name:'门店',id:'b',type:'second'});
 assert.equal(mapTurn('那它们一共有多少条记录？',p).kind,'clarify');
 assert.equal(mapTurn('仓库和外部网点各有多少？',p).kind,'clarify');
 const turn=mapTurn('仓库和门店分别有多少条记录？',p);
 assert.equal(turn.kind,'parallel');
 const state={p,data:{value:{a:[{qty:10}],b:[]}}};
 assert.throws(()=>editProposal(state,turn),/没有可用记录/);
 assert.equal(p.nodes.length,0);
 state.data.value.b=[{qty:7}];
 const proposal=editProposal(state,turn);
 applyProposal(state,proposal);
 assert.deepEqual(p.nodes.map(n=>n.source),['a','b']);
 assert.equal(new Set(p.nodes.map(n=>n.id)).size,2);
 assert.throws(()=>editProposal(state,turn),/无需重复/);
 p.nodes.pop();p.filterBindings.pop();
 const missing=editProposal(state,turn);
 assert.equal(missing.additions.length,1);
 assert.equal(missing.additions[0].node.source,'b');
 assert.throws(()=>applyProposal(state,proposal),/变化/);
});
