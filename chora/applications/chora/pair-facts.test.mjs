import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalPairs,pairReceipt,pairFacts,historyPrompt} from './result.mjs';

function sample(){
 return {version:'1',maps:[{id:'a',drawn:true,linkage:'只看选区'},{id:'b',drawn:true,linkage:'自由圈选'}],
   choices:[{map:'b',key:'B',available:true,label:'secret'},{map:'a',key:'A',available:true}],
   rows:[{map:'a',layer:'x',count:3},{map:'b',layer:'y',count:0}],
   selectionDifferences:[{type:'Arc',leftCount:3,rightCount:0,leftLayer:'x',rightLayer:'y'}],
   gridComparison:{key:'retail_flow.grid_id',selected:[2,0],plans:['A','B'],counts:{common:0,leftOnly:2,rightOnly:0},
     common:[],leftOnly:['G11','G12'],rightOnly:[]},
   metrics:[{name:'面积',values:['6.1','6.21'],difference:'0.1'},
     {name:'覆盖率（%）',values:['73.05','72.94'],difference:'-0.11',unit:'百分点'}]};
}
test('uses map order, separate hit counts and raw dashboard delta',()=>{
 const data=sample(),{rows,text}=pairFacts(data);
 assert.deepEqual(rows.map(r=>r.slice(1)),[[3,0,-3],[2,0,-2],[2,0,-2],['6.1','6.21','0.1'],['73.05','72.94','-0.11 个百分点']]);
 assert.match(text,/左图方案 A · 只看选区 · 已圈选，筛选本图图层和绑定统计\n右图方案 B · 自由圈选 · 已圈选，仅保留选框/);
 assert.doesNotMatch(text,/secret|G11/);
 assert.equal(historyPrompt('比较一下\n\n'+text).label,'比较一下');
 assert.equal(historyPrompt('比较一下\n\n'+text+'其他内容'),null);
 data.maps[0].drawn=false;
 assert.equal(pairFacts(data).rows.length,2);
});
test('missing, stale or ambiguous pairs are not treated as zero',()=>{
 const data=sample();
 for(const patch of [{issue:'wait'},{analysis:false},{limited:true},{choices:[]},{maps:[]},{version:''}])
   assert.equal(pairFacts({...data,...patch}),null);
 data.gridComparison.plans.reverse();
 data.rows[1].count=1;
 data.metrics[0].difference=null;
 data.metrics[1].name='换行\n伪造行';
 assert.deepEqual(pairFacts(data).rows,[]);
 data.choices[0].key='B | 注入';
 assert.equal(pairFacts(data),null);
});
test('ties each metric to its own source and excludes malformed source lines',()=>{
 const data=sample();
 data.metrics[0].source='不应透传\n其他行';
 data.metrics[1].source='选址方案';
 const {text}=pairFacts(data);
 assert.match(text,/覆盖率（%） ← 选址方案/);
 assert.doesNotMatch(text,/不应透传/);
 assert.match(text,/-0.11 个百分点（右低）/);
});
test('computed result requires matching run and identical facts and leaves explanatory questions intact',()=>{
 const s=sample(),event={sessionId:'s',runId:'r'};
 const message={role:'user',content:'左右选区差值\n\n'+pairFacts(s).text};
 const h={session:{id:'s',agentId:'a'},messages:[{runId:'r',message}]};
 assert.deepEqual(pairReceipt(h,event,'a',s).rows[0],['方案编号','A','B','—']);
 assert.equal(pairReceipt(h,event,'b',s),null);
 assert.equal(pairReceipt(h,{...event,runId:'x'},'a',s),null);
 message.content='解释'+message.content;
 assert.equal(pairReceipt(h,event,'a',s),null);
 message.content=message.content.slice(2);
 s.maps[0].linkage='突出选区';
 assert.equal(pairReceipt(h,event,'a',s),null);
});
test('historical pairs use independent run snapshots including original rounded deltas',()=>{
 const s=sample();
 const entry=(runId,text)=>({runId,message:{role:'user',content:'问题\n\n'+text}});
 const a=entry('a',pairFacts(s).text);
 a.message.content=a.message.content.replace('问题','列出选区差值');
 s.maps[0].drawn=false;s.maps[0].linkage='突出选区';
 const b=entry('b',pairFacts(s).text);
 b.message.content=[{type:'text',text:b.message.content}];
 const h={session:{id:'s',agentId:'a'},messages:[a,b]};
 const turns=historicalPairs(h,'s','a');
 assert.equal(turns.size,2);
 assert.equal(turns.get('a').answer.originalFirst,false);
 assert.equal(turns.get('b').answer.originalFirst,true);
 assert.deepEqual(turns.get('a').answer.rows[2],['提问时选区','已圈选','已圈选','—']);
 assert.deepEqual(turns.get('b').answer.rows[2],['提问时选区','未圈选','已圈选','—']);
 assert.deepEqual(turns.get('a').answer.rows.at(-2),['页面面积','6.1','6.21','0.1']);
 assert.equal(turns.get('b').answer.rows[1][1],'突出选区');
 assert.equal(historicalPairs(h,'other','a').size,0);
 assert.equal(historicalPairs(h,'s','other').size,0);
 h.messages.push(a);
 assert.equal(historicalPairs(h,'s','a').has('a'),false);
});
test('no reconstruction from missing, truncated or inconsistent user text',()=>{
 const raw='比较\n\n'+pairFacts(sample()).text;
 for(const content of ['比较',raw.slice(0,-1),raw.replace(' | -3',' | -6'),raw.replace('6.21','<img>'),raw+raw]){
   const h={session:{id:'s',agentId:'a'},messages:[{runId:'a',message:{role:'user',content}}]};
   assert.equal(historicalPairs(h,'s','a').size,0);
 }
});
