import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {exercise,fixture} from './geo-harness.mjs';
import {scoped} from '../src/multi/model.mjs';

const folder=process.argv[2];
const hash=b=>createHash('sha256').update(b).digest('hex');
const report={sha256:hash(await readFile(join(folder,'chora-spatial.zip')))};
const make=(className,classDesc,attrs,rows)=>({className,classDesc,attrs:attrs.map(([name,type,attrDesc],i)=>
 ({name,type,attrDesc,primaryKey:i===0})),rows});
const fk=(fromclass,fromField,toclass,toField)=>({name:fromclass+'_'+fromField,type:'fk',fromclass,fromField,toclass,toField});
const table=(source,id='details')=>({component:'ChoraTable',source,id,config:{}});
const create=(title,sources,nodes=[])=>({title,sources,nodes,app:{}});
async function denied({run,files},q,input,reason){
 const before=await files();
 await assert.rejects(run(q,'create',input,'--draft'),reason);
 assert.deepEqual(await files(),before);
}

report.empty=await exercise(folder,fixture([]),async ctx=>{
 const {run,received,dir}=ctx;
 const discovery=await run('查看地图','discover');
 for(const key of ['classes','metrics','relations','sources','predicates'])assert.deepEqual(discovery[key],[]);
 assert(discovery.unavailable);
 assert.equal(discovery.zones,false);
 assert(!discovery.create.pick&&!discovery.areas);
 assert.equal(Object.keys(await run('','catalog')).length,43);
 await denied(ctx,'',create('空白',['missing']),/不可用|无可用|不完整/);
 await denied(ctx,'',create('无边界',[{kind:'zones',id:'areas'}]),/未配置边界/);
 assert(!received.some(r=>!['/ontology/query/overview','/metricView/queryList'].includes(r.path)));
 const forbidden=/inspection|InspectionMap|alarmCount|pump_demo|pump[-_]zones|campus-pump|campus-regions|\b\d{15}\b|sample-campus|东区（演示）|西区（演示）|维修|告警|报警|付款|供应商|巡检|设备|检修|配送员|工单|缺陷/;
 for(const n of ['SKILL.md','geo.cjs','multi-map.json','catalog.json','render.py','official-assets.gz.b64']){
   const raw=await readFile(join(dir,n),'utf8');
   const plain=n.endsWith('b64')?gunzipSync(Buffer.from(raw,'base64')).toString():raw;
   assert(!forbidden.test(plain),n+' 出现业务内容 '+plain.match(forbidden)?.[0]);
 }
 return {sources:0,areas:0,implicitReads:0,components:43,files:6};
});

const stores=make('places','门店',[['code','varchar','门店编号'],['east','double','经度（度）'],['north','double','纬度（度）']],
 [{code:'A',east:113,north:25},{code:'B',east:114,north:25}]);
const sales=make('bills','订单',[['ref','varchar','编号'],['branch','varchar','门店编号'],['value','double','销售额'],['day','date','开单日']],
 [{ref:'one',branch:'A',value:15,day:'2026-02-01'},{ref:'two',branch:'B',value:18,day:'2026-02-02'},{ref:'three',branch:'A',value:21,day:'2026-02-03'}]);
const rel=fk('bills','branch','places','code');
const sum={id:'revenue',component:'ChoraFormula',source:'bills',config:{measure:'value',operation:'SUM'}};
const spec=create('经营分析',['places','bills'],[sum,table('bills')]);
const retailText='查看门店和订单明细，按日期筛选订单并显示每日趋势';
// A malformed class in a separate part of the catalogue must never supply rows,
// and it must not make independent classes or published metrics disappear.
const duplicate={...sales,attrs:[...sales.attrs,{name:'value',type:'varchar',attrDesc:'其他说明'}]};
await exercise(folder,fixture([stores,duplicate],[rel]),async ctx=>{
 const state=await ctx.run('','discover','--full');
 assert.deepEqual(state.sources.map(s=>s.type),['places']);
 assert.deepEqual(state.relations,[]);
 assert(!Object.hasOwn(state.fields,'bills'));
 assert(state.warnings.some(t=>t.includes('bills')&&t.includes('重复')));
 await denied(ctx,'',create('字段冲突',['bills']),/无可用元数据/);
 await denied(ctx,'查看门店和订单',create('不可省略',['places']),/字段重复/);
 assert(!ctx.received.some(r=>r.path.startsWith('/data/')));
 const valid=await ctx.run('','create',create('门店地图',['places']));
 assert.deepEqual(valid.counts,{places:2});
});
const noKeys=[stores,duplicate].map(c=>({...c,attrs:c.attrs.map(a=>({...a,primaryKey:null}))}));
const noKeysEndpoint=fixture(noKeys,[rel]);
await exercise(folder,(p,body)=>p==='/metricView/queryList'?
 {body:{data:[{status:'PUBLISHED',name:'已发布指标',id:'metric1'}]}}:noKeysEndpoint(p,body),async ctx=>{
 const state=await ctx.run('展示地图','discover');
 assert.deepEqual(state.sources,[]);
 assert.deepEqual(state.metrics,[{id:'metric1',name:'已发布指标'}]);
 assert(state.warnings.some(t=>t.includes('主键')&&t.includes('经纬度')));
 await denied(ctx,'',create('强行指定主键',[{type:'places',key:'code'}]),/主键/);
 assert(!ctx.received.some(r=>r.path.startsWith('/data/')));
});
await exercise(folder,fixture([{...stores,attrs:[{name:'code',primaryKey:'true'}]}]),async ctx=>{
 await assert.rejects(ctx.run('','discover'),/字段声明不完整/);
});
report.duplicateFields={blockedSource:true,unrelatedRows:2,visibleMetrics:1};
await exercise(folder,fixture([stores,sales],[rel]),async ctx=>{
 const menu=await ctx.run(retailText,'discover');
 await denied(ctx,retailText,menu.create,/可解析的时间列/);
});
const timedSales={...sales,attrs:sales.attrs.map(a=>a.name==='day'?{...a,type:'timestamp'}:a),
 rows:sales.rows.map(row=>({...row,day:row.day+'T12:30:00Z'}))};
report.retail=await exercise(folder,fixture([stores,timedSales],[rel]),async ctx=>{
 const {run,snapshot,received}=ctx;
 const text=retailText;
 const menu=await run(text,'discover');
 assert.deepEqual(menu.choices.sources,['places','bills']);
 assert(!received.some(r=>r.path.startsWith('/data/')));
 assert.equal(menu.sources[0].x,'east');
 assert.equal(menu.sources[0].y,'north');
 assert.equal(menu.sources[1].time,'day');
 assert(menu.choices.items.some(n=>n.component==='ChoraTimeSeries'));
 const result=await run(text,'create',menu.create);
 const p=await snapshot(result);
 assert.deepEqual(p.relations,[{from:'places',to:'bills',left:'code',right:'branch',kind:'key',direction:'both'}]);
 const pick=[{owner:p.layers[0].id,source:'places',kind:'pick',values:['A']}];
 const data=Object.fromEntries(Object.entries(p.datasets).map(([k,d])=>[k,d.rows]));
 const v=scoped(p,data,pick);
 assert.deepEqual(v[p.nodes.find(n=>n.component==='ChoraTable'&&n.source==='bills').id].rows.map(r=>r.ref),['one','three']);
 const q='合计销售额';
 const map=await snapshot(await run(q,'create',spec));
 assert.equal(map.nodes[0].config.operation,'SUM');
 assert.equal(map.datasets.bills.rows.reduce((n,r)=>n+r.value,0),54);
 const grouped={...sum,component:'ChoraCategory',config:{...sum.config,dimension:'branch'}};
 const comparison='按门店合计销售额';
 await run(comparison,'create',{...spec,nodes:[grouped]});
 await denied(ctx,comparison,spec,/销售额/);
 await denied(ctx,q,{...spec,nodes:[table('bills')]},/销售额/);
 await denied(ctx,'平均销售额',spec,/销售额/);
 await denied(ctx,'按供货地区分组',spec,/供货地区/);
 await denied(ctx,'显示门店趋势',spec,/趋势/);
 return {sources:result.counts,selectedRows:2,amount:54,guards:5};
});

const paths=make('traces','轨迹点',[['seq','int','序号'],['routeId','varchar','车辆编号'],['lng','double',''],['lat','double',''],['observed','timestamp','采样时刻']],
 [{seq:1,routeId:'a',lng:118,lat:26,observed:'2026-05-01T10:00:00Z'},
  {seq:2,routeId:'a',lng:118.02,lat:26,observed:'2026-05-01T10:10:00Z'}]);
const playback={id:'player',component:'ChoraPlayback',source:'traces',config:{targetLayer:'layer0',period:'observed',track:'routeId'}};
const route=create('配送回放',['traces'],[playback]);
report.logistics=await exercise(folder,fixture([paths]),async ctx=>{
 const {run,snapshot}=ctx;
 const q='回放车辆的实际轨迹';
 const found=await run(q,'discover');
 assert.equal(found.sources[0].time,'observed');
 assert.deepEqual(found.required,['轨迹']);
 const res=await run(q,'create',route);
 const p=await snapshot(res);
 assert.equal(p.nodes[0].config.track,'routeId');
 await denied(ctx,q,{...route,nodes:[]},/轨迹/);
 return {sources:res.counts,track:p.nodes[0].config.track};
});
await exercise(folder,fixture([{...paths,rows:paths.rows.slice(0,1)}]),ctx=>denied(ctx,'回放车辆轨迹',route,/轨迹/));

const region=make('streets','街道',[['gid','varchar','街道编号'],['geom','varchar','边界']],
 [{gid:'west',geom:JSON.stringify({type:'Polygon',coordinates:[[[116,39],[117,39],[117,40],[116,40],[116,39]]]})}]);
const events=make('issues','事件',[['serial','int','事件号'],['longitude','double',''],['latitude','double',''],['issueKind','varchar','类别']],
 [{serial:11,longitude:116.5,latitude:39.7,issueKind:'绿化'},{serial:12,longitude:118,latitude:39.7,issueKind:'出行'}]);
report.civic=await exercise(folder,fixture([region,events]),async ctx=>{
 const {run,snapshot}=ctx;
 const q='查看街道边界和事件，按类别分组';
 const found=await run(q,'discover');
 assert(!found.areas&&!found.zones);
 assert.equal(found.sources[0].geometry,'geom');
 const category={id:'grouping',component:'ChoraCategory',source:'issues',config:{dimension:'issueKind'}};
 const input=create('街道统计',['issues','streets'],[category,table('issues')]);
 const map=await run(q,'create',input);
 assert.deepEqual(map.layers.map(l=>l.type),['Point','Polygon']);
 assert.equal(map.relations[0].kind,'intersects');
 const counts=await run('','calc',map.definition,{op:'regions',from:'issues',to:'streets'});
 assert.deepEqual(counts,[{id:'west',count:1,ids:[11]}]);
 const focused=await snapshot(await run(q,'create',{...input,maps:[{id:'map',source:'issues',focus:{source:'streets',id:'west'}}]}));
 assert.deepEqual(focused.datasets.issues.rows.map(r=>r.serial),[11]);
 assert.deepEqual(focused.datasets.streets.rows.map(r=>r.gid),['west']);
 return {sources:map.counts,counts,focused:1};
});

async function rejectRelation(edges,second=sales){
 return exercise(folder,fixture([stores,second],edges),async({run})=>{
   const full=await run('','discover','--full');
   assert.deepEqual(full.relations,[]);
   await assert.rejects(run('查看门店和订单','discover'),/缺少到地图的已登记关系/);
 });
}
await rejectRelation([]);
await rejectRelation([{...rel,type:'graph'}]);
await rejectRelation([{...rel,type:'nn',linkTable:'links'}]);
await rejectRelation([{...rel,toField:'east'}]);
await rejectRelation([rel],{...sales,attrs:sales.attrs.map(a=>a.name==='branch'?{...a,type:'int'}:a)});
await rejectRelation([rel,fk('bills','alternate','places','code')],{...sales,attrs:[...sales.attrs,{name:'alternate',type:'varchar'}]});
await exercise(folder,fixture([stores,{...sales,readable:['ref','value','day']}],[rel]),ctx=>denied(ctx,'',spec,/关联字段/));
await exercise(folder,fixture([stores,{...sales,deny:true}],[rel]),ctx=>denied(ctx,'',spec,/403/));
await exercise(folder,fixture([{...stores,attrs:stores.attrs.map(a=>({...a,primaryKey:false}))}]),async ctx=>{
 assert.deepEqual((await ctx.run('','discover')).sources,[]);
 await denied(ctx,'',create('无主键',['places']),/主键/);
});
await exercise(folder,fixture([{...stores,attrs:[...stores.attrs,{name:'lon',type:'double'}]}]),async ctx=>{
 const state=await ctx.run('','discover');
 assert.equal(state.sources[0].x,undefined);
 assert(state.warnings.some(t=>t.includes('多个')));
 await denied(ctx,'',create('歧义',['places']),/空间数据/);
});
if(process.argv[3]){
 await exercise(process.argv[3],fixture([stores],[],'other'),async ctx=>{
   await assert.rejects(ctx.run('查看地图','discover'),/当前执行身份不一致/);
   assert(!ctx.received.some(s=>s.path.includes('getWholeClassData')));
 },{profile:true});
 report.wrongDomain='rejected';
}
report.guards=['unregistered','graph','junction','non-key','type','ambiguous','unreadable','denied','no-key','ambiguous-position'];
console.log(JSON.stringify(report,null,2));
