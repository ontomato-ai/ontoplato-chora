import assert from 'node:assert/strict';
import test from 'node:test';
import {sceneGuidance,sceneInput} from './scene-input.mjs';
import {sceneChoices} from './map-scene.mjs';
import {sessionChoices} from './session-options.mjs';

const point={component:'ChoraPointLayer'};
const layer={type:'river_freight',view:point,widgets:[]};
const q='货轮航行无人值守演示，轮流近看不同船只';
test('错位参数归位留痕，不改变模型原始参数或丢弃交互',()=>{
 for(const input of [
   {...layer,scene:'globe',presentation:'immersive',view:{...point,fleet:'tour',nameField:'ship'}},
   {...layer,view:{...point,scene:'tour',presentation:'immersive',nameField:'ship'}}
 ]){
   const original=structuredClone(input);
   const {config,corrections}=sceneInput(sessionChoices([input]));
   assert.deepEqual(input,original);
   assert.equal(corrections[0].index,0);
   assert.equal(corrections[0].changes[0].value,'tour');
   assert.deepEqual(sceneChoices(config,q),[{...layer,scene:'tour',presentation:'immersive',view:{...point,nameField:'ship'}}]);
   assert.deepEqual(sceneInput(config),{config,corrections:[]});
   assert.throws(()=>sceneChoices(config,q+'，全程只看一艘'),/意图/);
 }
});
test('二维与巡演冲突返回可修正的具体路径，不猜字段、不覆盖筛选条件',()=>{
 const bad={...layer,scene:'flat',presentation:'immersive',view:{...point,fleet:'tour',typeField:'code',sequence:'route'}};
 assert.throws(()=>sceneInput([bad]),/scene 与 view.fleet 冲突.*顶级 scene="tour"/);
 assert.throws(()=>sceneInput([{...bad,scene:'tour'}]),/船位绑定/);
 assert.throws(()=>sceneInput([{...layer,view:{...point,fleet:'<script>'}}]),/可用值/);
 assert.throws(()=>sceneInput([{...layer,scene:'follow',view:{...point,adaptive:true}}]),/adaptive/);
 assert.throws(()=>sceneInput([{...layer,scene:'fleet',widgets:[{component:'ChoraPlayback'}]}]),/ChoraPlayback/);
 const fixed={...layer,scene:'flat',filter:{field:'group',op:'eq',value:'B'}};
 assert.deepEqual(sceneInput([fixed]).config,[fixed]);
});
test('仅向可回放船位来源说明轮巡用法，不由问句强制指定场景',()=>{
 const source={options:{fleet:{scenes:['fleet','follow','tour']}}};
 assert.equal(sceneGuidance([{options:{}}],q),'');
 assert.doesNotMatch(sceneGuidance([{options:{fleet:{scenes:['fleet']}}}],q),/用 tour/);
 assert.match(sceneGuidance([source],q),/用 tour/);
 assert.match(sceneGuidance([source],q+'，不要自动切换目标'),/不选 tour/);
 assert.equal(sceneChoices(sceneInput([layer]).config,q)[0].scene,undefined);
});

test('表格列归位仅改表格，保留布局列数和原始输入',()=>{
 const table={component:'ChoraTable',config:{columns:['a','b']}};
 const grid={component:'ChoraWidgetPanel',config:{columns:2}};
 const {config,corrections}=sceneInput([{widgets:[table,grid]}]);
 assert.equal(config[0].widgets[0].config.displayColumns,'["a","b"]');
 assert.deepEqual(config[0].widgets[1],grid);
 assert.deepEqual(table.config.columns,['a','b']);
 assert.equal(corrections[0].changes.length,1);
 assert.throws(()=>sceneInput([{widgets:[{...table,config:{columns:['a','a']}}]}]),/不重复/);
});
