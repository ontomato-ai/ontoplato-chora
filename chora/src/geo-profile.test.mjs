import {verifiedEdges,load} from '../geo-agent/sources.mjs';
import {deliveryData} from '../geo-agent/delivery.mjs';
import {choraComponent,choraPlan,choraProjection} from './compatibility/map-protocol.mjs';
import {legacyDraft} from './compatibility/draft-key.mjs';
import * as platform from '../package/dist/chora.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {profile} from '../geo-agent/profile.mjs';
import {choiceMenu} from '../geo-agent/choices.mjs';
import {checkCoverage,requestedFacts} from '../geo-agent/request-coverage.mjs';
import {focusMenu} from '../geo-agent/focus.mjs';
import {sourceAdvice} from '../geo-agent/minimal.mjs';

const source={type:'stations',key:'code',x:'lng',y:'lat',name:'站点'};
const terms={stations:['站点']};
const rule={type:'stations',field:'class',title:'指定级别',terms:['一级'],values:['A','B'],equals:'A'};
const setup={domainId:'domain-x',sources:[source],predicates:[rule],focus:{anchor:'stations',terms}};
test('可选配置不包含默认区域，拒绝错误字段、不完整的坐标或非法关系和条件',()=>{
 const empty=profile({domainId:'blank'});
 assert.deepEqual(empty.areas,[]);
 assert.equal(empty.zones,false);
 assert(!empty.focus);
 for(const bad of [{zones:true},{sources:[source,source]},{sources:[{...source,y:undefined}]},
   {relations:[{parent:{type:'stations',field:'wrong'},child:{type:'stations',field:'code'}}]},
   {predicates:[{...rule,equals:'C'}]},{legacyZones:{}},{focus:{anchor:'absent',terms}}])
   assert.throws(()=>profile({...setup,...bad}));
});
test('同义词只来自当前域，不能把另一个业务的条件带到本域',()=>{
 const b=profile(setup);
 assert.deepEqual(choiceMenu('站点一级标红',b,()=>true).highlight,['指定级别']);
 assert.equal(choiceMenu('站点报警标红',b,()=>true).highlight,undefined);
 const focus=focusMenu('定位站点 ABC-2，一级突出',b,[],()=>true);
 assert.equal(focus.items.find(i=>i.predicate).field,'class');
 assert(!focusMenu('定位站点 ABC-2，报警突出',b,[],()=>true));
 assert.deepEqual(requestedFacts('查看站点',b),[]);
});
test('只有可读数值与明确的聚合操作才能通过，不能用相同名称或其他来源代替',()=>{
 const b={sources:[source],fields:{stations:[{name:'flow',type:'double',label:'流量'}]}};
 const s={id:'s',type:'stations',display:{labels:{flow:'流量'}}};
 const loaded={sources:[s],data:{s:[{flow:2},{flow:6}]}};
 const plan=operation=>({nodes:[{component:'ChoraFormula',source:'s',config:{operation,measure:'flow'}}]});
 for(const [word,op] of [['平均','AVG'],['合计','SUM'],['最大','MAX'],['最小','MIN']]){
   checkCoverage(word+'流量',plan(op),loaded,b);
   assert.throws(()=>checkCoverage(word+'流量',plan('COUNT'),loaded,b),/流量/);
   assert.throws(()=>checkCoverage(word+'流量',plan(op),{...loaded,sources:[{...s,type:'other'}]},b),/流量/);
 }
 assert.deepEqual(requestedFacts('不统计流量，只查明细',b),[]);
});
test('有多个等长中间路径时不猜测归属',()=>{
 const links=[['stations','a'],['stations','b'],['a','events'],['b','events']];
 const b={focus:{anchor:'stations',terms:{...terms,events:['事件']}},
   relations:links.map(([from,to])=>({parent:{type:from},child:{type:to}}))};
 assert.throws(()=>sourceAdvice('站点的事件',b),/多条等长/);
});
test('园区的历史补充配置只作回归依据，通用编排不再直接读取该域文件',async()=>{
 const read=async file=>JSON.parse(await readFile(new URL('../domain-profiles/campus/'+file,import.meta.url),'utf8'));
 const [prior,configured]=await Promise.all([read('previous-extra.json'),read('profile.json')]);
 const b=profile(configured);
 assert.deepEqual(b.focus.terms,prior.focus.terms);
 assert.deepEqual(b.focus.dates,prior.focus.dates);
 assert.deepEqual(b.independent,prior.independent);
 assert.deepEqual(b.relations.slice(-prior.relations.length),prior.relations);
 assert.deepEqual(b.sources.slice(-prior.sources.length),prior.sources);
 assert.equal(b.areas.length,2);
});

test('重开仅接受已核实的双向关系反向表示，不接受字段错位或单向反转',()=>{
 const binding={relations:[{parent:{type:'stores',field:'sid'},child:{type:'sales',field:'ref'}}]};
 const loaded={sources:[{id:'a',kind:'ontology',type:'stores',key:'sid'},
   {id:'b',kind:'ontology',type:'sales',key:'bid',display:{labels:{ref:'门店'}}}],data:{a:[{sid:'A'}],b:[{bid:1,ref:'A'}]}};
 const reverse={kind:'key',from:'b',to:'a',left:'ref',right:'sid',direction:'both'};
 const run=edge=>verifiedEdges({relations:[edge]},loaded,binding);
 assert.deepEqual(run(reverse),[{kind:'key',from:'a',to:'b',left:'sid',right:'ref',direction:'both'}]);
 assert.equal(reverse.from,'b');
 assert.throws(()=>run({...reverse,direction:'forward'}),/未登记/);
 assert.throws(()=>run({...reverse,left:'bid'}),/未登记/);
});
test('旧 SDK 有效点位的虚拟键保持真实主键，按当前可读列重算展示值',async()=>{
 const spec={...source,kind:'ontology',id:'records',key:'$row',validPoints:true};
 const rows=[{code:'real',lng:121,lat:32,tag:'A'},{code:'missing',lng:null,lat:33,tag:'B'}];
 const api=async()=>({data:rows,readable_fields:Object.keys(rows[0]),cur_page:1,total_page:1,total_count:2});
 const schema={classes:[{className:source.type,attrs:[{name:'code',primaryKey:true}]}]};
 const loaded=await load(api,[spec],{sources:[]},[],[],schema);
 assert.deepEqual(loaded.data.records.map(row=>row.$row),['real']);
 const display={derived:[{kind:'label',field:'tag',as:'label',values:{A:'一级'}}]};
 const out=deliveryData({maps:[],sources:[{...spec,display}]},loaded);
 assert.equal(out.datasets.records.rows[0].label,'一级');
 assert(!Object.hasOwn(loaded.data.records[0],'label'));
 await assert.rejects(load(api,[{...spec,validPoints:false}],{sources:[]},[],[],schema),/主键/);
});
test('独立技能仅适配通用地图组件，所有通用组件与平台旧名称解码一致',async()=>{
 const entries=JSON.parse(await readFile(new URL('../package/components.json',import.meta.url),'utf8'));
 const doc={version:'chora-map-v1',title:'CartoMap',nodes:entries.map(item=>({component:item.componentId,id:'local-carto-lab:CartoMap'}))};
 const original=legacyDraft(doc);
 assert.deepEqual(choraPlan(original),doc);
 assert.deepEqual(choraPlan(original),platform.choraPlan(original));
 assert.equal(choraPlan(doc),doc);
 for(const {component} of original.nodes)assert.equal(choraComponent(component),platform.choraComponent(component));
 const projection={componentId:'local-carto-lab:CartoMap',config:{definition:JSON.stringify(original)}};
 assert.deepEqual(choraProjection(projection),platform.choraProjection(projection));
 assert.equal(choraComponent('local-carto-operations:InspectionMap'),'local-carto-operations:InspectionMap');
});
