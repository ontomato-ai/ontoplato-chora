import test from 'node:test';
import assert from 'node:assert/strict';
import {capture,composition,bindings} from './scene-runtime.mjs';
import {applyRevision,parseRevision} from './scene-revision.mjs';
import {initial} from './scene-store.mjs';
import {fromDesign} from '../../src/multi/scene-data.mjs';
import {frameAt} from '../../src/multi/replay.mjs';

function sample(type,rows){
  const binding={type,hash:type};
  const result=fromDesign({plan:{sources:[{id:'s',name:type,x:'x',y:'y'}],layers:[]},data:{s:rows}});
  return {...result,binding};
}
const track=sample('track',[{samples:'[[100,1,2],[300,3,4]]'}]);
const event=sample('story',[{title:'测试',x:20,y:20,stats:'[]',camera:'[5,20,20]',illustrations:'[]',detail:'a',duration:25,atsec:0,freeze:23,source:'a',url:'',whenlabel:'10:00'}]);
test('different sources use a common duration with separate observation clocks',()=>{
  const joint={...track,extra:[event]};
  const config=initial(joint);
  config.duration=80;
  const view=composition(joint,config);
  assert.deepEqual(bindings(view).map(x=>x.type),['track','story']);
  assert.equal(view.duration,view.extra[0].duration);
  assert.deepEqual(view.clock,[100,300]);
  assert.ok(Number.isFinite(frameAt(view,80).camera.zoom));
});
test('editing an old version without a tour flag and rejecting invalid model changes',()=>{
  const config=initial(event);
  delete config.tour;
  const edited=applyRevision(event,config,{duration:50,chapters:[{index:1,title:'新标题'}]});
  assert.equal(edited.chapters[0].title,'新标题');
  assert.equal(config.chapters[0].title,'测试');
  for(const patch of [{duration:-2},{binding:{}},{tour:true},{chapters:[{index:7,title:'无效'}]},{flags:{raw:true}}])
    assert.throws(()=>applyRevision(event,config,patch));
});
test('snapshot captures two distinct source clocks without mutable aliasing',async()=>{
  let bytes;
  const path=await capture({async writeFile(name,data,opts){assert.equal(opts.ifNoneMatch,'*');bytes=data}},{...track,extra:[event]});
  assert.ok(path.endsWith('.gz'));
  const restored=JSON.parse(await new Response(bytes.stream().pipeThrough(new DecompressionStream('gzip'))).text());
  assert.equal(restored.length,2);
  assert.equal(restored[1].cues[0].title,'测试');
  assert.deepEqual(restored[0].clock,[100,300]);
});

test('parse one fenced change with commentary and reject ambiguous blocks',()=>{
  const block='```json\n{"duration":80,"auto":true}\n```';
  assert.equal(parseRevision(block+'\n已调整。').duration,80);
  assert.throws(()=>parseRevision(block+block));
  assert.throws(()=>parseRevision('missing payload'));
});
