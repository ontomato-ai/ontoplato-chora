import test from 'node:test';
import assert from 'node:assert/strict';
import {fromDesign,measured,tourView} from '../../src/multi/scene-data.mjs';
import {editScene,initial} from './scene-store.mjs';
import example from '../../examples/scenes/events.mjs';

function build(rows){
  return fromDesign({plan:{sources:[{name:'示例',id:'alpha',x:'lon',y:'lat'}],layers:[]},data:{alpha:rows}});
}
test('ordered event cues, simultaneous seek, editor duration and source immutability',()=>{
  const scene=build([...example.rows].reverse()),config=initial(scene);
  config.duration=80;
  config.chapters[1].title='第二幕';
  const updated=editScene(scene,config);
  assert.equal(updated.freeze,52);
  assert.equal(updated.cues[1].at,16);
  assert.equal(updated.cues[1].title,'第二幕');
  assert.equal(scene.cues[1].title,'海警巡航');
  assert.equal(updated.cues.at(-1).stats.length,3);
  config.chapters[2].view[0]=190;
  assert.throws(()=>editScene(scene,config));
});
test('invalid external links, duplicate times, unsupported sources and broken illustration payloads fail closed',()=>{
  for(const change of [{url:'javascript:bad'},{atsec:8},{camera:'bad'},{illustrations:'[{}]'}]){
    assert.throws(()=>build([{...example.rows[0],...change},...example.rows.slice(1)]));
  }
  assert.throws(()=>build([{title:'无时间'}]));
});
test('unrelated time series preserves missing reports and measured position',()=>{
  const scene=build([{samples:'[[100,1,2],[300,3,4]]'},{samples:'[[200,4,5]]'}]);
  assert.equal(scene.model,'point');
  assert.equal(measured(scene,-.005).time,100);
  assert.equal(measured(scene,61).time,300);
  assert.equal(measured(scene,30).items.length,1);
  assert.deepEqual(measured(scene,30).items[0].position,[4,5,0]);
  assert.equal(measured(scene,60).items[0].path.length,2);
  assert.throws(()=>build([{samples:'[[300,1,2],[200,3,4]]'}]));
});
test('tour zooms to an observation and releases focus when the observation is missing',async()=>{
  const scene=build([{samples:'[[100,1,2],[200,2,3],[300,4,5],[400,5,6]]'}]);
  const c=initial(scene);
  c.tour=true;
  const view=editScene(scene,c),camera={center:[0,0],zoom:4,bearing:0};
  assert.equal(tourView(view,30,{items:[]},camera),camera);
  assert.deepEqual(tourView(view,30,measured(view,30),camera).center,[2,3]);
});

import {detectFields,mappedRows} from '../../src/multi/scene-fields.mjs';
import {appendVersion,shared} from './scene-asset.mjs';
test('semantic field aliases and manual override work on unrelated records',()=>{
  const labels={path_a:'positions',path_b:'track_points',label:'事件名称',offset:'elapsedSeconds'};
  assert.deepEqual(detectFields(labels),{title:'label',atsec:'offset'});
  const events=mappedRows([{offset:0,label:'开场',lon:30,lat:10},{offset:9,label:'闭幕',lon:31,lat:12}],detectFields(labels),labels);
  assert.equal(build(events).cues[1].title,'闭幕');
  const tracks=mappedRows([{path_b:'[[10,1,2],[20,3,4]]'}],{samples:'path_b'},labels);
  assert.equal(build(tracks).clock.length,2);
  assert.throws(()=>mappedRows([],{samples:'private'},labels));
});
test('inserted events preserve evidence, invalid ordering is rejected',()=>{
  const s=build(example.rows),c=initial(s);
  c.chapters.splice(1,0,{at:4,title:'编辑节点',note:'备注',view:[10,20,5,0,0],original:null});
  const next=editScene(s,c);
  assert.equal(next.cues[1].source,'编辑备注');
  assert.equal(next.cues[2].url,s.cues[1].url);
  c.chapters[1].at=8;
  assert.throws(()=>editScene(s,c));
});
test('personal asset revisions do not retain the session origin and use conditional writes',async()=>{
  const user={id:'one',domainId:'domain'},api=async()=>({data:user});
  let value,revision;
  const files={
    async writeFile(path,json,options){
      if(revision?options.ifMatch!==revision:options.ifNoneMatch!=='*')throw Error('conflict');
      value=json;revision=crypto.randomUUID();
    },
    async readFile(){return {data:new Blob([value]),metadata:{revision}}}
  };
  const old={version:1,owner:user,origin:{sessionId:'old-session'},path:'old.json'};
  const first=await appendVersion(api,files,old,{type:'A'},{title:'a'},'');
  const second=await appendVersion(api,files,first,{type:'A'},{title:'b'},'');
  assert.deepEqual(second.versions.map(v=>v.config.title),['a','b']);
  assert.ok(!value.includes('old-session'));
  await assert.rejects(appendVersion(api,files,first,{},{}),/conflict/);
  await assert.rejects(appendVersion(async()=>({data:{...user,id:'two'}}),files,second,{},{}),/所有者/);
  await assert.rejects(shared('https://example.org/not-a-scene'),/无效/);
});
