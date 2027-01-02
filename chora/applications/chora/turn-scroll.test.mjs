import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('追问定位只调整对话滚动区，用户翻阅后停止定位，长回复释放底部留白',()=>{
  const source=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
  const start=source.indexOf('    let turnFollow,');
  const end=source.indexOf('\n    }',source.indexOf('    function readerScroll(',start));
  assert.ok(start>=0&&end>start);
  const helpers=source.slice(start,end+6);
  let position=1200,below=100,room='',resize;
  const turns=[{}];
  const thread={querySelectorAll:()=>turns,getBoundingClientRect:()=>({bottom:position+below})};
  const scroller={clientHeight:600,scrollTop:0,querySelector:()=>thread,getBoundingClientRect:()=>({top:50}),
    style:{getPropertyValue:()=>room,setProperty:(_,v)=>{room=v}}};
  const dialogue={value:{querySelectorAll:()=>turns,querySelector:key=>key.endsWith('.scroller')?scroller:null}};
  const gate={value:''};
  const api=runInNewContext(helpers+';({followSubmission,alignQuestion,readerScroll,stopFollowing})',{
    dialogue,historyGate:gate,getComputedStyle:()=>({paddingTop:'24px'}),
    ResizeObserver:class{constructor(fn){resize=fn} observe(){} disconnect(){}}
  });
  api.followSubmission();
  api.alignQuestion();
  assert.equal(scroller.scrollTop,0);
  turns.push({querySelector:key=>key.includes(':not')?{textContent:'追问'}:null,toggleAttribute(){},getBoundingClientRect:()=>({top:position})});
  gate.value='checking';
  api.alignQuestion();
  assert.equal(scroller.scrollTop,0);
  gate.value='';
  api.alignQuestion();
  assert.equal(scroller.scrollTop,1126);
  assert.equal(room,'476px');
  let hidden;
  turns.push({querySelector:()=>({textContent:'追问'}),toggleAttribute:(_,flag)=>{hidden=flag}});
  position=74;
  api.alignQuestion();
  assert.equal(hidden,true);
  turns.pop();
  position=100;
  resize();
  assert.equal(scroller.scrollTop,1152);
  api.readerScroll({type:'wheel',target:{closest:()=>scroller}});
  below=800;
  resize();
  assert.equal(scroller.scrollTop,1152);
  assert.equal(room,'0px');
  api.stopFollowing();
  api.alignQuestion();
  assert.equal(scroller.scrollTop,1152);
});

test('重新登录移除对话后，已排队的卡片观察回调安全退出',()=>{
  const source=readFileSync(new URL('./panel.mjs',import.meta.url),'utf8');
  const start=source.indexOf('    function markCards(){');
  const end=source.indexOf('\n    }',start);
  assert.ok(start>=0&&end>start);
  const dialogue={value:{}};
  const callback=runInNewContext(source.slice(start,end+6)+';markCards',{
    dialogue,resumeAnswer(){},readingPosition:null
  });
  dialogue.value=null;
  assert.doesNotThrow(callback);
});
