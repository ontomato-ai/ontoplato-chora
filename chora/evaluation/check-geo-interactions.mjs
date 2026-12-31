import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {exercise,fixture} from './geo-harness.mjs';
import {delta} from '../examples/retail/model.mjs';
import {cases} from './interaction-language.mjs';
import {scoped} from '../src/multi/model.mjs';
import {buckets} from '../src/widget-values.mjs';

const [archive,dataDir,out,mode]=process.argv.slice(2);
const baseline=mode==='--baseline';
const tables=JSON.parse(await readFile(join(dataDir,'retail.json'),'utf8'));
const classes=delta.classDefs.map(c=>({className:c.name,classDesc:c.showName,rows:tables[c.name],
 attrs:c.attrs.map(a=>({name:a.name,primaryKey:a.primaryKey,type:a.type,attrDesc:a.desc}))}));
const edges=Object.entries(delta.relationshipDefs).map(([name,r])=>({name,type:'fk',fromclass:r.fromClass,toclass:r.toClass,
 fromField:r.fromField,toField:r.toField}));
const [area]=tables.retail_area;
assert.equal(tables.retail_area.length,1);
assert(area.name.includes('望京')&&tables.retail_demand.every(r=>r.area_id===area.id));
await mkdir(out,{recursive:true});
const report=[];
await exercise(archive,fixture(classes,edges),async({runInTurn,run,snapshot,received,read,dir})=>{
 const version=(await readFile(join(dir,'SKILL.md'),'utf8')).match(/一句话应用 v([\d.]+)/)[1];
 for(const [index,[text,kind,field]] of cases.entries()){
   const menu=await runInTurn(text,'discover');
   const match=Array.isArray(menu.create?.nodes)&&menu.create.nodes.find(n=>n.component===kind);
   const record={version,text,kind,ready:!!match};
   report.push(record);
   if(baseline)continue;
   assert(match,JSON.stringify({text,interaction:menu.interaction}));
   assert(!menu.create.nodes.some(n=>n.component==='ChoraFormula'));
   const result=await run(text,'create',menu.create);
   assert(!result.draft&&!result.published);
   assert.deepEqual(result.interactions,menu.interaction.steps);
   const plan=await snapshot(result);
   const node=plan.nodes.find(n=>n.component===kind);
   const layer=plan.layers[0],data=plan.datasets.retail_demand.rows;
   assert.equal(layer.type,'Point');
   assert.equal(layer.source,node.source);
   assert.equal(node.source,'retail_demand');
   assert.equal(node.config.measure??node.config.dimension??node.config.device,field);
   assert.equal(data.length,tables.retail_demand.length);
   const views=changes=>scoped(plan,{[layer.source]:data},changes);
   const filter=value=>views([{owner:node.id,source:node.source,field,...value}]);
   const ids=rows=>rows.map(r=>r.id).sort();
   const check=(input,expected)=>assert.deepEqual(ids(filter(input)[layer.id].rows),ids(expected));
   if(kind==='ChoraHistogram'){
     if(index===2)assert.equal(node.config.bins,5);
     const bins=buckets(data.map(r=>r[field]),node.config.bins??10);
     for(const bin of bins){
       check({bins:[bin]},data.filter(r=>r[field]>=bin.low&&(r[field]<bin.high||bin.closed&&r[field]===bin.high)));
       assert.equal(filter({bins:[bin]})[node.id].rows.length,data.length);
     }
     record.bins=bins;
   }
   if(kind==='ChoraRange')check({range:[10,20]},data.filter(r=>r[field]>=10&&r[field]<=20));
   if(['ChoraBar','ChoraPie'].includes(kind))check({values:[data[0][field]]},data.filter(r=>r[field]===data[0][field]));
   if(kind==='ChoraTable'){
     assert.equal(node.config.targetLayer,layer.id);
     assert(plan.controls.some(c=>c.tools?.includes('polygon')&&c.tools.includes('clear')));
     const {x,y}=plan.sources.find(s=>s.id===layer.source);
     const west=Math.min(...data.map(r=>r[x])),east=Math.max(...data.map(r=>r[x]));
     const south=Math.min(...data.map(r=>r[y])),north=Math.max(...data.map(r=>r[y]));
     const split=(west+east)/2;
     const geometry={type:'Polygon',coordinates:[[[west,south],[split,south],[split,north],[west,north],[west,south]]]};
     const selected=views([{source:layer.source,owner:layer.map,kind:'draw',geometry}]);
     const expected=ids(data.filter(r=>r[x]<=split));
     assert(expected.length>0&&expected.length<data.length);
     for(const id of [layer.id,node.id])assert.deepEqual(ids(selected[id].rows),expected);
   }
   if(kind==='ChoraInfoCard'){
     assert(plan.links.some(l=>l.from===layer.id+'.activeId'&&l.to===node.id+'.selectedDevice'));
     const selected=views([{source:layer.source,owner:layer.id,kind:'pick',values:[data[0].id]}]);
     assert.deepEqual(ids(selected[node.id].rows),[data[0].id]);
   }
   assert.equal(views([])[layer.id].rows.length,data.length);
   record.count=data.length;
   if([0,3,4,5,6,7].includes(index))await writeFile(join(out,kind+'.html'),await read(result.path));
 }
 if(!baseline){
   const text=cases[0][0]+'下方明细也跟着变化。';
   const menu=await runInTurn(text,'discover');
   const result=await run(text,'create',menu.create);
   assert((await snapshot(result)).nodes.some(n=>n.component==='ChoraTable'));
   await writeFile(join(out,'linked.html'),await read(result.path));
   const preview='帮我看看望京商圈哪些地方在现有门店800米服务范围内，哪些地方还没覆盖，用两种颜色标出来，带上图例。让我能按是否覆盖来筛选，点一个地方能看每天的需求量，下面列出明细。只预览。';
   const coverage=await runInTurn(preview,'discover');
   const prepared={...coverage.create,title:'门店服务范围'};
   const shown=await run(preview,'create',prepared);
   const view=await snapshot(shown);
   assert(view.controls.some(t=>t.component==='ChoraMapLegend'));
   const choice=view.nodes.find(n=>n.component==='ChoraCategoryControl');
   const table=view.nodes.find(n=>n.component==='ChoraTable');
   const rows=tables.retail_demand;
   for(const value of [0,1]){
     const selected=scoped(view,tables,[{owner:choice.id,source:choice.source,field:choice.config.dimension,values:[value]}]);
     const expected=rows.filter(r=>Number(r.nearest_m<=800)===value).map(r=>r.id);
     assert.deepEqual(selected[table.id].rows.map(r=>r.id),expected);
     assert.equal(view.layers.reduce((n,l)=>n+selected[l.id].rows.length,0),expected.length);
   }
   await writeFile(join(out,'coverage.html'),await read(shown.path));
   const changed=preview.replace('800米','900米');
   const other=await runInTurn(changed,'discover');
   await assert.rejects(run(changed,'create',{...other.create,title:'服务范围'}),/覆盖状态与本次半径不一致/);
   const grids=classes.find(c=>c.className==='retail_demand');
   grids.readable=grids.attrs.map(f=>f.name).filter(k=>k!=='demand_day');
   const denied=await runInTurn(text,'discover');
   assert(denied.clarify&&!denied.create&&!denied.interaction);
   delete grids.readable;
   grids.attrs.push({name:'observed',type:'integer',attrDesc:'实际需求（单/日）'});
   const ambiguous=await runInTurn(text,'discover');
   assert.equal(ambiguous.clarify,'你想看“模拟需求（单/日）”还是“实际需求（单/日）”？');
   assert(!ambiguous.create&&!ambiguous.interaction);
 }
 assert(!received.some(r=>r.path.includes('product-projections')||r.path.includes('dashboards')));
});
await writeFile(join(out,baseline?'before.json':'after.json'),JSON.stringify(report,null,2)+'\n');
console.log({version:report[0].version,directlyUsable:report.filter(r=>r.ready).length,total:report.length,baseline});
