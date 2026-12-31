import test from 'node:test';
import assert from 'node:assert/strict';
import {deltaSets,compareViews,markTurn} from './turn-difference.mjs';

test('换侧的对象在合并集合仍保留，反向比较交换新增和减少',()=>{
 const a={leftOnly:['B','A'],common:['C'],rightOnly:['D']};
 const b={leftOnly:['D'],common:['C'],rightOnly:['A','E']};
 const original=structuredClone([a,b]);
 assert.deepEqual(deltaSets(a,b,0),{before:3,after:2,added:['D'],removed:['A','B'],kept:['C']});
 assert.deepEqual(deltaSets(b,a,1),{before:3,after:2,added:['D'],removed:['A','E'],kept:['C']});
 assert.deepEqual(deltaSets(a,b,2),{before:4,after:4,added:['E'],removed:['B'],kept:['A','C','D']});
 assert.deepEqual([a,b],original);
});
test('拒绝同一轮、错图和不同发布版本',()=>{
 const s={adapters:{readOnly:true}};
 const a={schema:1,run:'a',ref:'live-a',revision:1};
 assert.throws(()=>compareViews(s,a.ref,1,a,a),/不同轮次/);
 for(const [ref,revision] of [['live-b',1],[a.ref,2]])
   assert.throws(()=>compareViews(s,ref,revision,a,{...a,run:'b'}));
});
test('按侧核对命中对象，实际渲染缺失时清理标记',()=>{
 const items=['L','R'].map(map=>({layer:{map},row:{grid_id:map}}));
 const grid={focus:()=>({items,layerIds:['flow']})};
 const flow={data:[]};
 const s={p:{maps:[{id:'L'},{id:'R'}]},rendered:{value:{flow}},
   highlightRows(rows){flow.data=rows.map(item=>({...item,active:true}))}};
 assert.equal(markTurn(s,grid,['L'],0),1);
 assert.equal(markTurn(s,grid,['R'],0),0);
 assert.equal(markTurn(s,grid,['R','L'],2),2);
 s.highlightRows=rows=>{flow.data=rows.map(item=>({...item,active:false}))};
 assert.equal(markTurn(s,grid,['L'],0),0);
 assert.deepEqual(flow.data,[]);
});

import {checkSnapshot,setsOf} from './turn-snapshot.mjs';
import {compareSnapshots} from './turn-difference.mjs';
function sample(){
 return {schema:1,key:'retail_flow.grid_id',plans:['A','B'],links:['自由圈选','突出选区'],
   metrics:[{name:'月租',values:[7,8],unit:''}],sides:[[['G1',116,40]],[['G2',116,41]]]};
}
test('历史集合和指标使用各自原值，减少与新增分别采用基准轮、对比轮坐标',()=>{
 const a=checkSnapshot(sample()),b=sample();
 b.sides.reverse();b.metrics[0].values[0]=5;
 const maps=['left','right'].map(id=>({id,drawing:{ring:[[0,0],[1,0],[0,1],[0,0]]}}));
 const frame={maps,filters:[]};
 const diff=compareSnapshots({...frame,objects:a},{...frame,objects:b},a,b);
 assert.deepEqual(diff.layers[0].removed,[['G1',116,40]]);
 assert.deepEqual(diff.layers[0].added,[['G2',116,41]]);
 assert.deepEqual(diff.sides[0].rows[1],['月租','7','5','-2']);
 assert.deepEqual(diff.sets[2].kept,['G1','G2']);
 assert.deepEqual(diff.sources,['提问时快照','提问时快照']);
 assert.deepEqual(setsOf(a).leftOnly,['G1']);
});
test('空选区有效，非法编号、越界位置、重复编号和非数值读数禁止回退重算',()=>{
 const v=sample();v.sides=[[],[]];assert.deepEqual(setsOf(checkSnapshot(v)).common,[]);
 for(const x of [['wrong',1,1],['G1',180,91],['G3',null,0],['G1',116,40]]){
   const a=sample();a.sides[0].push(x);assert.throws(()=>checkSnapshot(a));
 }
 const bad=sample();bad.metrics[0].values[0]='8';assert.throws(()=>checkSnapshot(bad));
});

import {recordedPoints,movedOrigins} from './turn-snapshot.mjs';
test('同总数异对象，移动仍计保留，已删除对象使用基准坐标',()=>{
 const before=sample(),after=sample();
 before.sides[0].push(['G3',116.1,40]);
 after.sides[0]=[['G1',116.2,40],['G4',116.4,40]];
 const frame={maps:['left','right'].map(id=>({id,drawing:{ring:[]}})),filters:[]};
 const result=compareSnapshots(frame,frame,before,after);
 assert.deepEqual(result.sets[0],{before:2,after:2,added:['G4'],removed:['G3'],kept:['G1'],moved:['G1']});
 assert.deepEqual(result.sets[2].moved,['G1']);
 assert.deepEqual(movedOrigins(before.sides[0],after.sides[0]),[[['G1',116,40],['G1',116.2,40]]]);
 assert.deepEqual(recordedPoints(before,['G3'],0),[[['G3',116.1,40]],[]]);
 assert.equal(recordedPoints(after,['G3'],0),null);
 assert.equal(recordedPoints(before,['G3'],1),null);
 assert.equal(recordedPoints(before,['G3','G3'],2),null);
});
