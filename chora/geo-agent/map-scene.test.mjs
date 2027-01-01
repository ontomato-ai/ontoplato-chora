import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneChoices,applyScene} from './map-scene.mjs';
import {checkPlan} from '../src/multi/model.mjs';
import {blank,withLayer} from '../portable/new-map.mjs';
import {appliedFeatures} from '../applications/chora/preview-continuation.mjs';

function sample(q,labels={},extra={},choice={}){
 const source={id:'river',type:'transport',kind:'ontology',key:'uid',x:'east',y:'north',name:'内河运输',
   display:{labels:{uid:'MMSI',classNo:'船型码',east:'经度',north:'纬度',points:'历史',...labels}}};
 const plan=withLayer(blank('河运'),source,{map:'map',type:'Point'});
 const rows=[{uid:9,classNo:52,east:10,north:11,points:'[[1000,9,11],[2000,10,11]]',...extra}];
 const config=sceneChoices([{type:'transport',widgets:[],...choice}],q);
 applyScene(plan,{river:rows},config);
 checkPlan(plan);
 return {map:plan.maps[0],ship:plan.layers[0].voyage,receipt:appliedFeatures(config,{})[0]};
}
test('异名采样和船型列按可读标签与实际行选择，跟船与自动运镜分离',()=>{
 const {map,ship,receipt}=sample('回放船队，自动运镜环绕');
 assert.equal(map.globe,true);
 assert.equal(ship.typeField,'classNo');
 assert.equal(ship.samples,'points');
 assert.equal(ship.director,true);
 assert.equal(receipt.playback,true);
 assert.equal(ship.selected,9);
 const follow=sample('跟随船舶');
 assert.deepEqual(follow.map.center,[9,11]);
 assert.equal(follow.ship.follow,true);
 assert.equal(follow.ship.director,undefined);
});
test('平面请求优先，旧附件和普通查询不自动增加模型',()=>{
 assert.equal(sample('二维展示船队',{}, {},{scene:'globe'}).map.globe,false);
 assert.equal(sample('二维回放船队').ship.timeline,true);
 assert.equal(sample('查看分布').ship,undefined);
 assert.equal(sample('三维柱状图').map.globe,undefined);
 const plain={uid:'车号',classNo:'车型码'};
 assert.equal(sample('三维地球',plain).ship,undefined);
 assert.throws(()=>sample('船舶自动运镜',plain),/船舶本体/);
 assert.throws(()=>sample('位置',{}, {},{scene:'tour'}),/自动运镜意图/);
});
test('拒绝逆序、越界、末点漂移与歧义历史，未知编码不冒充具体船型',()=>{
 for(const points of ['[[2000,9,11],[1000,10,11]]','[[1000,181,11],[2000,10,11]]','[[1000,9,11],[2000,10,12]]'])
   assert.throws(()=>sample('船舶回放',{},{points}),/有序船位/);
 assert.throws(()=>sample('船舶回放',{more:'历史二'},{more:'[[1000,9,11],[2000,10,11]]'}),/唯一/);
 assert.equal(sample('船舶回放',{classNo:'业务编号'}).ship.model,'generic');
});
test('显式禁止回放时不启动，其他业务的追踪不套用航船模型',()=>{
 assert.equal(sample('三维船舶分布，不要回放').ship.timeline,undefined);
 assert.equal(sample('公交车跟随回放').ship,undefined);
 assert.throws(()=>sample('船队不要自动运镜',{}, {},{scene:'tour'}),/自动运镜意图/);
});
test('无人值守允许模型自行选择布局和轮巡，不能由演示话术强制开启',()=>{
 const q='内河调度交接班无人值守演示';
 assert.equal(sample(q).ship,undefined);
 const {ship,map}=sample(q,{},{},{scene:'tour',presentation:'immersive'});
 assert.equal(ship.director,true);
 assert.equal(map.presentation,'immersive');
 const fixed=sample(q,{},{},{scene:'follow',presentation:'dashboard'});
 assert.equal(fixed.ship.director,undefined);
 assert.equal(fixed.map.presentation,'dashboard');
 assert.throws(()=>sample(q+'不要自动运镜',{},{},{scene:'tour'}),/运镜意图/);
 for(const choice of [{scene:'flat',presentation:'immersive'},{scene:'tour',presentation:'invalid'}])
   assert.throws(()=>sample(q,{},{},choice),/展示布局/);
});

test('异名航班序列与车辆序列共享镜头契约，不依赖来源名',()=>{
 const labels={uid:'航班呼号',classNo:'编号'};
 const points='[[1000,9,11,0,null,300],[2000,10,11,0,null,500]]';
 const air=sample('跟随一架飞机',labels,{points},{scene:'follow'});
 assert.equal(air.ship.model,'aircraft');
 assert.equal(air.ship.follow,true);
 const car=sample('无人值守轮流展示',{...labels,uid:'车辆编号'},{},{scene:'tour'});
 assert.equal(car.ship.model,'car');
 assert.equal(car.ship.director,true);
 assert.throws(()=>sample('跟随一辆车',{...labels,uid:'车辆编号'},{points},{scene:'follow'}),/有序/);
});

test('同源实时图层保留控件，显式维度优先，不创建第二个时钟',()=>{
 const widgets=[{component:'ChoraPlayback'}];
 const input={type:'traffic',scene:'globe',presentation:'dashboard',view:{component:'ChoraPointLayer',live:'ts'},widgets};
 const [flat]=sceneChoices([input],'不用3D，按车牌查询');
 assert.equal(flat.scene,'flat');
 assert.equal(flat.presentation,undefined);
 assert.equal(input.presentation,'dashboard');
 const [three]=sceneChoices([flat],'三维观察车辆');
 assert.equal(three.scene,'globe');
 assert.equal(three.widgets,widgets);
 const plan={maps:[{}],layers:[{type:'Point',source:'s',live:'ts'}],nodes:widgets,
   sources:[{id:'s',x:'x',y:'y',display:{labels:{uid:'车牌号'}}}]};
 applyScene(plan,{s:[{uid:'A'}]},[three]);
 assert.equal(plan.maps[0].globe,true);
 assert.equal(plan.layers[0].voyage,undefined);
 assert.equal(plan.nodes,widgets);
});
