import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {parse} from 'acorn';
import * as helpers from './result.mjs';
import {build} from './build.mjs';

test('发布面板在会话核验后恢复多轮正文，拒绝其他会话，快照解码不阻塞文字',async()=>{
 const files=await build({appId:'app-test',agentId:'a'.repeat(36)});
 const body=files.find(f=>f.path.endsWith('/panel.mjs')).content;
 const ast=parse(body,{ecmaVersion:'latest',sourceType:'module'});
 const functions=new Map();
 JSON.stringify(ast,(_,node)=>{
   if(node?.type==='FunctionDeclaration')functions.set(node.id.name,body.slice(node.start,node.end));
   return node;
 });
 const state={...helpers,confirmedExplore:new Set(),session:{value:'s'},exploreRuns:{value:new Set()},temporaryFrames:new Map(),recentRunBindings:new Map(),mapPaths:[],runMapsAccess:{},checkedRuns:{},
   unscopedMaps:{},temporaryRuns:{},checkedTurns:{value:new Map()},designRuns:{value:new Set()},historyGate:{value:'checking'}};
 const restore=runInNewContext([functions.get('recordExplore'),functions.get('restoreExplore'),functions.get('collectTurnMaps'),functions.get('restorePairs'),'restorePairs'].join('\n'),state);
 const history={session:{id:'s',agentId:'a'},messages:['one','two'].map(runId=>({runId,message:{role:'user',content:'你好'}}))};
 assert.equal(restore('s','a',history,[],[],new Map()).length,0);
 assert.deepEqual([...state.checkedRuns.value],['one','two']);
 const ready=JSON.stringify({marker:'ExploreReady',facts:{hash:'h',summary:[]}});
 const load=runInNewContext([functions.get('recordExplore'),functions.get('restoreExplore'),'restoreExplore'].join('\n'),state);
 const messages=['user','toolResult'].map((role,i)=>({runId:String(i),message:{role,content:[{text:ready}]}}));
 load('s','a',{...history,messages});
 assert.deepEqual([...state.exploreRuns.value],['s:1']);
 load('s','a',{...history,messages:[],latestRun:{run:{id:'two',stopReason:'stop'},artifacts:[
   {sessionId:'s',runId:'two',path:'outputs/chora-explore-'+'a'.repeat(36)+'.json'}]}});
 assert.deepEqual([...state.exploreRuns.value],['s:two']);
 load('s','a',history);
 assert.deepEqual([...state.exploreRuns.value],['s:two']);
 load('other','a',{session:{id:'other',agentId:'a'},messages:[]});
 assert.equal(state.exploreRuns.value.size,0);
 assert.throws(()=>restore('other','a',history,[],[],new Map()),/归属/);
});
