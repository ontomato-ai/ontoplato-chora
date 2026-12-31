import {createHash} from 'node:crypto';
import {ownerDigest,displayKey} from '../geo-agent/display-layout.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {exercise,fixture} from './geo-harness.mjs';
import {delta} from '../examples/retail/model.mjs';
const [folder,dir]=process.argv.slice(2);
const data=JSON.parse(await readFile(dir+'/retail.json','utf8'));
const classes=delta.classDefs.map(c=>({className:c.name,classDesc:c.showName,rows:data[c.name],
 attrs:c.attrs.map(a=>({name:a.name,primaryKey:a.primaryKey,type:a.type,attrDesc:a.desc}))}));
const edges=Object.entries(delta.relationshipDefs).map(([name,r])=>({name,type:'fk',fromclass:r.fromClass,toclass:r.toClass,
 fromField:r.fromField,toField:r.toField}));
const q='把望京商圈需求网格的每日需求量直接画成三维柱状地图。';
await exercise(folder,fixture(classes,edges),async({run,snapshot,received})=>{
 for(const [question,type] of [[q,'Column'],['把现有网点直接画成点位图','Point']]){
  const v=await run(question,'visual');
  assert(v.direct&&v.preview!==null,JSON.stringify(v).slice(0,300));
  assert.match(v.delivery,/sourceRef=/);
  const p=await snapshot(v);
  const [l]=p.layers;
  assert.equal(l.type,type);
  assert.equal(p.nodes.length,0);
  if(type==='Column'){
   assert.equal(l.measure,'demand_day');
   // Original create request from the pre-direct-view session.
   const original=await run(q,'create',{title:'望京商圈需求网格每日需求量',sources:['retail_demand'],app:{},
    layers:[{id:'demandColumns',type:'Column',source:'retail_demand',name:'每日需求量（单/日）',
     measure:'demand_day',where:'area_id',equals:'WJ_DEMO',opacity:0.9}],nodes:[]});
   assert.deepEqual(p,await snapshot(original));
   const rows=p.datasets[l.source].rows;
   assert.equal(rows.length,432);
   for(const [i,row] of rows.entries())for(const key of ['id','longitude','latitude','demand_day'])
    assert.equal(row[key],data.retail_demand[i][key]);
  }
  console.log(type,v.timingMs);
 }
 assert(!received.some(r=>/metricView|retrievals|dashboards/.test(r.path)));
 await assert.rejects(run(q.replace('望京','其他'),'visual'),/区域/);
 classes.find(x=>x.className==='retail_demand').deny=true;
 await assert.rejects(run(q,'visual'),/读取|权限|403|访问/);
},{editor:true});

const tenant={domainId:'test',id:5,loginCode:'viewer'};
const endpoint=fixture(classes,edges);
const stores=classes.find(s=>s.className==='retail_store');
let user=tenant;
await exercise(folder,(path,...args)=>path==='/user/getCur'?{body:{data:user}}:endpoint(path,...args),
 async({runInTurn,snapshot,dir:skill,read})=>{
  const question='把现有网点画在深色底图上，只预览。';
  const original=await runInTurn(question,'create',{title:'现有网点',sources:['retail_store'],app:{},
   maps:[{id:'map',source:'retail_store',background:'dark'}],
   layers:[{id:'places',source:'retail_store',map:'map',type:'Point',color:'#158793'}],nodes:[]});
  const {datasets,...plan}=await snapshot(original);
  const hash=text=>createHash('sha256').update(text).digest('hex');
  const alias='帮我画张地图，用深色背景标出现有店。';
  const entry={question:hash(question),aliases:[displayKey(alias)],plan,digest:hash(JSON.stringify(plan))};
  await writeFile(skill+'/display-layouts.json',JSON.stringify({version:1,owner:ownerDigest(tenant),entries:[entry]}));
  const selected=await runInTurn(question,'discover');
  assert.equal(selected.layout,true);
  assert.equal(await read(selected.path),await read(original.path));
  for(const q of [alias,alias.slice(0,-1)]){
   const aliasResult=await runInTurn(q,'visual');
   assert.equal(aliasResult.layout,true);
   assert.equal(await read(aliasResult.path),await read(original.path));
  }
  for(const suffix of ['加个饼图','并发布','另存为草稿','只看北边']){
   assert.equal((await runInTurn(alias+suffix,'visual')).layout,undefined);
  }
  const withArgument=await runInTurn(alias,'discover','附加参数不得决定显示的内容');
  assert.equal(await read(withArgument.path),await read(original.path));
  assert.equal((await runInTurn(alias+'新增一个饼图','discover',alias)).layout,undefined);
  stores.rows=stores.rows.map((row,i)=>i?row:{...row,name:'更新后的网点'});
  const fresh=await snapshot(await runInTurn(question,'visual'));
  assert.equal(fresh.datasets.retail_store.rows[0].name,'更新后的网点');
  assert.notDeepEqual(fresh.datasets,datasets);
  assert.equal((await runInTurn(question+'改成浅色。','visual')).layout,undefined);
  user={...tenant,id:6};
  assert.equal((await runInTurn(question,'visual')).layout,undefined);
  assert.equal((await runInTurn(alias,'visual')).layout,undefined);
  user=tenant;
  stores.deny=true;
  await assert.rejects(runInTurn(question,'discover'),/来源|读取|权限|403|访问/);
 },{editor:true});
