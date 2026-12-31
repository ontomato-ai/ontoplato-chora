import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {exercise,fixture} from '../evaluation/geo-harness.mjs';

export async function verifyAnalysis({directory,version,connect}){
 const roads=[['E','H',160],['H','B',180],['E','F',175]].map(([start,end,seconds],i)=>({
   id:'road'+i,start,end,seconds,geometry:{type:'LineString',coordinates:[
     i===1?[116.48,40]:[116.47,40],[[116.48,40],[116.49,40],[116.47,40.01]][i]]}
 }));
 const fields={id:'varchar',start:'varchar',end:'varchar',seconds:'double',geometry:'geometry'};
 const table={className:'roads',classDesc:'模拟路网',rows:roads,
   attrs:Object.entries(fields).map(([name,type])=>({name,type,attrDesc:name,primaryKey:name==='id'}))};
 const endpoint=fixture([table]);
 const question='模拟路网从 E 出发 300 秒等时可达路段，仅预览';
 const query={op:'isochrone',from:'roads',start:'E',seconds:300,bidirectional:false,
   startField:'start',endField:'end',secondsField:'seconds'};
 const create={title:'模拟路网底图',sources:['roads'],app:{},layers:[{source:'roads',type:'Line',name:'道路'}],nodes:[]};
 async function generate(run){
   const base=await run(question,'create',create);
   const result=await run(question,'analyze',base.definition,query);
   assert.notEqual(result.path,base.path);
   assert.equal(result.count,3);
   return {base,result};
 }
 await exercise(directory,endpoint,async({run})=>{
   const {result}=await generate(run);
   assert(result.editorUnavailable&&!result.present&&result.delivery.includes(result.path));
 },{editor:true,editorVersion:'2.6.1'});
 await exercise(directory,endpoint,async({run,read,snapshot})=>{
   const {base,result}=await generate(run);
   assert(result.present,result.delivery+' '+result.warnings.join());
   assert.notEqual(result.present.target,base.present.target);
   for(const item of [base,result]){
     assert.equal(item.preview.mode,'link');
     assert.equal(item.preview.card,'**'+item.title+'**\n\n[打开地图 ↗]('+item.present.target+')');
     assert(item.delivery.endsWith(item.preview.card));
     assert(!item.delivery.includes('调用 present'));
   }
   assert.equal(result.title,'模拟路网 · 300 秒可达分析');
   assert.equal((await snapshot(result)).analysisRecipe.query.seconds,300);
   const {page,writes,go,errors}=await connect(endpoint,result,read);
   const button=name=>page.getByRole('button',{name,exact:true});
   const click=name=>button(name).click();
   const text=value=>page.getByText(value,{exact:true}).waitFor();
   const ready=()=>text('可达节点 3 · 完整路段 2 · 部分可达 1');
   try{
     await ready();
     await page.locator('.maplibregl-canvas').first().waitFor();
     await page.screenshot({path:join(directory,'analysis-result.png')});
     if(process.argv.includes('--download')){
       await click('更多操作');await click('原始地图预览');
       const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('link',{name:'下载 HTML'}).click()]);
       assert.equal(download.suggestedFilename(),result.title+'.html');
       assert.equal(await readFile(await download.path(),'utf8'),await read(result.path));
       await click('关闭预览');
     }
     await click('查看原始底图');await text('模拟路网底图');
     await click('返回分析结果');await ready();
     assert.equal(writes.length,0);
     await click('编辑地图');
     await page.getByLabel('地图标题').fill('配送路网 · 等时分析');
     await page.getByLabel('地图标题').press('Tab');
     await click('完成编辑');
     await click('保存应用');await click('确认保存');
     await page.getByRole('heading',{name:'数字孪生应用'}).waitFor();
     const link=await page.getByRole('link',{name:/打开应用/}).getAttribute('href');
     assert.equal(writes.length,2);
     await go(link);await ready();await text('配送路网 · 等时分析');
     roads[1].seconds=100;
     await click('刷新数据');await text('可达节点 4 · 完整路段 3 · 部分可达 0');
     await page.reload();await text('可达节点 4 · 完整路段 3 · 部分可达 0');
     await page.setViewportSize({width:390,height:844});
     await page.screenshot({path:join(directory,'analysis-app-mobile.png')});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     table.deny=true;
     await click('刷新数据');
     await page.getByRole('alert').waitFor();
     assert.equal(await page.locator('.maplibregl-canvas').count(),0);
     assert.equal(writes.length,2);assert.deepEqual(errors,[]);
   }catch(e){console.error((await page.locator('body').innerText()).slice(0,450),errors.slice(-2));throw e}
 },{editor:true,editorVersion:version});
}

export async function verifyRoadSample({directory,version,connect},folder){
 const [samples,fields,reference]=await Promise.all(['samples','fields','reference'].map(async file=>
   JSON.parse(await readFile(join(folder,file+'.json'),'utf8'))));
 const key='geo_demo_road',rows=samples[key],[classDesc,,labels]=fields[key];
 const attrs=Object.entries({id:['编号','varchar'],...labels}).map(([name,[attrDesc,type]])=>({name,attrDesc,type,primaryKey:name==='id'}));
 const endpoint=fixture([{className:key,classDesc,rows,attrs}]);
 const question='模拟配送路网，从 E 出发，300 秒等时可达路段，只预览';
 const query={op:'isochrone',from:key,start:'E',seconds:300,bidirectional:true,
   startField:'start_node',endField:'end_node',secondsField:'travel_s'};
 await exercise(directory,endpoint,async({run,read,snapshot})=>{
   const base=await run(question,'create',{title:'望京模拟路网底图',sources:[key],app:{},
     layers:[{source:key,type:'Line',name:'模拟道路'}],nodes:[]});
   const result=await run(question,'analyze',base.definition,query);
   assert(result.present,result.delivery);
   const plan=await snapshot(result),segments=plan.datasets.result.rows;
   assert.equal(segments.length,reference.segments);
   const nodes=await run(question,'calc',base.definition,query);
   assert.deepEqual(nodes.nodes,reference.reachable);
   assert.equal(result.title,'望京模拟路网 · 300 秒可达分析');
   const {page,writes,errors}=await connect(endpoint,result,read);
   const complete=segments.filter(r=>r.fraction===1).length;
   const caption='可达节点 '+nodes.nodes.length+' · 完整路段 '+complete+' · 部分可达 '+(segments.length-complete);
   await page.getByText(caption,{exact:true}).click();
   await page.getByRole('heading',{name:result.title}).waitFor();
   await page.locator('.maplibregl-canvas').first().waitFor();
   await page.getByText('完整可达',{exact:true}).first().waitFor();
   await page.screenshot({path:join(directory,'road-result.png'),fullPage:true});
   await page.getByRole('button',{name:'查看原始底图'}).click();
   await page.getByRole('heading',{name:'望京模拟路网底图'}).waitFor();
   await page.getByRole('dialog').locator('.maplibregl-canvas').waitFor();
   await page.screenshot({path:join(directory,'road-base.png')});
   await page.getByRole('button',{name:'返回分析结果'}).click();
   await page.getByRole('button',{name:'刷新本体数据'}).click();
   await page.getByText(/^本体数据 ·/).waitFor();
   await page.getByText(caption,{exact:true}).waitFor();
   assert.equal(writes.length,0);assert.deepEqual(errors,[]);
   const html=join(directory,result.title+'.html');
   await writeFile(html,await read(result.path));
   const file=await page.context().browser().newPage();
   try{
     await file.route(/^https?:/,route=>route.abort());
     await file.goto(pathToFileURL(html).href);
     assert.equal(await file.title(),result.title);
     await file.locator('.maplibregl-canvas').first().waitFor({timeout:8000});
     await file.getByText('部分可达',{exact:true}).first().waitFor({timeout:8000});
   }finally{await file.close()}
   console.log({version,title:result.title,caption,rows:rows.length,nodes:nodes.nodes,writes:writes.length});
 },{editor:true,editorVersion:version});
}
