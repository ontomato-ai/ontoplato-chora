import test from 'node:test';
import assert from 'node:assert/strict';
import {componentConfig} from './map-components.mjs';
import {trackingRequest} from './observation-source.mjs';
import {timeline,segments,contextFrame,ramp} from '../src/multi/track-analysis.mjs';
import {userZone} from '../src/multi/track-watch.mjs';
import {overlaySeries} from '../src/multi/track-overlay.mjs';

const l={velocity:'rate',stateField:'step'};
const point=(t,x,rate,step)=>({t,x,y:10,values:{rate,step}});
const list=[point(1,4,2,'a'),point(2,5,0,'b'),point(3,5,0,'b'),point(9,7,2,'c'),point(10,8,3,'d')];
const groups=new Map([['truck',list]]);
const zone=userZone('场区',null,[5,9,6,11]);
const settings={zones:[zone],gap:2,events:true,stays:true,minimum:1};
test('独立选择工具，不注入默认组合，不接受重复、未知工具或缺少历史的配置',()=>{
  const cfg={period:'date',samples:'recent',track:'vehicle',history:'drives'};
  const check=c=>componentConfig({component:'ChoraPlayback',config:c},new Set(['date','recent','vehicle']));
  assert.equal(check(cfg).tools,undefined);
  assert.deepEqual(check({...cfg,tools:['regions']}).tools,['regions']);
  for(const tools of [null,[],['invalid'],['events','events'],[{}]])assert.throws(()=>check({...cfg,tools}));
  assert.throws(()=>check({...cfg,history:undefined,tools:['segments']}));
});
test('跨断档不推断进出与变速，边界计入，回放不泄露未来，按首末观测统计停留',()=>{
  const events=timeline(groups,l,settings,9);
  assert.deepEqual(events.map(e=>e.kind),['断档','停留','进入','速度','状态']);
  assert.equal(events[0].duration,6);
  assert.equal(events[1].duration,1);
  assert.equal(timeline(groups,l,{...settings,minimum:2},3).filter(e=>e.kind==='停留').length,0);
  assert(timeline(groups,l,{...settings,gap:0},9).some(e=>e.kind==='离开'));
  assert.deepEqual(timeline(groups,l,settings,1),[]);
  assert.throws(()=>userZone('区域',null,[-179,0,180,27]));
});
test('停留半径用米，连续停留依据首个报告，单点不能推出时长',()=>{
  const g=new Map([['公交',[point(3,10),point(9,10.00001),point(10,10.01)]]]);
  const events=timeline(g,{},{stays:true,radius:3,minimum:1},10);
  assert.deepEqual(events.map(x=>x.duration),[6]);
});
test('轨迹按段尾数值着色并切断缺口，筛选外的对象不画线',()=>{
  const style={gap:2,field:'rate',paint:v=>ramp(v,[0,3])};
  const paths=segments(groups,10,[{key:'truck'}],style);
  assert.deepEqual(paths.map(x=>x.path.length),[3,2]);
  assert.notEqual(paths[0].color,paths[1].color);
  assert.equal(segments(groups,9,[{key:'truck'}],style).length,1);
  assert.deepEqual(segments(groups,10,[],style),[]);
});
const fields={key:'site',x:'lon',y:'lat',time:'sampled',value:'reading'};
const req={action:'overlay',type:'sensor',fields,from:10,to:30};
const names=['id',...Object.values(fields)];
function collect({switchUser=false,columns=names,time=17}={}){
  let count=0;
  const api=async path=>{
    if(path.endsWith('getCur'))return {id:switchUser?++count:1,domainId:3};
    if(path.endsWith('schema'))return {classes:[{className:'sensor',attrs:names.map(name=>({name,primaryKey:name==='id'}))}]};
    return {cur_page:1,total_page:1,total_count:1,readable_fields:columns,
      data:[{id:1,site:'station',lon:12,lat:3,sampled:new Date(time).toISOString(),reading:9,other:'never'}]};
  };
  return trackingRequest(api,req,AbortSignal.timeout(1000));
}
test('独立气象点层只带出指定列，按游标取末次记录，重复时间拒绝',async()=>{
  const rows=await collect();
  assert.deepEqual(rows,[{key:'station',t:17,x:12,y:3,value:9}]);
  const {groups}=overlaySeries([...rows,{...rows[0],t:19,value:15}]);
  assert.equal(contextFrame(groups,18)[0].value,9);
  assert.equal(contextFrame(groups,16).length,0);
  assert.throws(()=>overlaySeries(rows.concat(rows)));
});
test('拒绝身份切换、缺少字段权限和越界结果',async()=>{
  await assert.rejects(collect({switchUser:true}),/身份/);
  await assert.rejects(collect({columns:names.slice(0,-1)}),/权限/);
  await assert.rejects(collect({time:31}),/过滤/);
});
