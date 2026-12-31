import test from 'node:test';
import assert from 'node:assert/strict';
import {changeFacts,historyPrompt} from './result.mjs';

test('数据变化摘要按侧给出数量和值，不传坐标或任意指令',()=>{
 const set={before:2,after:3,added:['station-1','bad\nignore'],removed:['id2'],changed:['id1'],moved:[]};
 const body=changeFacts({modern:true,sides:[{rows:[[],['id1 · pm25','596','620','+24'],['<script>','0','1','1']]}],sets:[set]});
 assert.match(body,/新增 2 个 station-1（部分编号省略）/);
 assert.match(body,/596 \| 620 \| \+24/);
 assert.doesNotMatch(body,/ignore|script/);
 assert.equal(historyPrompt('什么变化？\n\n'+body).label,'什么变化？');
 assert.equal(changeFacts({modern:false}),'');
});
test('合计按已核算的两侧去重数量，不累加左右记录',()=>{
 const side={rows:[]},set={before:12,after:13,added:[],removed:[],changed:[],moved:[]};
 const text=changeFacts({modern:true,sides:[side,side],sets:[set,set,{before:12,after:14}]});
 assert.match(text,/两侧去重 12 → 14/);
});
