import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compose,evaluate} from '../geo-agent/compose.mjs';
import {applicationCheck} from '../geo-agent/application.mjs';
import {tableView} from './table-columns.mjs';
import {applicationSources,relationsFor} from '../geo-agent/sources.mjs';

const root=fileURLToPath(new URL('../../dist/catalog/',import.meta.url));
const catalog=JSON.parse(readFileSync(root+'catalog.json'));
const source=(id,labels,fields={})=>({id,type:id,name:id,kind:'ontology',key:'code',display:{labels},...fields});
const sources=[source('shop',{code:'门店编号',state:'营业状态',label:'门店名',x:'经度',y:'纬度',cost:'成本'},{x:'x',y:'y'}),
  source('visit',{code:'到访编号',at:'日期（UTC）',store:'门店',receipt:'小票'},{time:'at'}),
  source('sale',{code:'小票号',paid:'支付时间 (UTC)'})];
const bindings={sources,relations:['shop','sale'].map((type,i)=>({parent:{type,field:'code'},child:{type:'visit',field:i?'receipt':'store'}})),
  predicates:[{title:'暂停营业',type:'shop',field:'state',values:['ACTIVE','PAUSED'],equals:'PAUSED'}]};
const data={shop:[{code:'A',x:116,y:40,label:'one',state:'PAUSED',cost:1},{code:'B',x:117,y:40,label:'two',state:'ACTIVE',cost:0}],
  visit:[{code:'v1',store:'A',at:'2026-01-01T22:30:00Z',receipt:'s1'},{code:'v2',store:'A',at:'2026-01-02T18:00:00Z',receipt:null}],
  sale:[{code:'s1',paid:'2026-01-01T22:31:00Z'},{code:'s2',paid:null}]};
const loaded={sources,data,warnings:[]};
const spec={title:'经营分析',sources:sources.map(s=>s.id),app:{highlight:['暂停营业'],stepSize:'day'}};
const plan=(app=spec.app,input=loaded,b=bindings)=>compose({...spec,app},input,b);
const table=(p,id)=>p.nodes.find(n=>n.component==='ChoraTable'&&n.source===id);
test('一次拼装保留全量位置，自动联动多跳对象、日期、计数、明细，表头与时区一致',()=>{
 const initial=structuredClone(loaded);
 const p=plan();
 assert.deepEqual(initial,loaded);
 assert.deepEqual(p.maps,[{id:'map',background:'positron',source:'shop'}]);
 assert.equal(p.layers[1].equals,'PAUSED');
 assert.equal(p.layers[1].color,'#d84326');
 const names=applicationCheck(p,catalog);
 for(const n of ['ChoraPointLayer','ChoraDateRangeControl','ChoraDockPanel','ChoraControlBar','ChoraTimeSeries'])assert(names.includes(n));
 const filter=p.nodes.find(n=>n.component==='ChoraDateRangeControl');
 assert.equal(filter.config.dimension,'at');
 assert.equal(p.nodes.find(n=>n.component==='ChoraTimeSeries').config.stepSize,'day');
 assert.equal(table(p,'sale').config.targetLayer,p.layers[0].id);
 const columns=JSON.parse(table(p,'visit').config.displayColumns);
 assert.equal(columns.find(c=>c.field==='receipt').objectType,'sale');
 assert.equal(columns.find(c=>c.field==='at').title,'日期（北京时间）');
 const meta=Object.keys(data.visit[0]).map(key=>({key}));
 const view=tableView(table(p,'visit').config,meta,data.visit,r=>r);
 const date=view.columns.find(c=>c.headerName==='日期（北京时间）');
 assert.equal(date.formatter(view.rows[0][date.field]),'2026-01-02 06:30:00');
 const counts=filters=>evaluate(p,data,filters).widgets.filter(n=>n.component==='ChoraTable').map(n=>n.count);
 assert.deepEqual(counts([]),[2,2,1]);
 assert.deepEqual(counts([{owner:p.layers[0].id,kind:'pick',source:'shop',values:['B']}]),[1,0,0]);
 assert.deepEqual(counts([{owner:filter.id,source:'visit',field:'at',time:true,range:[Date.parse('2026-01-02T00:00:00+08:00'),Date.parse('2026-01-02T23:59:59+08:00')]}]),[1,1,1]);
 assert.equal(evaluate(plan({allRecords:['sale']}),data).widgets.find(n=>n.id===table(p,'sale').id).count,2);
 const datasets=Object.fromEntries(sources.map(s=>[s.id,{columns:Object.entries(s.display.labels).map(([key,label])=>({key,label})),rows:data[s.id],truncation:null}]));
 const html=execFileSync('python3',['-I','-B',root+'render.py','--composition-stdin'],{input:JSON.stringify({...p,datasets}),encoding:'utf8',maxBuffer:32*1024*1024});
 assert.deepEqual(JSON.parse(html.match(/id="composition">([\s\S]*?)<\/script>/)[1]).nodes,p.nodes);
});
test('精简选项可组合不同筛选器，缺列、未授权来源、无依据联动及错误枚举显式停止',()=>{
 const filters=['search','category','range'].map((kind,i)=>({kind,source:'shop',field:['label','state','cost'][i]}));
 filters.push({source:'visit',kind:'date'});
 const p=plan({filters});
 assert.deepEqual(p.nodes.slice(-4).map(n=>n.component),['ChoraTextControl','ChoraCategoryControl','ChoraNumericControl','ChoraDateControl']);
 assert.throws(()=>plan({filters:[{kind:'search',source:'shop',field:'hidden'}]}),/可读/);
 assert.throws(()=>plan({filters:[{kind:'range',source:'shop',field:'state'}]}),/数值/);
 assert.throws(()=>plan({highlight:['伪造条件']}),/唯一/);
 assert.throws(()=>plan(spec.app,{...loaded,data:{...data,shop:[{...data.shop[0],state:'UNKNOWN'}]}}),/枚举/);
 assert.throws(()=>plan({},loaded,{...bindings,relations:[]}),/关联/);
 assert.throws(()=>plan({},{...loaded,sources:sources.slice(0,2)}),/来源不完整/);
 assert.throws(()=>plan({publish:true}),/允许字段/);
 assert.throws(()=>applicationCheck(p,catalog.filter(c=>c.exportName!=='ChoraTable')),/ChoraTable/);
 assert.throws(()=>compose({...spec,maps:[{center:[0,0]}]},loaded,bindings),/允许字段/);
});
test('自动应用不写入返回行，登记条件不在请求中时不添加高亮',()=>{
 const p=plan({});
 assert.equal(p.layers.length,1);
 assert.equal(p.datasets,undefined);
 assert(!JSON.stringify(p).includes('2026-01-01T22:30:00Z'));
 assert.deepEqual(plan({}),p);
});

test('独立交易按门店直接筛选，途经到访的交易沿用原口径，显式全量不漏无到访的小票',()=>{
 const direct={parent:{type:'shop',field:'code'},child:{type:'sale',field:'store'},via:'visit'};
 const b={...bindings,relations:[...bindings.relations,direct],independent:[{type:'sale',time:'paid',via:'visit'}]};
 const sale=structuredClone(sources[2]);
 sale.display.labels.store='门店';
 const rows={...data,sale:data.sale.map(r=>({...r,store:'A'}))};
 const all={sources:[...sources.slice(0,2),sale],data:rows,warnings:[]};
 const pick=p=>evaluate(p,rows,[{source:'shop',owner:'layer0',kind:'pick',values:['A']}])
   .widgets.find(n=>n.id===table(p,'sale').id).count;
 const linked=plan({},all,b);
 assert.equal(pick(linked),1);
 assert.equal(linked.relations.length,2);
 const full=plan({allRecords:['sale']},all,b);
 assert.equal(pick(full),2);
 assert.equal(full.relations.length,3);
 assert.deepEqual(full.nodes.filter(n=>n.component==='ChoraCategory').map(n=>n.name),
   ['shop排行（按visit数）','shop排行（按sale数）']);
 const request={title:'独立交易',sources:['shop','sale'],app:{}};
 const two={...all,sources:[sources[0],sale]};
 const pair=compose(request,two,b);
 assert.equal(pick(pair),2);
 assert.equal(pair.nodes.find(n=>n.component==='ChoraDateRangeControl').config.dimension,'paid');
 assert.equal(sale.time,undefined);
 assert.equal(applicationSources(all.sources,b,{}).at(-1).time,undefined);
 assert.throws(()=>applicationSources(two.sources,{...b,independent:[{...b.independent[0],time:'hidden'}]},{}),/可读/);
 assert.equal(relationsFor(all,b).length,2);
 const missing=structuredClone(all);
 delete missing.sources[2].display.labels.store;
 assert.throws(()=>plan({allRecords:['sale']},missing,b),/可读/);
});

test('按需搭配跨来源明细、日期与定位，保留已登记的多跳关联，禁止额外图表',()=>{
 const nodes=['visit','sale'].map(source=>({id:source+'Rows',name:source+'明细',source,component:'ChoraTable',side:'bottom',config:{}}));
 const input={...spec,nodes,app:{highlight:['暂停营业'],filters:[{id:'dateOnly',source:'visit',kind:'dates'}]},
  filterBindings:[{from:'dateOnly',scope:'targets',targets:['visitRows','saleRows']}]};
 const p=compose(input,loaded,bindings);
 assert.deepEqual(p.nodes.map(n=>n.component),['ChoraTable','ChoraTable','ChoraDateRangeControl']);
 assert.equal(p.layers.length,2);
 assert.equal(table(p,'sale').config.targetLayer,p.layers[0].id);
 const columns=JSON.parse(table(p,'visit').config.displayColumns);
 assert.equal(columns.find(c=>c.field==='receipt').objectType,'sale');
 assert.deepEqual(evaluate(p,data).widgets.map(n=>n.count),[2,1,2]);
 const day={owner:'dateOnly',source:'visit',field:'at',time:true,range:[Date.parse('2026-01-02T16:00:00Z'),Date.parse('2026-01-03T16:00:00Z')]};
 const filtered=evaluate(p,data,[day]);
 assert.deepEqual(filtered.widgets.map(n=>n.count),[1,0,2]);
 assert.equal(filtered.layers[0].count,2);
 assert.deepEqual(evaluate(p,data,[{source:'shop',owner:'layer0',kind:'pick',values:['B']}]).widgets.map(n=>n.count),[0,0,0]);
 assert.throws(()=>compose({...input,app:{filters:[...input.app.filters,{...input.app.filters[0],id:'more'}]}},loaded,bindings),/重复/);
});
