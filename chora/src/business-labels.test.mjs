import test from 'node:test';
import assert from 'node:assert/strict';
import {businessValue,categoryValue,columnFor,fieldLabel,itemLabel,sourceLabel} from './business-labels.mjs';
import {tableView} from './table-columns.mjs';
import {featureCards} from './info-card-data.mjs';

const labels={id:'唯一对象标识',name:'名称',state:'按当前范围判定，1 已覆盖，0 盲区',price:'模拟月租，人民币元/月'};
const source={name:'门店',key:'id',display:{labels}};
const columns=Object.entries(labels).map(([key,label])=>columnFor(source,{key,label}));
test('取名只读元数据和别名，不把未声明的数字解释成开关',()=>{
 assert.equal(fieldLabel(source,'price'),'模拟月租（元/月）');
 assert.equal(fieldLabel(source,'id'),'编号');
 assert.equal(fieldLabel(source,'price','协商租金'),'协商租金');
 assert.equal(sourceLabel({name:'模拟配送路径，WGS84。'}),'模拟配送路径');
 assert.equal(itemLabel(source,{name:'price'}),'模拟月租（元/月）');
 assert.equal(itemLabel(source,{name:'月租对照'}),'月租对照');
 assert.equal(businessValue(labels.state,0),'未覆盖');
 assert.equal(businessValue(labels.state,'1'),'已覆盖');
 assert.equal(businessValue(labels.state,2),2);
 assert.equal(businessValue('温度',0),0);
});
test('明细与点选卡片共用名称，旧版自动标题可读，手改标题和原行主键保留',()=>{
 const row=Object.freeze({id:'A1',name:'一号店',state:0,price:3200});
 const fields=[{field:'state',title:labels.state},{field:'price',title:'合同租金'}];
 let picked;
 const table=tableView({displayColumns:JSON.stringify(fields)},columns,[row],null,{onRowClick:r=>picked=r});
 assert.deepEqual(table.columns.map(c=>c.headerName),['覆盖状态','合同租金']);
 assert.equal(table.columns[0].formatter(table.rows[0].c0),'未覆盖');
 table.onRowClick(table.rows[0]);
 assert.equal(picked,row);
 const card=featureCards({columns,rows:[row]},{device:'id',infoTitle:'name',
   infoFields:JSON.stringify(fields.map(({field,title})=>({field,label:title})))}).get('A1');
 assert.deepEqual(card.items.map(i=>[i.category,i.value]),[['覆盖状态','未覆盖'],['合同租金','3200']]);
 assert.equal(card.title,'一号店');
});
test('真实预览中的状态编码和距离尾数只在展示时简化',()=>{
 const label='距最近现有网点（米）',distance=1535.8365762030035;
 const config={displayColumns:JSON.stringify([{field:'state',title:'主情景判定（1 已覆盖 / 0 盲区）'},'dist'])};
 const table=tableView(config,[...columns,{key:'dist',label,originalLabel:label}],[{state:1,dist:distance}]);
 assert.equal(table.columns[0].headerName,'覆盖状态');
 assert.equal(table.columns[1].formatter(table.rows[0].c1),'1,535.84');
 assert.equal(table.rows[0].c1,distance);
 assert.equal(categoryValue(label,distance),distance);
 assert.equal(businessValue('经度',116.546431),116.546431);
});
test('配送路线和密集分组只格式化展示值',()=>{
 const result={kind:'snapshot',id:'result',key:'rowId',name:'多点路线优化'};
 const columns=['meters','method','role'].map(key=>columnFor(result,{key,label:key}));
 const row={meters:55064.49295,method:'Held-Karp · seconds',role:'noise'};
 const table=tableView({displayColumns:'["meters","method","role"]'},columns,[row]);
 assert.equal(table.columns[0].formatter(row.meters),'55,064.49');
 assert.equal(table.columns[1].formatter(row.method),'总用时最少');
 assert.equal(table.columns[2].formatter(row.role),'未分组');
 assert.equal(sourceLabel(result),'访问顺序与路线');
 assert.equal(row.method,'Held-Karp · seconds');
});
