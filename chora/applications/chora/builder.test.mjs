import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyPlan} from '../../src/multi/model.mjs';
import {portablePlan} from '../../portable/protocol.mjs';
import {cardAttributes,checkCardStyle} from '../../src/multi/card-style.mjs';
import {objects,newWidget,duplicate,insert,gallery} from './builder.mjs';

const plan={...emptyPlan('门店展示'),sources:[{id:'shops',kind:'ontology',type:'shops',key:'id',x:'x',y:'y',
 display:{labels:{id:'编号',x:'经度',y:'纬度',district:'区域',count:'订单数',mixed:'非数字',hidden:'收入'}}}],
 layers:[{id:'points',type:'Point',source:'shops',map:'map',name:'门店'}]};
const [item]=objects(plan,{shops:[{id:1,x:120,y:31,district:'西区',count:12,mixed:'17',internal:1}]});
test('组件库只展示当前可读的业务项，屏蔽坐标和未返回字段',()=>{
 assert.equal(item.name,'门店');
 assert.deepEqual(item.fields.map(f=>f.key),['id','district','count','mixed']);
 assert.deepEqual(item.fields.filter(f=>f.numeric).map(f=>f.key),['count']);
 assert.deepEqual(objects(plan,{}),[]);
 assert.throws(()=>newWidget(item,'ChoraBar',{dimension:'hidden'},'bar'));
 assert.throws(()=>newWidget(item,'ChoraBar',{dimension:'district',measure:'mixed'},'bar'));
});
test('七种组件按同一存储契约往返，新增及移动不会改动原图',()=>{
 for(const kind of Object.keys(gallery)){
   const n=newWidget(item,kind,{dimension:'district',measure:'count'},'example');
   const nodes=insert(plan,n,'side:left');
   const saved=portablePlan(JSON.parse(JSON.stringify({...plan,nodes})));
   assert.equal(saved.nodes[0].side,'left');
   assert.equal(saved.nodes[0].component,kind);
   assert.equal(plan.nodes.length,0);
 }
});
test('复制不共享外观和统计设置，不会产生第二个主视图',()=>{
 const n=newWidget(item,'ChoraFormula',{},'card');
 n.cardStyle={width:323,height:151,color:'#6b37de',fontSize:38};
 n.side='left';n.layout='primary';
 const copy=duplicate(n,'other');
 copy.config.operation='SUM';copy.config.measure='count';copy.cardStyle.width=600;
 const saved=portablePlan({...plan,nodes:[n,copy]});
 assert.equal(saved.nodes[0].config.operation,'COUNT');
 assert.deepEqual(saved.nodes[0].cardStyle,n.cardStyle);
 assert.equal(n.cardStyle.width,323);
 assert.equal(copy.layout,undefined);
 assert.equal(cardAttributes(n.cardStyle).style.width,'323px');
 assert.throws(()=>insert({...plan,nodes:[n]},n));
});
test('外观仅允许有限的像素值和六位颜色，不接收任意样式',()=>{
 assert.deepEqual(cardAttributes(undefined),{});
 for(const style of [null,[],{width:Infinity},{width:2},{height:-4},{fontSize:1.2},{color:'url(x)'},{position:'fixed'}]){
   assert.throws(()=>checkCardStyle(style));
   assert.throws(()=>portablePlan({...plan,nodes:[{...newWidget(item,'ChoraFormula',{},'card'),cardStyle:style}]}));
 }
});

import {placedPlan} from './builder.mjs';
import {dropBox} from '../../src/multi/free-drop.mjs';
import {frames,collisions} from '../../src/multi/free-geometry.mjs';
test('自由画布七种落点校验、边界和自动避让',()=>{
 const prev=JSON.stringify(plan);
 for(const type of Object.keys(gallery)){
   const node=newWidget(item,type,{dimension:'district'},'new-card');
   const box=dropBox(type,{x:1000,y:0});
   assert.equal(box.x+box.w,1000);
   assert.equal(box.y,0);
   const next=placedPlan(plan,node,box);
   assert.deepEqual(portablePlan(next).nodes[0].freeBox,box);
   assert.equal(collisions(frames(next)).size,0);
   assert.equal(collisions(frames(placedPlan(plan,node,box,false))).size,2);
   assert.throws(()=>placedPlan(plan,node,{...box,y:100001}));
 }
 assert.equal(JSON.stringify(plan),prev);
});
import {looks,beautify} from '../../portable/beautify.mjs';
test('美化预览不改原图，保留第三方底图、关联和数据口径',()=>{
 const p=structuredClone(plan);
 p.maps[0].provider='none';
 const f=placedPlan(p,newWidget(item,'ChoraFormula',{},'total'),{x:0,y:0,w:500,h:160});
 const g=placedPlan(f,newWidget(item,'ChoraBar',{dimension:'district'},'group'),{x:510,y:0,w:490,h:300});
 const old=JSON.stringify(g);
 for(const k of Object.keys(looks)){
   const {next}=beautify(g,k,false);
   assert.deepEqual(next.maps,g.maps);
   assert.deepEqual(next.layers,g.layers);
   assert.deepEqual(next.sources,g.sources);
   assert.deepEqual(next.nodes[0].config,g.nodes[0].config);
   assert.deepEqual(next.nodes.map(n=>n.freeBox),g.nodes.map(n=>n.freeBox));
   assert.equal(next.nodes[1].config.palette,looks[k].palette);
   assert.equal(next.nodes[0].cardStyle.color,looks[k].color);
   assert.equal(collisions(frames(beautify(g,k,true).next)).size,0);
 }
 assert.throws(()=>beautify(g,'unknown',true));
 assert.throws(()=>portablePlan({...g,freeTheme:'unknown'}));
 assert.equal(JSON.stringify(g),old);
});
