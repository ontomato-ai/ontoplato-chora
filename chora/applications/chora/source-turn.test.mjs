import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceTurn,sourceChoices} from './source-turn.mjs';
import {sourceExtension} from '../../portable/source-extension.mjs';
const directory=[['a','巡检点'],['b','补给站']];
const config=[{type:'a',widgets:[]}];
test('追加来源后按方向计算并更新原半径',()=>{
 const added=sourceChoices(sourceTurn('再把补给站加进来一起看'),config,directory);
 const first=sourceChoices(sourceTurn('每个巡检点周围0.5公里内有多少补给站？'),added.next,directory);
 assert.equal(first.next[0].join.meters,500);
 assert.equal(first.next[0].join.type,'b');
 const again=sourceChoices(sourceTurn('把统计半径改为300米，重新核算'),first.next,directory);
 assert.equal(again.next[0].join.meters,300);
 assert.equal(first.next[0].join.meters,500);
 assert.equal(config.length,1);
});
test('拒绝歧义、非直线及复合请求',()=>{
 for(const text of ['不要加入补给站','把标题改为500米','每个巡检点步行500米内有多少补给站'])assert.equal(sourceTurn(text),undefined);
 assert.equal(sourceTurn('半径改为0米').kind,'clarify');
 assert.throws(()=>sourceChoices(sourceTurn('再加入补给站'),config,[...directory,['c','补给站']]));
 assert.throws(()=>sourceChoices(sourceTurn('每个巡检点周围500米内有多少补给站'),[...config,...config],directory));
});
test('来源扩展不可替换原绑定、筛选或关系',()=>{
 const before={choraLayers:[{...config[0],cue:'巡检点'}],sources:[{id:'x'}],relations:[]};
 const after={choraLayers:[...before.choraLayers,{type:'b',cue:'补给站',widgets:[]}],sources:[{id:'x'},{id:'y'}],relations:[]};
 assert(sourceExtension(before,after));
 assert(!sourceExtension(after,before));
 assert(!sourceExtension(before,{...after,relations:[{}]}));
 assert(!sourceExtension(before,{...after,sources:[{id:'y'},{id:'x'}]}));
 assert(!sourceExtension(before,{...before,choraLayers:[{...before.choraLayers[0],filter:{}}]}));
});
import {historyTurn,historyRouter} from './history-turn.mjs';
test('按可读目录的唯一简称匹配，冲突不选',()=>{
 const dir=[['a','北区巡检点'],['b','北区补给站']];
 assert.equal(sourceChoices(sourceTurn('再把补给站加进来一起看'),config,dir).next[1].type,'b');
 assert.throws(()=>sourceChoices(sourceTurn('再把补给站加进来一起看'),config,[...dir,['c','南区补给站']]));
 for(const [q,op] of [['每个巡检点距离最近的补给站','nearest'],['每个巡检点范围内有多少补给站','within'],['每个巡检点与哪些补给站相交','intersects']])
   assert.equal(sourceChoices(sourceTurn(q),config,dir).next[0].join.op,op);
});
test('复合关联条件不能放宽已有筛选',()=>{
 const filter={field:'a',op:'present'},join={op:'radius',meters:300,type:'b',keep:'all'};
 const old={...config[0],join,filter};
 const {next}=sourceChoices(sourceTurn('只看关联数量至少2且不超过8'),[old],directory);
 assert.deepEqual(next[0].filter.all[0],filter);
 const original={sources:[{id:'x'}],choraLayers:[old]};
 assert(sourceExtension(original,{...original,choraLayers:next}));
 next[0].filter.all[0].field='b';
 assert(!sourceExtension(original,{...original,choraLayers:next}));
 assert.equal(sourceTurn('只看关联数量至少2或超过5').kind,'clarify');
});
test('跨地图只在当前会话定位，未保存和多目标阻止切换',()=>{
 assert.deepEqual(historyTurn('回到第一张地图，把半径改为200米',1,2),{target:0,request:'把半径改为200米'});
 assert(historyTurn('上一张图',0,2).message);
 assert(historyTurn('第一张图和第二张图',0,2).message);
 const a={},b={},c={},r=historyRouter(),host={querySelectorAll:()=>[c,a,b]};
 let open='',saved=false;
 r.register(c,{session:'other',open:()=>assert.fail()});
 r.register(a,{session:'s',open:q=>open=q});
 r.register(b,{session:'s',close:()=>saved});
 assert.equal(typeof r.route(host,b,'上一张图，重新统计'),'string');
 assert.equal(open,'');
 saved=true;
 assert.equal(r.route(host,b,'上一张图，重新统计'),true);
 assert.equal(open,'重新统计');
});
test('主体简称同时命中目录中其它主题，不把其它主题误作距离目标',()=>{
 const dir=[['a','北区巡检点'],['b','北区补给站'],['c','北区巡检点排班']];
 const turn=sourceTurn('每个巡检点周围500米内有多少补给站？');
 assert.equal(sourceChoices(turn,config,dir).next[0].join.type,'b');
 assert.throws(()=>sourceChoices(turn,config,[...dir,['d','南区补给站']]));
});
test('完整对象名优先于派生主题，同简称同后缀仍须澄清',()=>{
 const dir=[['a','北区巡检点'],['b','北区补给站'],['c','北区补给站排班']];
 for(const target of ['补给站','北区补给站']){
  const turn=sourceTurn('每个巡检点范围内有多少'+target);
  assert.equal(sourceChoices(turn,config,dir).next[0].join.type,'b');
 }
 assert.throws(()=>sourceChoices(sourceTurn('每个巡检点范围内有多少补给站'),config,[...dir,['d','南区补给站']]));
});

import {topicTurn} from './history-turn.mjs';
test('主题按当前对话的原问题与来源定位，同名和跨主题请求不切换',()=>{
 const entries=['北岸仓库的补货压力','南区仓库的配送效率'].map(s=>({topics:()=>[s]}));
 assert.deepEqual(topicTurn('回到之前讨论补货压力的那张地图，重新统计',entries),{target:0,request:'重新统计'});
 assert.equal(topicTurn('切回配送效率那张图',entries).target,1);
 assert(topicTurn('打开仓库那张地图',entries).message);
 assert(topicTurn('回到陌生主题那张图',entries).message);
 assert.equal(topicTurn('新建配送效率分析',entries),undefined);
});
test('历史主题支持重排、多来源同义指代，重名不自动切换',()=>{
 const entries=[{topics:()=>['仓库附近','配送效率']},{topics:()=>['仓库周边','订单数量']}];
 assert.deepEqual(topicTurn('继续看之前关于配送效率和仓库周围的分析，改为500米',entries),{target:0,request:'改为500米'});
 assert(topicTurn('切回刚才聊的仓库周围那张图',entries).message);
});
