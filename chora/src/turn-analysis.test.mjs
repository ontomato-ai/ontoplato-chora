import test from 'node:test';
import assert from 'node:assert/strict';
import {orderCommands,explainChange} from './multi/turn-analysis.mjs';
test('地图轮次按时间插入已完成回答之后，不挂到工具或下一条回答',()=>{
 const history={runs:[{answerMessageId:'b'},{answerMessageId:'a'},{}],messages:['a','tool','b'].map((id,i)=>({id,message:{timestamp:i*100+30}}))};
 const items=[250,40,170].map(time=>({time}));
 assert.deepEqual(orderCommands(items,history).map(x=>[x.step.time,x.anchor]),[[40,'a'],[170,'a'],[250,'b']]);
 assert.deepEqual(items.map(x=>x.time),[250,40,170]);
});
test('回放回答明确区分各站数量、交集和当前明细数',()=>{
 const text=explainChange({count:11},{range:'10分钟',scope:'共同覆盖',count:3,category:'全部类别',totals:[['甲',5],['乙',9]],categories:[['超市',1],['便利店',2]],shared:3});
 assert.match(text,/甲站 5 处.*乙站 9 处.*共同覆盖 3 处.*少8处.*超市 1 处/);
});
import {questionMaps} from './multi/turn-analysis.mjs';
test('追问按提问时的范围找中间轮次，拒绝跨来源、未来轮次和不匹配的上下文',()=>{
 const rows=[18,8,18].map((count,i)=>({facts:{count},step:{after:{title:'甲'},time:i+1,source:'a'}}));
 const ask=coverage=>questionMaps(rows,{runs:[{id:'r',answerMessageId:'a'}],messages:[{runId:'r',message:{timestamp:2,role:'user',content:'问题\n\n【Chora 会话视图 v1】\n'+JSON.stringify({title:'甲',coverage})+'\n【视图结束】'}}]});
 assert.equal(ask({count:18})[0].step.time,1);
 assert.equal(ask()[0].step.time,2);
 assert.deepEqual(ask({count:99}),[]);
 rows[1].step.source='b';
 assert.deepEqual(ask({count:18}),[]);
});
