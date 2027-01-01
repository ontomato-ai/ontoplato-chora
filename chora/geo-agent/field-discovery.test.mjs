import test from 'node:test';
import assert from 'node:assert/strict';
import {discoverFields,playbackGuidance} from './field-discovery.mjs';
import {previousArchives} from './probe-guard.mjs';
import {checkEvidence} from './session-options.mjs';

const time='2026-12-12T01:00:00.000Z';
const later='2026-12-12T01:10:00.000Z';
const device={code:'A',longitude:110,latitude:30,when:time,batch:later,speed:2,
 samples:JSON.stringify([[Date.parse(time),110,30]])};
const log={reading:10,unit:'A',longitude:110,latitude:30,when:time,speed:2};
const table=(className,row)=>({className,attrs:Object.keys(row).map((name,i)=>({name,primaryKey:i===0,attrDesc:name}))});
const ref=(fromclass,fromField,toclass)=>({fromclass,fromField,toclass,toField:'code'});
function fixture({direct=false,history=log,rows=[device],extra=[]}={}){
 const tables={fleet:rows,history:[history],device:[{code:'A'}],notes:[{id:'N',unit:'A'}]};
 const classes=Object.entries(tables).map(([k,[r]])=>table(k,r));
 const relationships=[ref('fleet','code','device'),ref('notes','unit','device'),
   ref('history','unit',direct?'fleet':'device'),...extra];
 const pages=[];
 async function api(path,{body}={}){
   if(path.endsWith('/overview'))return {classes:classes.map(c=>({name:c.className})),
     relationships:relationships.map(r=>({from:r.fromclass,to:r.toclass}))};
   if(path.endsWith('/schema'))return {data:{classes:classes.filter(c=>body.classNames.includes(c.className)),relationships}};
   assert(path.endsWith('/getWholeClassDataByPage'));
   pages.push(body.classname);
   const data=tables[body.classname];
   return {data,total_page:1,total_count:data.length,cur_page:1,readable_fields:Object.keys(data[0])};
 }
 return {api,pages};
}
test('共用对象与直接引用均先核对当前对象，历史排在前后不改变结果，不扫描关联明细',async()=>{
 for(const direct of [false,true])for(const order of [['history','device','fleet'],['fleet','history','device']]){
   const {api,pages}=fixture({direct});
   const {sources,unavailable}=await discoverFields(api,order,'做一张巡检设备追踪图');
   assert.deepEqual(pages,['fleet']);
   assert.deepEqual(sources.map(s=>s.type),order.filter(t=>t!=='device'));
   assert.equal(unavailable[0].type,'device');
   const live=sources.find(s=>s.type==='fleet'),detail=sources.find(s=>s.type==='history');
   assert.equal(live.count,1);
   assert.deepEqual(live.options.sampleCounts,[{samples:'samples',min:1,max:1}]);
   assert.match(playbackGuidance(sources),/historyLinks/);
   assert.deepEqual(live.options.histories,['history']);
   assert.deepEqual(live.options.historyLinks,[{track:'code',history:'history',series:[{period:'when',samples:'samples'}],
     shared:['longitude','latitude','when','speed']}]);
   assert.equal(detail.count,undefined);
   assert(!live.view&&!live.widgets);
 }
});
test('同轮分步查字段复用已核实历史提示，只读元数据，普通文本与目录不改变读数',async()=>{
 const {api,pages}=fixture();
 const first=await discoverFields(api,['fleet'],'看一下设备');
 const prior=previousArchives([[{text:JSON.stringify({choraProbe:'receipt',...first})}],'history',{text:'{}'}]);
 const {sources}=await discoverFields(api,['history'],'看一下设备',prior);
 assert.equal(sources[0].fields[0].field,'reading');
 assert.deepEqual(pages,['fleet']);
 assert.equal(previousArchives([JSON.stringify(first),'history']).size,0);
});
test('引用歧义、坐标或时间不可用、采样与报告不一致时不推荐历史',async()=>{
 for(const params of [{extra:[ref('history','other','device')]},{history:{...log,unit:undefined}},
   {history:{...log,latitude:undefined}},{history:{...log,when:undefined}},{rows:[{...device,when:later}]}]){
   if(params.history)params.history=JSON.parse(JSON.stringify(params.history));
   const {api,pages}=fixture(params);
   const {sources}=await discoverFields(api,['fleet'],'看设备');
   assert.deepEqual(sources[0].options.histories,[]);
   assert.deepEqual(pages,['fleet']);
 }
});
test('无采样的普通空间来源保持完整读取，不推定回放或淡化时长',async()=>{
 const {api,pages}=fixture({rows:[{...device,samples:'[]'}]});
 const {sources}=await discoverFields(api,['history','fleet'],'看点位');
 assert.deepEqual(pages,['fleet','history']);
 assert(sources.every(s=>s.count===1&&!s.options.historyLinks));
 assert.equal(playbackGuidance(sources),'');
 assert.throws(()=>checkEvidence([{view:{live:'batch',fadeMinutes:15},widgets:[]}],'追踪设备'),/分钟数/);
});
test('同一批的短预览逐项核算长度，多个可用历史保留候选，未选用任何组件',async()=>{
 const other={...device,code:'B',samples:JSON.stringify([[Date.parse(time)-5000,109,30],[Date.parse(time),110,30]])};
 const {api,pages}=fixture({rows:[device,other]});
 const additions=async(path,init)=>{
   const r=await api(path,init);
   if(path.endsWith('/overview')){
     r.classes.push({name:'eventlog'});
     r.relationships.push({from:'eventlog',to:'device'});
   }
   if(init?.body?.classNames?.includes('eventlog')){
     r.data.classes.push(table('eventlog',log));
     r.data.relationships=[...r.data.relationships,ref('eventlog','unit','device')];
   }
   return r;
 };
 const {sources}=await discoverFields(additions,['fleet'],'只看设备分布');
 assert.deepEqual(sources[0].options.sampleCounts,[{samples:'samples',min:1,max:2}]);
 assert.deepEqual(sources[0].options.histories,['history','eventlog']);
 assert(!sources[0].widgets);
 assert.deepEqual(pages,['fleet']);
});

test('企业设备独立快照和逐对象报告可组合，同一时间字段不能给自己作批次证明',async()=>{
 const {api}=fixture({direct:true});
 const {sources}=await discoverFields(api,['fleet'],'实时追踪');
 assert.deepEqual(sources[0].options.currentTracks,[{batch:'batch',stamp:later,key:'code',series:[{samples:'samples',period:'when'}]}]);
 const bad=fixture({rows:[{...device,batch:time}]});
 const next=await discoverFields(bad.api,['fleet'],'实时追踪');
 assert.equal(next.sources[0].options.currentTracks,undefined);
});
