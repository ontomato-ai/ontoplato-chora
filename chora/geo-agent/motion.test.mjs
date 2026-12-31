import test from 'node:test';
import assert from 'node:assert/strict';
import {bindObservations,loadObservations} from './observation-source.mjs';
import {age,ageText,groupSeries,historyFrame,trailPaths,glyph,withinView} from '../src/multi/motion.mjs';

const t=Date.parse('2026-10-16T09:00:00Z');
const source={type:'vehicle',key:'code',x:'east',y:'north'};
const layer={observed:'time',velocity:'speed',bearing:'azimuth',live:'batch',stateField:'phase',nameField:'label',category:'team'};
const fields=['east','north','time','azimuth','speed','phase'];
const archive={key:'reading',foreign:'object',fields};
const cfg={track:'code',period:'time',samples:'points',history:'record',archive};
const request={source,layer,cfg,from:t,to:t+2000,keys:['a','b']};
const first={reading:11,object:'a',time:new Date(t).toISOString(),east:117,north:30,azimuth:0,speed:5,phase:'去程'};
const second={...first,reading:12,object:'b',time:new Date(t+1000).toISOString(),east:111,speed:0};
const third={...second,reading:13,object:'a',time:new Date(t+2000).toISOString(),east:119};
const records=[first,second,third];
const schema={
  classes:[{className:'vehicle',attrs:[{name:'code',primaryKey:true}]},
    {className:'record',attrs:[{name:'reading',primaryKey:true},...['object',...fields].map(name=>({name}))]}],
  relationships:[{fromclass:'record',fromField:'object',toclass:'vehicle',toField:'code'}]
};
function fake(change=x=>x){
  return async(path,{body}={})=>{
    if(path.endsWith('getCur'))return change({id:1,domainId:2},'user');
    if(path.endsWith('schema'))return change(structuredClone(schema),'schema');
    assert(path.endsWith('getWholeClassDataByPage'));
    const key=body.filters.find(x=>x.operator==='eq')?.value;
    const data=records.filter(x=>key===undefined||x.object===key);
    return change({total_count:data.length,cur_page:1,total_page:1,data,readable_fields:Object.keys(first)},'page',body);
  };
}
const read=(fn,options=request,signal=AbortSignal.timeout(5000))=>loadObservations(fake(fn),options,signal);

test('动态标记区分正北、静止、缺测和无效时差，视野支持跨日界线',()=>{
  assert.equal(glyph(layer,first),'arrow');
  assert.equal(glyph(layer,second),'rest');
  assert.equal(glyph(layer,{speed:null,azimuth:null}),'diamond');
  assert.equal(age(first,layer,t-1),null);
  assert.equal(ageText(age(first,layer,t+300000)),'5 分钟前');
  assert(withinView([-178,30],[175,28,182,30]));
  assert(!withinView([-178,30],[175,20,181,32]));
  assert(!withinView([-178,31],[175,28,182,30]));
});
test('多对象共用观测时间，未来对象不提前出现，不以当前速度、状态或未来路径补历史',()=>{
  const grouped=groupSeries([third,first,second],archive,source,layer,cfg.period);
  const live=new Map([['a',{label:'巡查车',speed:77,phase:'返程',points:'[]',team:'北区'}]]);
  const frame=index=>historyFrame({...grouped,index},source,layer,live);
  assert.deepEqual(grouped.times,[t,t+1000,t+2000]);
  assert.equal(frame(0).length,1);
  assert.deepEqual(frame(1).map(r=>[r.code,r.east,r.speed]),[['a',117,5],['b',111,0]]);
  assert.equal(frame(1)[0].phase,'去程');
  assert.equal(frame(0)[0].label,'巡查车');
  assert(!('points' in frame(1)[0]));
  assert.deepEqual(trailPaths(grouped.groups,t+1000,[{key:'a'}]),[]);
  assert.deepEqual(trailPaths(grouped.groups,t+2000,[{key:'a'}]),[[[117,30],[119,30]]]);
  for(const delta of [{},{east:185},{north:92},{time:'?'},{azimuth:360},{speed:-1},{object:null}])
    assert.throws(()=>groupSeries([first,{...first,...delta}],archive,source,layer,cfg.period));
});
test('历史来源按关系核实，不能凭同名列推断，歧义与缺字段均拦截',async()=>{
  assert.deepEqual(await bindObservations(fake(),source,layer,cfg),archive);
  for(const alter of [s=>s.relationships.splice(0),s=>s.relationships.push(s.relationships[0]),s=>s.classes[1].attrs.pop()]){
    await assert.rejects(read((o,k)=>{if(k==='schema')alter(o);return o}),/请核对 live/);
  }
});
test('按所选对象逐个等值分页，访问窗口带起止时间，空选择仅限视野查询',async()=>{
  const calls=[];
  const answer=await read((o,k,b)=>{if(k==='page')calls.push(b);return o});
  assert.deepEqual(calls.map(b=>b.filters.map(f=>f.operator)),[['lte','gte','eq'],['lte','gte','eq']]);
  assert.deepEqual(answer.map(r=>r.reading),[11,13,12]);
  assert.deepEqual(await read(undefined,{...request,keys:[]}),records);
  assert.deepEqual(await read(undefined,{...request,keys:['z']}),[]);
  for(const keys of [['a','a'],[null],[{}],['']])await assert.rejects(read(undefined,{...request,keys}),/时间范围/);
  await assert.rejects(read(undefined,{...request,from:t+5000}),/时间范围/);
});
test('权限缺列、时段越界、缺页、重复、读者变化或取消均不交付部分历史',async()=>{
  for(const alter of [r=>r.readable_fields.pop(),r=>r.cur_page++,r=>r.total_count++,
    r=>r.data=[first,first],r=>r.data=[first,second],r=>r.data=[first,{...third,time:new Date(t+3000).toISOString()}]]){
    await assert.rejects(read((o,k)=>{if(k==='page')alter(o);return o}),/历史/);
  }
  let i=0;
  await assert.rejects(read((o,k)=>k==='user'?{...o,id:++i}:o),/身份已变化/);
  await assert.rejects(read(undefined,request,AbortSignal.abort()),{name:'AbortError'});
});
test('轨迹样式跟随对象键，未到首个观测时不显示该对象的线',()=>{
  const {groups}=groupSeries([third,first,second],archive,source,layer,cfg.period);
  const items=[{key:'b'},{key:'a'}];
  const paths=trailPaths(groups,t+2000,items,(path,key)=>({path,key}));
  assert.deepEqual(paths,[{path:[[117,30],[119,30]],key:'a'}]);
});
