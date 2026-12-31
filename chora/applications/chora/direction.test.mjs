import test from 'node:test';
import assert from 'node:assert/strict';
import {sector,partition,validRule,readZones,fieldBinding} from './direction.mjs';
import {zoneRows,zoneQuestion} from './result.mjs';
import distance from '@turf/distance';
const rule={center:[0,0],parts:8,radius:0};
const points=new Map([['G1',[[0,0]]],['G2',[[0,1],[0,1]]],['G3',[[-1,0]]]]);
test('等角扇区从正北顺时针，半开区间跨零度',()=>{
 for(const [angle,label] of [[0,'北'],[22.499,'北'],[22.5,'东北'],[-22.5,'北'],[337.499,'西北'],[90,'东'],[180,'南'],[-90,'西']])
   assert.equal(sector(angle,8),label);
 assert.equal(sector(45,4),'东');assert.equal(sector(315,4),'北');
 assert.throws(()=>sector(20,3));
});
test('中心包含半径边界，不重复累计同一网格',()=>{
 const r=partition(points,rule);
 assert.deepEqual(r.groups.map(g=>g.label),['中心','北','西']);
 assert.equal(r.groups[1].count,1);
 const radius=distance([0,0],[0,1],{units:'meters'});
 assert.equal(partition(points,{...rule,radius}).groups[0].count,3);
 for(const override of [{parts:6},{center:[181,90]},{center:[0,-90]},{radius:-1},{radius:Infinity}])
   assert.equal(validRule({...rule,...override}),false);
 for(const coords of [[[null,5]],[[180,0]],[[0,1],[0,2]]])
   assert.equal(partition(new Map([['G1',coords]]),rule).available,false);
});
const schema={classes:[{className:'retail_demand',attrs:[{name:'id',primaryKey:true},{name:'zone'}]}],
 relationships:[{fromclass:'retail_flow',toclass:'retail_demand',fromField:'grid_id',toField:'id'}]};
test('分区字段全量匹配后才能生效，歧义、缺失、重复或不可读时拒绝',async()=>{
 assert.equal(fieldBinding({...schema,relationships:[]}),false);
 assert.equal(fieldBinding({...schema,relationships:schema.relationships.concat(schema.relationships)}),false);
 const row={id:'G1',zone:'西北'};
 const read=async data=>readZones(async path=>path.endsWith('schema')?schema:{
   data,total_count:data.length,total_page:1,cur_page:1,readable_fields:['id','zone']},new Set(['G1']),()=>false);
 assert.equal((await read([row])).zones.get('G1'),'西北');
 for(const rows of [[row,row],[],[{...row,zone:''}],[{id:'G2',zone:'东'}]])assert.equal((await read(rows)).available,false);
 assert.equal(partition(points,null,new Map([['G1','西北']])).available,false);
});
test('指定方位问题与集合取交集，不串入共有或右独有网格',()=>{
 const direction={method:'field',source:'retail_demand.zone',available:true,
   groups:[{label:'西部',leftOnly:['G1'],common:['G2'],rightOnly:['G3']},{label:'西北',leftOnly:['G4'],common:[],rightOnly:[]}]};
 assert.deepEqual(zoneRows(direction,'common'),[{name:'西部',ids:['G2']}]);
 const report={evidence:{direction}};
 const ask=content=>zoneQuestion({messages:[{runId:'r',message:{role:'user',content}}]},'r',report,'leftOnly');
 const a=ask('左侧独有网格里西部有多少？');
 assert.equal(a.zone,'西部');assert.match(a.answer,/G1/);assert.doesNotMatch(a.answer,/G2|G3|G4/);
 assert.equal(ask('左侧独有网格分区，不要高亮').highlight,false);
 assert.equal(ask('左侧独有网格有哪些？'),null);
 assert.equal(ask('西南方位的网格').highlight,false);
 assert.equal(ask('共有网格按方位分区，不要高亮').tab,'common');
 assert.equal(ask('按中心点计算方位').zone,null);
});
