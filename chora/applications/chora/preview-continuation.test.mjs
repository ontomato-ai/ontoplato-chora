import {test} from 'node:test';
import assert from 'node:assert/strict';
import {continuation,precedingRun} from './preview-continuation.mjs';
const prior={version:3,facts:{live:{}},config:[{type:'bus',view:{component:'ChoraPointLayer',live:'frame',adaptive:true}}]};
const current=[{type:'bus',view:{component:'ChoraPointLayer'}}];
test('carry the time field only for an adjacent presentation change',()=>{
 assert.deepEqual(continuation(prior,current,'直接显示各站'),[{type:'bus',view:{component:'ChoraPointLayer',live:'frame'}}]);
 for(const question of ['不要实时更新','静态显示','停止刷新'])assert.equal(continuation(prior,current,question),undefined);
 assert.equal(continuation(prior,[{...current[0],type:'other'}],'修改'),undefined);
 assert.equal(continuation({...prior,version:2},current,'修改'),undefined);
 assert.equal(continuation(prior,[{...current[0],filters:[{}]}],'修改'),undefined);
});
test('require an adjacent earlier user turn',()=>{
 const rows=['a','b','c'].map((runId,messageSeq)=>({runId,messageSeq,message:{role:'user'}}));
 assert.equal(precedingRun(rows.reverse(),'c'),'b');
 assert.equal(precedingRun(rows,'a'),undefined);
});
test('an explicit live field must match the previous source and report time',()=>{
 const view={...current[0].view,live:'frame'};
 const extend=v=>continuation(prior,[{...current[0],view:v}],'改为直接显示');
 assert.equal(extend(view)[0].view.live,'frame');
 assert.equal(extend({...view,live:'other'}),undefined);
 assert.equal(extend({...view,observed:'other'}),undefined);
});
import {replayContinuation} from './preview-continuation.mjs';
test('retain previous playback for grouping only when remaining widgets match',()=>{
 const list={component:'ChoraTable'},time={component:'ChoraPlayback'};
 const parent={...prior,config:[{...prior.config[0],widgets:[list,time]}]};
 const replay=(question,widgets=[list])=>replayContinuation(parent,[{...current[0],widgets}],question)?.[0].widgets;
 assert.deepEqual(replay('关闭聚合'),[list,time]);
 assert.deepEqual(replay('关闭聚合和历史回放'),[list]);
 assert.deepEqual(replay('关闭聚合',[]),[]);
 assert.equal(replay('关闭聚合和实时更新'),undefined);
});
import {regroup,appliedFeatures} from './preview-continuation.mjs';
test('patch changes only grouping and reports applied capabilities for any point source',()=>{
 const layer={...prior.config[0],widgets:[{component:'ChoraPlayback',config:{history:'routes'}}]};
 const before=structuredClone(layer);
 const off=regroup({config:[layer]},false);
 assert.deepEqual(layer,before);
 assert.deepEqual(regroup({config:off},true),[before]);
 assert.deepEqual(appliedFeatures(off,prior.facts),[{layer:'ChoraPointLayer',grouped:false,live:true,playback:true,history:true}]);
 assert.throws(()=>regroup({config:[layer,layer]},false));
 assert.throws(()=>regroup({config:[{view:{component:'ChoraPolygonLayer'}}]},false));
 assert.throws(()=>regroup(prior,'false'));
});
