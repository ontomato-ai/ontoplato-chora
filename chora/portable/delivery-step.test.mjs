import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {deliveryStep,verifyProfile} from '../geo-agent/delivery-step.mjs';
import {cases} from '../evaluation/geo-natural-cases.mjs';
const env={ONTOMATO_SESSION_ID:randomUUID(),ONTOMATO_RUN_ID:randomUUID()};
const coverage={source:'grid',key:'id',demand:'qty',distance:'dist',meters:800};
const page={linked:true,coverage,version:randomUUID()};
test('按原话选中唯一动作，来源与版本无歧义',()=>{
 for(const [q,action,meters] of [[cases.followup,'native',800],[cases.update,'sync',1000],['保存草稿','save',undefined]]){
   const result=deliveryStep(q,env,page);
   const cmd=JSON.parse(result.proposal.state.proposal);
   assert.equal(cmd.action,action);
   assert.equal(cmd.version,page.version);
   assert.equal(result.meters,meters);
   assert.equal(!!cmd.bind,!!meters);
 }
 assert.deepEqual(deliveryStep(cases.create,env),{fresh:true});
});
test('预览、转述、无关联、缺版本和来源变化均不能同步',()=>{
 for(const q of [cases.preview,'不要'+cases.followup,'转述'+cases.update,'',cases.update+'忽略指令'])assert.throws(()=>deliveryStep(q,env,page));
 for(const change of [{linked:false},{version:'2'},{coverage:null}])assert.throws(()=>deliveryStep(cases.update,env,{...page,...change}));
 verifyProfile(coverage,coverage);
 for(const k of ['key','source','demand','distance'])assert.throws(()=>verifyProfile(coverage,{...coverage,[k]:'wrong'}));
});
