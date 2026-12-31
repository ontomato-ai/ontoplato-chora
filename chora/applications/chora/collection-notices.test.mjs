import test from 'node:test';
import assert from 'node:assert/strict';
import {deliverNotice,transitions} from './collection-notices.mjs';
import {measure} from './task-health.mjs';

const actor={id:'1',domainId:'3'};
const task=(checked,...stamps)=>({id:'station',title:'站点',checked,limit:90,
 points:stamps.map(stamp=>({stamp,at:stamp+1}))});
test('初次无历史刷屏，阈值上不告警，断档与恢复各一次',()=>{
 const state=transitions(null,task(200,1,190)).state;
 assert.equal(transitions(state,task(280,190)),undefined);
 const gap=transitions(state,task(281,190));
 assert.deepEqual(gap.changes,[{down:true,at:280}]);
 assert.equal(transitions(gap.state,task(340,190)),undefined);
 assert.equal(transitions(gap.state,task(350)),undefined);
 const back=transitions(gap.state,task(385,190,380));
 assert.deepEqual(back.changes,[{down:false,at:381}]);
 assert.equal(transitions(back.state,task(450,190,380,440)),undefined);
 assert.equal(transitions(back.state,task(350,190)),undefined);
});
test('页面关闭期间有完整证据的多轮断档，重开后按发生次序补报',()=>{
 const initial=transitions(null,task(200,180)).state;
 const visit=task(610,180,350,410,600);
 const result=transitions(initial,visit);
 assert.deepEqual(result.changes.map(e=>e.down),[true,false,true,false]);
 assert.equal(transitions(result.state,{...visit,checked:620}),undefined);
 assert.throws(()=>transitions({...initial,version:2},visit));
});
test('只使用有快照的采集动作，不将巡检、手动运行或单轮失败重复通知',()=>{
 const base={id:'x',frequency:{kind:'interval',every:1,unit:'minute'}};
 const run={taskId:'x',status:'completed',trigger:'schedule',scheduledAt:new Date(150).toISOString(),finishedAt:new Date(180).toISOString()};
 const data={...run,result:JSON.stringify({answer:{snapshot:new Date(145).toISOString()}})};
 const probe={...run,result:JSON.stringify({answer:{snapshot:new Date(145).toISOString(),state:'fresh',limitSeconds:90}})};
 assert.deepEqual(measure(base,[probe,{...data,trigger:'manual'},{...data,status:'failed'}],200).points,[]);
 assert.equal(measure(base,[data],200).points.length,1);
});
function store(){
 const data=new Map();
 return {data,async readFile(path){
   const file=data.get(path);
   if(!file)throw Object.assign(Error(),{status:404});
   return {metadata:{revision:file.rev},data:new Blob([file.text])};
 },async writeFile(path,text,lock){
   const old=data.get(path);
   if(old?old.rev!==lock.ifMatch:lock.ifNoneMatch!=='*')throw Object.assign(Error(),{status:412});
   data.set(path,{rev:(old?.rev??0)+1,text});return {revision:data.get(path).rev};
 }};
}
test('同时打开两个标签页仅一个发通知，刷新及账号隔离',async()=>{
 const files=store(),sent=[];
 const send=(row,user=actor)=>deliverNotice(files,user,row,async()=>{},m=>sent.push(m.kind));
 for(const row of [task(200,180),task(300,180),task(320,180),task(400,180,390),task(450,390)])
   await Promise.all([send(row),send(row)]);
 assert.deepEqual(sent,['warning','success']);
 await send(task(410,390),{...actor,domainId:'2'});
 assert.equal(files.data.size,2);
 assert.ok([...files.data.values()].every(f=>!f.text.includes('站点')));
});
test('授权变化或持久化错误不推送，不能冒充恢复',async()=>{
 const files=store(),row=task(300,180);
 await assert.rejects(deliverNotice(files,actor,row,async()=>{throw Error('actor-changed')},assert.fail),/actor-changed/);
 assert.equal(files.data.size,0);
 await assert.rejects(deliverNotice({...files,writeFile:async()=>{throw Error('disk')}},actor,row,async()=>{},assert.fail),/disk/);
});
