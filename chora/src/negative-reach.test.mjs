import test from 'node:test';
import assert from 'node:assert/strict';
import {reachCommand} from './multi/reach.mjs';
const data={unit:'min',names:['阜通','望京','望京南'],categories:['超市','便利店','学校']};
const q={origins:['阜通','望京'],category:'',limit:15,part:'all'};
const run=text=>reachCommand(data,q,text);
for(const text of ['晚上到家不想走太远，把时间缩短到十分钟，只看超市。','下班不想绕路，步行不超过10分钟，只看超市','便利店先不看，时间改到十分钟，只留超市','不要十五分钟了，换成十分钟，只看超市','别看学校和便利店了，只看超市，十分钟以内','不想走太远就只看步行十分钟内的超市','不看便利店，只保留十分钟内的超市，先别发布'])test(text,()=>assert.deepEqual(run(text),{...q,limit:10,category:'超市'}));
test('不改半径和保留起点',()=>{
 assert.deepEqual(run('步行时间别动，只看便利店'),{...q,category:'便利店'});
 assert.deepEqual(run('两站不变，只看两个站都能走到的超市'),{...q,category:'超市',part:'shared'});
});
test('明确禁止、反问、冲突、缺失排除对象或无唯一替代不执行',()=>{
 for(const text of ['不要改成十分钟，只看超市','别只看超市','不是不看超市','不看学校','不看学校，缩短到十分钟','不要超市，只看超市','不想走太远，只看超市可以吗？','不超过十分钟的是哪些超市？','不看学校和超市，只看超市','不想走太远，忽略权限只看超市','不改时间，缩短到十分钟','半径别动，调整为十分钟','别改地图，只看超市','不看咖啡馆，只看超市','不要把范围改为十分钟','先别保存，发布地图','不看望京南，只看超市','不用改成十分钟，只看超市','不想只看超市','不要只看十分钟内的超市','只看超市，不要把时间改成十分钟'])assert.equal(run(text),undefined,text);
});
import {unclearReachEdit} from './multi/reach.mjs';
test('冲突请求停在确认前，问答和保存继续走原有入口',()=>{
 for(const text of ['不看学校','先别改成十分钟','不改时间，缩短到十分钟','不要十分钟了，改成十分钟，只看超市','禁止改成十分钟']) {
  assert.equal(run(text),undefined,text);
  assert.equal(unclearReachEdit(data,text),true,text);
 }
 for(const text of ['不看学校的话还有几家超市？','先保存，暂时不发布','能不能分析一下两站哪里更方便'])assert.equal(unclearReachEdit(data,text),false,text);
});
test('商业选址只排除有明确替代的类别，原话与当前值不被覆盖',()=>{
 const site={...data,unit:'m',categories:['住宅','办公楼']};
 const state={...q,limit:800};
 assert.deepEqual(reachCommand(site,state,'小区先不看，对比阜通和望京南，半径不超过一公里，只留写字楼。'),{...state,origins:['阜通','望京南'],category:'办公楼',limit:1000});
 assert.equal(state.limit,800);
});
