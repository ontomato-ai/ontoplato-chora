import test from 'node:test';
import assert from 'node:assert/strict';
import {noteField,notePoints,renderNotes} from './multi/value-notes.mjs';
const source={key:'id',x:'lon',display:{labels:{id:'编号',lon:'经度（度）',area:'公园面积（英亩）',price:'票价'}}};
const point={type:'Point',source:'parks'};
const notes=(layer,values)=>notePoints(layer,source,values.map((area,i)=>({row:{id:i,area},position:{x:120+i*300,y:120}})),'area',p=>p,800,400);
test('普通点图优先绑定指标，同源多指标不猜，唯一带单位的候选排除坐标',()=>{
 const nodes=['area','price'].map(measure=>({source:'parks',config:{measure}}));
 assert.equal(noteField(point,source,[]),'area');
 assert.equal(noteField(point,source,nodes),undefined);
 assert.equal(noteField(point,source,nodes.slice(1)),'price');
 assert.equal(noteField({...point,type:'Column',measure:'price'},source,nodes),'price');
 assert.equal(noteField({...point,type:'Arc'},source,nodes),undefined);
});
test('零值、微小负值和缺失值分开处理，超出视野不标',()=>{
 const pts=notes(point,[0,-0.00001,null,12]);
 assert.deepEqual(pts.map(p=>p.label?.[0].value),['0英亩','-0.00001英亩',undefined]);
 assert.equal(renderNotes(pts,800,400).length,2);
});
test('重点排序不虚构判断，有标准时保留比较',()=>{
 const metricFocus={field:'area',order:'high'};
 const layer={...point,metricFocus};
 assert.equal(notes(layer,[3,571790])[0].label[0].value,'571,790英亩');
 metricFocus.criteria=[{field:'area',op:'ge',limit:5}];
 const [a,b]=notes(layer,[3,571790]);
 assert.equal(a.label,null);
 assert.deepEqual(b.label,[{name:'公园面积',value:'571,790英亩',relation:' · 高于标准'}]);
});

test('普通标注不遮盖同址记录、不以经纬度作名称，保留原始点位和主动重点',()=>{
 const pts=notes(point,[12]);
 const single=pts[0];
 assert.equal(renderNotes([single,{...single,n:25}],800,400).length,0);
 assert.equal(renderNotes([{...single,name:'116.43,39.99/8'}],800,400).length,0);
 assert.equal(renderNotes([{...single,name:'116.43,39.99/8',prefix:'重点 · '}],800,400).length,1);
 const many=Array.from({length:10},(_,i)=>({...single,x:160+i%5*320,y:100+Math.floor(i/5)*300}));
 assert.equal(renderNotes(many,1600,800).length,3);
 assert.equal(many.length,10);
});
