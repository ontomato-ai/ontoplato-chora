import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptyPlan,checkPlan} from '../src/multi/model.mjs';
import {checkSamples,angle,liveStamp,samplesOf} from '../src/multi/observations.mjs';
import {createState} from '../src/multi/state.mjs';
import {composeWidgets,configureLayer} from './map-components.mjs';
import {optionsFor} from './session-options.mjs';
import {verifyDesign} from './design.mjs';
const t=Date.parse('2026-12-29T10:00:00Z'),stamp=new Date(t).toISOString();
const history=JSON.stringify([[t-60000,25,60,35,7],[t,25.1,60.1,70,8]]);
const rows=['one','two'].map((key,i)=>({key,x:25.1,y:60.1,angle:i?null:70,group:'A',sequence:history,batch:stamp,at:stamp}));
const s={id:'objects',name:'移动对象',kind:'ontology',type:'moving',key:'key',x:'x',y:'y',
 display:{labels:Object.fromEntries(Object.keys(rows[0]).map(k=>[k,k]))}};
const cfg={samples:'sequence',track:'key',period:'at'};
const view={component:'ChoraPointLayer',category:'group',bearing:'angle',live:'batch'};
function build(){
 const plan=emptyPlan('观测快照');
 plan.sources.push(s);
 const layer={id:'layer',source:s.id,map:'map',type:'Point',name:'移动对象'};
 plan.layers.push(layer);
 configureLayer(plan,layer,{view},rows);
 composeWidgets(plan,{widgets:[{component:'ChoraPlayback',config:cfg},{component:'ChoraInfoCard',config:{device:'key'}}]},s,rows);
 return checkPlan(plan);
}
test('校验序列、单位、方向零值、缺测和当前点，拒绝错绑、逆序、越界及文本注入',()=>{
 assert(angle(0)&&!angle(null)&&!angle(360));
 for(const text of ['alert(1)','[[1,181,1]]','[[1,0,0],[1,2,3]]','[[1,0,0,360]]','[[1,0]]','[[1,0,1,null,"快"]]'])assert.throws(()=>samplesOf(text));
 assert.throws(()=>checkSamples(rows,s,{...cfg,track:'group'}));
 assert.throws(()=>checkSamples([{...rows[0],x:1}],s,cfg));
 const plan=build(),layer=plan.layers[0];
 assert.throws(()=>configureLayer(plan,layer,{view:{...view,bearing:'group'}},rows));
 assert.throws(()=>configureLayer(plan,layer,{view:{...view,live:'command'}},rows));
 assert.throws(()=>liveStamp(plan,{objects:[rows[0],{...rows[1],batch:'x'}]}));
 const options=optionsFor(plan,rows,Object.keys(rows[0]).map(field=>({field})));
 assert.deepEqual(options.sequences,['sequence']);
 assert(options.batches.includes('batch'));
});
test('点选后只移动该对象，不改变当前统计和源对象，清除后不串轨',()=>{
 const plan=build(),state=createState(plan);
 state.rows.objects=rows;
 const [player,card]=plan.nodes;
 assert(!JSON.parse(card.config.infoFields).includes('sequence'));
 assert(!state.rendered.value.layer.trails);
 state.select(plan.layers[0],{ids:['one']});
 assert.equal(state.rendered.value.layer.trails[0].length,2);
 state.cursors.set(player.id,{key:'one',time:t-60000});
 const scene=state.rendered.value.layer;
 assert.deepEqual(scene.data.map(p=>p.position),[[25,60],[25.1,60.1]]);
 assert.equal(scene.data[0].observedBearing,35);
 assert.equal(scene.data.length,2);
 assert.equal(rows[0].x,25.1);
 state.select(plan.layers[0],{ids:['two']});
 assert.equal(state.rendered.value.layer.trails[0].length,2);
 state.reset();
 assert.equal(state.cursors.size,0);
});
test('v2 保持全量比对，v3 仅接受同归属、同来源、同计划且批次前进的变化',()=>{
 const original={hash:'one',live:{binding:'a',stamp}};
 const next={hash:'two',live:{binding:'a',stamp:new Date(t+60000).toISOString()}};
 verifyDesign({hash:'one'},{hash:'one'},2);
 verifyDesign(original,next,3);
 for(const args of [[{hash:'one'},{hash:'two'},2],[original,next,2],[next,original,3],
   [original,{...original,hash:'new'},3],[original,{...next,live:{...next.live,binding:'other'}},3],
   [{hash:'one'},next,3],[original,next,4]])assert.throws(()=>verifyDesign(...args));
});
