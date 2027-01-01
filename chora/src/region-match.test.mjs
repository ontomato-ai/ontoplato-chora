import test from 'node:test';
import assert from 'node:assert/strict';
import {regionMatch,regionFollower} from './region-match.mjs';
const row={bounds:[10,20,11,21],min:8,max:13,id:'one',path:'one',stamp:100,revision:'a'};
const here=[10.5,20.5,16];
test('优先命中更高精度，允许放大，不越界，不修改目录',()=>{
 const fine={...row,max:14,stamp:1};
 const list=[row,fine];
 assert.equal(regionMatch(list,here),fine);
 assert.equal(regionMatch(list,[370.5,20.5,14]),fine);
 assert.equal(regionMatch(list,[10.5,20.5,7]),undefined);
 assert.equal(regionMatch(list,[12,20.5,9]),undefined);
 assert.equal(list[0],row);
});
test('目录撤回清除已显示包，过期读取不展示，同一版本不重复读取',async()=>{
 let view=here,rows=[row],reads=0,shown=0,cleared=0,deny=false;
 const f=regionFollower({view:()=>view,enabled:()=>true,store:{list:async()=>rows,open:async()=>{reads++;if(deny)view=[0,0,10];return {}}},
   show:()=>shown++,clear:()=>cleared++,error:assert.fail});
 await f.match();await f.match();assert.equal(reads,1);assert.equal(shown,1);
 rows=[];await f.match();assert.equal(cleared,1);
 rows=[row];deny=true;await f.match();assert.equal(shown,1);
});
test('并发移动只展示最后视野，目录拒绝后撤下已挂载的包',async()=>{
 const east={...row,bounds:[20,20,21,21],id:'east',path:'east'};
 let view=here,deny=false,errors=0,cleared=0;
 const first=Promise.withResolvers(),done=Promise.withResolvers(),shown=[];
 const store={
   async list(){if(deny)throw Error('forbidden');return [row,east]},
   async open(entry){if(entry===row)await first.promise;return entry}
 };
 const f=regionFollower({view:()=>view,enabled:()=>true,store,
   show:entry=>{shown.push(entry.id);done.resolve()},clear:()=>cleared++,error:()=>errors++});
 const start=f.match();
 await Promise.resolve();
 view=[20.5,20.5,14];await f.match();
 first.resolve();await start;await done.promise;
 assert.deepEqual(shown,['east']);
 deny=true;await f.match();
 assert.equal(cleared,1);assert.equal(errors,1);
});
