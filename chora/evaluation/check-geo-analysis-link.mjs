// Usage: node evaluation/check-geo-analysis-link.mjs <skill kit> <road sample folder>
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {exercise,fixture} from './geo-harness.mjs';
const [kit,dir]=process.argv.slice(2);
const [samples,fields,reference]=await Promise.all(['samples','fields','reference'].map(async file=>
 JSON.parse(await readFile(join(dir,file+'.json'),'utf8'))));
const key='geo_demo_road',[classDesc,,labels]=fields[key];
const attrs=Object.entries({id:['编号','varchar'],...labels}).map(([name,[attrDesc,type]])=>({name,attrDesc,type,primaryKey:name==='id'}));
const endpoint=fixture([{className:key,classDesc,rows:samples[key],attrs}]);
const question='模拟配送路网，从 E 出发，300 秒等时可达路段，只预览';
const title='E 出发 300 秒等时可达路段';
const query={op:'isochrone',from:key,start:'E',seconds:300,startField:'start_node',endField:'end_node',
 secondsField:'travel_s',bidirectional:true,cost:'seconds'};
await exercise(kit,endpoint,async({run,snapshot})=>{
 const base=await run(question,'create',{title,sources:[key],app:{},layers:[{type:'Line',source:key,name:'模拟配送路网'}],nodes:[]});
 let first;
 for(const args of [query,{title,...query},{title:'模拟配送范围',...query}]){
   const r=await run(question,'analyze',base.definition,args);
   console.log({title:args.title,mode:r.preview?.mode,count:r.count,limitation:r.limitation});
   assert.equal(r.preview?.mode,'link');
   if(args.title)assert.equal(r.title,args.title);
   assert.equal(r.preview.card,'**'+r.title+'**\n\n[打开地图 ↗]('+r.present.target+')');
   assert.notEqual(r.present.target,base.present.target);
   assert(!r.delivery.includes('.html'));
   const p=await snapshot(r);
   assert.equal(p.title,r.title);
   assert.deepEqual(p.analysisRecipe.query,query);
   assert.equal(p.datasets.result.rows.length,reference.segments);
   first??=p.datasets.result.rows;
   assert.deepEqual(p.datasets.result.rows,first);
 }
 await assert.rejects(run(question,'analyze',base.definition,{...query,title:{}}),/分析标题须为非空文本/);
 const invalid=await run(question,'analyze',base.definition,{...query,title,unknown:true});
 assert(invalid.editorUnavailable&&!invalid.present&&!invalid.preview);
},{editor:true,editorVersion:JSON.parse(await readFile(join(kit,'manifest.json'),'utf8')).version});
