import {test} from 'node:test';
import assert from 'node:assert/strict';
import {focusMenu,expandFocus,verifyFocus} from '../geo-agent/focus.mjs';
import {compactDetails} from '../geo-agent/choices.mjs';
import {compose} from '../geo-agent/compose.mjs';
import {validateScope} from '../geo-agent/scope.mjs';
import {scoped} from './multi/model.mjs';

const points=[1,2,3].map(i=>({asset:'SENSOR-'+i,lon:101+i,lat:25,name:'监测点'+i,status:i===2?'on':'off',internal:'meta'}));
const site={id:'stations',type:'stations',name:'站点',key:'asset',kind:'ontology',x:'lon',y:'lat',
 display:{labels:Object.fromEntries(Object.keys(points[0]).map(k=>[k,k]))}};
const zones=['南岸','中心','山谷'].map((name,i)=>{
 const x=102+i;
 return {name:name+'（示例）',id:'z'+i,geometry:{type:'Polygon',coordinates:[[[x-.4,24],[x+.4,24],[x+.4,26],[x-.4,26],[x-.4,24]]]}};
});
const bindings={sources:[site],focus:{anchor:site.type,terms:{stations:['站点']},technicalFields:{stations:['internal']}},
 relations:[],zones:true,predicates:[{title:'当前告警站点',terms:['报警','告警'],type:site.type,field:'status',equals:'on',values:['on','off']}]};
const menu=text=>focusMenu(text,bindings,zones,()=>true);
function build(text){
 const options=menu(text);
 const spec=expandFocus(options,{title:'现场',pick:options.pick});
 const loaded={sources:[site],data:{stations:points},warnings:[]};
 if(options.areas){
  loaded.data.areas=zones;
  loaded.sources.push({id:'areas',kind:'zones',name:'范围',geometry:'geometry',key:'id'});
 }
 const plan=compactDetails(compose(spec,loaded,bindings),bindings);
 validateScope(text,plan,loaded,bindings,{create:true});
 const views=scoped(plan,loaded.data,[]);
 const summary=verifyFocus(options,plan,views);
 return {plan,views,summary,options,data:loaded.data};
}
test('区域由登记边界和问句顺序决定，独立圈选不能让对侧点位消失',()=>{
 const {plan,summary,data}=build('左右比较山谷和中心的站点，报警的突出，两边分别圈选');
 assert.deepEqual(plan.maps.map(m=>m.focus.id),['z2','z1']);
 assert.deepEqual(summary.map(x=>[x.positions,x.counts['当前告警站点']]),[[1,0],[1,1]]);
 assert.deepEqual(plan.controls.map(c=>c.map),plan.maps.map(m=>m.id));
 for(const [i,m] of plan.maps.entries()){
  const v=scoped(plan,data,[{owner:m.id,source:site.id,geometry:zones[0].geometry}]);
  assert.equal(v['positions_'+i].rows.length,0);
  assert.equal(v['positions_'+(1-i)].rows.length,1);
 }
});
test('对比任意数量的命名范围，不要求的图层和交互不会自动加入',()=>{
 const {plan}=build('对照南岸、中心和山谷的站点');
 assert.deepEqual(plan.maps.map(m=>m.focus.id),['z0','z1','z2']);
 assert.equal(plan.layers.length,3);
 assert(!plan.controls.some(c=>c.tools.includes('box')));
 assert(!plan.nodes.length);
});
test('只用实际主键聚焦一个对象，详情绑定列名，缺失编号不降级为所有对象',()=>{
 const {summary,plan,views}=build('只看站点 SENSOR-2 的位置和属性');
 assert.equal(summary[0].positions,1);
 assert.deepEqual(views.properties.rows,[points[1]]);
 assert.equal(plan.nodes[0].config.device,'asset');
 assert(!plan.nodes[0].config.infoFields.includes('internal'));
 assert.equal(build('定位站点 SENSOR-1').plan.nodes.length,0);
 assert.throws(()=>build('定位站点 SENSOR-99'),/未唯一命中/);
});
test('未知项、跨对象、歧义、混合业务、缺权限不能擅自选择',()=>{
 for(const q of ['查看站点总览','站点 SENSOR-1 和 SENSOR-2 详情','站点 SENSOR-2 详情，计算实付金额','圈选热点，画站点热力图','站点 SENSOR-2 的趋势和详情'])assert(!menu(q));
 assert(!focusMenu('定位站点 SENSOR-2',bindings,zones,()=>false));
 assert(!focusMenu('比较山谷和中心的站点',bindings,[...zones,{id:'extra',name:'山谷（新）'}],()=>true));
 const options=menu('站点 SENSOR-1 的详情');
 for(const pick of [['unknown'],['positions','positions'],['positions','unknown']])
  assert.throws(()=>expandFocus(options,{title:'测试',pick}),/候选项/);
 const {plan,views}=build('定位站点 SENSOR-2');
 assert.throws(()=>verifyFocus(options,plan,views),/实际主键/);
});
test('精简参数夹带另一个范围时拒绝，依据原候选重提可成功，不能把主键值用作列名',()=>{
 const options=menu('站点 SENSOR-1 的详情');
 const selected={title:'核对',pick:options.pick};
 assert.throws(()=>expandFocus(options,{...selected,scope:{id:'SENSOR-3'}}),/title 和 pick/);
 const spec=expandFocus(options,selected);
 assert.equal(spec.maps[0].focus.id,'SENSOR-1');
 assert.equal(spec.nodes[0].config.device,'asset');
 spec.nodes[0].config.device='SENSOR-1';
 assert.throws(()=>compose(spec,{sources:[site],data:{stations:points},warnings:[]},bindings),/主键列名 asset/);
});
