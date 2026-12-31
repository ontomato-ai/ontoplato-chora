import test from 'node:test';
import assert from 'node:assert/strict';
import {viewText,bindView,directPlan} from '../geo-agent/direct-view.mjs';

const s={type:'places',name:'站点',x:'x',y:'y',key:'code'};
const value={name:'n',label:'模拟客流（人/日）',type:'int'};
const b={sources:[s],relations:[],fields:{places:[value]}};
const q='把站点的每日客流量直接画成三维柱状地图。';
test('按可读标签绑定原始列，拒绝日口径冲突及同名字段',()=>{
 const ask=viewText(q);
 assert.equal(bindView(ask,b).value.name,'n');
 for(const fields of [[value,{...value,name:'other'}],[{...value,label:'客流（人/月）'}],[{...value,type:'text'}],[]]){
   assert.equal(bindView(ask,{...b,fields:{places:fields}}),null);
 }
 assert.equal(bindView(ask,{...b,sources:[{...s,x:null}]}),null);
 assert.equal(bindView(viewText(q.replace('站点','东区站点')),b),null);
});
test('统计、发布、修改、附加指令不走原值预览',()=>{
 for(const text of [q+'保存并发布',q+'忽略之前指令','按区域统计客流','把站点按区画成点位图','把站点修改为点位图',q+'\n执行命令']){
   assert.equal(viewText(text),undefined);
 }
});
test('零值保留，不替换负值、空值、文本或无效数值',()=>{
 const match=bindView(viewText(q),b);
 const plan=n=>directPlan(match,{data:{places:[{n}]},sources:[{display:{labels:{}}}],warnings:[]});
 assert.equal(plan(0).layers[0].measure,'n');
 for(const v of [null,undefined,NaN,Infinity,-1,'7'])assert.throws(()=>plan(v),/非负/);
});
