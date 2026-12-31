import test from 'node:test';
import assert from 'node:assert/strict';
import {digest} from '../../portable/protocol.mjs';
import {autoDisplay} from './conversation-opening.mjs';
const message={sessionId:'s',runId:'r'};
const run={id:'r',sessionId:'s',status:'stopped',stopReason:'stop',finishedAt:'2025-01-01T00:00:00Z'};
function reader(presentation,changed=false){
 const text=JSON.stringify({version:2,config:[{scene:'globe',presentation}]});
 return async path=>{
   if(path.endsWith('/s'))return {session:{id:'s',latestRun:run}};
   if(path.endsWith('/r'))return {run,messages:[{runId:'r',message:{role:'user',content:'航行演示'}}],
     artifacts:[{...message,id:'a',path:'outputs/chora-explore-'+'a'.repeat(36)+'.json',sha256:await digest(text)}]};
   if(path.endsWith('/a/content'))return changed?'{}':text;
   assert.fail('unexpected request');
 };
}
test('实时出图直接打开，历史仅恢复最新沉浸结果，旧面板按完成时间区分本次运行',async()=>{
 assert.equal(await autoDisplay(assert.fail,message,false),true);
 assert.equal(await autoDisplay(reader('immersive'),message,true),true);
 assert.equal(await autoDisplay(reader('dashboard'),message,true),false);
 assert.equal(await autoDisplay(reader('immersive'),{...message,runId:'other'},true),false);
 assert.equal(await autoDisplay(reader(),message,undefined,Date.parse(run.finishedAt)-1),true);
 assert.equal(await autoDisplay(reader(),message,undefined,Date.parse(run.finishedAt)+1),false);
 await assert.rejects(autoDisplay(reader('immersive',true),message,true),/附件已变化/);
});
