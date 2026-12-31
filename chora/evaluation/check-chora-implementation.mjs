// 使用隔离的命令运行器和本机演示页。浏览器禁止访问外部网络。
import {chromium} from 'playwright';
import {quickMapCheck} from './quick-map-check.mjs';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {exercise,fixture} from './geo-harness.mjs';
import {exportRecipe,operations,suggest} from '../src/analysis/definition.mjs';

const folder=resolve(process.argv[2]),dir=resolve(process.argv[3]??'../artifacts/chora-implementation');
const origin='http://127.0.0.1:'+Number(process.env.CHORA_PORT??4876);
await mkdir(dir,{recursive:true});
const before=JSON.parse(await readFile(new URL('../../docs/verification/chora-tasks-20261214.json',import.meta.url),'utf8'));
const evidence={任务:{},重放:{},异常:[]};
const fields=[['code','varchar','站点编号'],['east','double','经度'],['north','double','纬度'],['weight','double','需求量'],['status','varchar','状态'],['observed','timestamp','记录时间']];
const sites={className:'places',classDesc:'站点',attrs:fields.map(([name,type,attrDesc],i)=>({name,type,attrDesc,primaryKey:i===0})),
 rows:[0,1,2].map(i=>({code:'ABC'[i],east:116.3+i*.001,north:39.9,weight:i+1,status:i===0?'待查':'正常',observed:'2026-01-02T03:04:00Z'}))};
await exercise(folder,fixture([sites]),async({run,snapshot})=>{
 const text=before.任务['P0-02'].问法[0];
 const app=await run(text,'create',{...(await run(text,'discover')).create,title:'站点周边'});
 const plan=await snapshot(app);assert(!Object.hasOwn(plan,'analysis'));
 const file=exportRecipe(plan,[{op:'radius',from:'places',centerId:'A',radius:500},{op:'buffers',from:'@previous',radius:100}]);
 const replay=()=>run(text,'workflow',app.definition,file);
 const first=await replay();assert.deepEqual(first.rows.map(x=>x.id),['A','B','C']);
 sites.rows=sites.rows.slice(0,1);const smaller=await replay();assert.deepEqual(smaller.rows.map(x=>x.id),['A']);
 await assert.rejects(run(text,'workflow',app.definition,{...file,steps:[file.steps[0],{...file.steps[1],radius:0}]}),/第 2 步/);
 sites.deny=true;await assert.rejects(replay(),/403/);
 evidence.重放={首次:first.trace,收窄:smaller.trace,拒读:403,非法半径:'第 2 步'};
});
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1360,height:900},locale:'zh-CN',reducedMotion:'reduce'});
page.setDefaultTimeout(12000);
page.on('pageerror',e=>evidence.异常.push(e.message.slice(0,140)));
await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
const dialog=page.locator('.sa-window'),data=dialog.locator('.sa-data');
const label=name=>dialog.getByLabel(name,{exact:true});
const click=name=>dialog.getByRole('button',{name,exact:true}).click();
const choose=(name,value)=>label(name).selectOption({label:value});
const fill=(name,value)=>label(name).fill(String(value));
const input=source=>choose('输入来源',source);
const param=radius=>fill('半径（米）',radius);
async function op(key,from){await choose('分析操作',operations[key]);if(from)await input(from)}
const count=n=>dialog.locator('.sa-data[data-count="'+n+'"]').waitFor();
const names=()=>data.locator('tr[data-id]').evaluateAll(rows=>rows.map(r=>r.dataset.id));
const summary=()=>data.locator('header strong').innerText();
const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
const shot=async name=>{await frame();await page.screenshot({path:join(dir,name+'.png')})};
const upload=async(name,obj)=>label(name).setInputFiles({name:'配置.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
const loadRaster=()=>upload('导入数值栅格',{crs:'EPSG:4326',bounds:[-.001,-.001,.009,.004],bands:[{name:'温度',unit:'℃',nodata:-99,values:[[18,25,26],[28,-99,31]]}]});
const loadMap=()=>upload('导入地图配置',{config:{visState:{layers:[{type:'point',config:{dataId:'places',label:'位置',color:[25,125,87],visConfig:{radius:9,opacity:.8}}}]}}});
const saved=new Map();
const visibleRows=()=>data.locator('tbody tr').allInnerTexts();
async function capture(id,result){
 const button=dialog.getByRole('button',{name:'导出分析配置',exact:true});
 if(['P0-08','P0-09'].includes(id)){
   assert(await button.isDisabled());result.重开='临时点选或绘制，导出已禁用';return;
 }
 const downloading=page.waitForEvent('download');await button.click();
 const config=JSON.parse(await readFile(await (await downloading).path(),'utf8'));
 assert.deepEqual(Object.keys(config).sort(),['bindings','steps','version']);
 assert(!/"(rows|datasets|features|coordinates|points|ring|position|filters|raster|map)":/.test(JSON.stringify(config)));
 saved.set(id,{config,firstPage:await visibleRows()});
}
async function replayAll(){
 assert.equal(saved.size,28);await page.reload();await show();
 for(const [id,{config,firstPage}] of saved){
   const result=evidence.任务[id];
   await click('重置');await data.locator('[role=alert]').waitFor();
   await upload('导入分析配置',config);await dialog.getByText(/已导入，请核对/).waitFor();
   if(id==='P0-12'){
     await count(6);assert.deepEqual(await names(),['A','B','C','D','E','F']);
     result.重开='临时筛选未保存，重算恢复六个站点';continue;
   }
   if(id==='P2-03'||id==='P2-07'){
     await data.getByText(/请导入/).waitFor();assert.deepEqual(await names(),[]);
     if(id==='P2-03')await loadRaster();else await loadMap();
   }
   if(/^P1-0[1-4]$/.test(id)){
     await data.locator('header').waitFor();assert.equal(await summary(),result.初始);await click('放大');
   }
   if(id==='P2-01'){
     await data.getByText(/超过 10000/).waitFor();for(let i=0;i<3;i++)await click('放大');
   }
   await count(result.行数);assert.equal(await data.getAttribute('data-op'),result.操作);
   assert.deepEqual(await visibleRows(),firstPage,id+' 重开后的首屏明细');
   if(id!=='P2-03')assert.equal((await summary()).split(' · 服务耗时')[0],result.摘要.split(' · 服务耗时')[0]);
   else assert.match(await summary(),/点选栅格/);
   assert.equal(await dialog.locator('.sa-chart [role=alert]').count(),0);
   result.重开=(id==='P2-03'||id==='P2-07'?'重选文件后':/^P1-0[1-4]$/.test(id)||id==='P2-01'?'恢复相同视野后':'')+'行数及首屏明细一致';
   console.log(id,'重放成功');
 }
}
// 问句来自原有回放集。按任务验收操作类型，独立检查浏览器建议，不把建议计作自动出图。
async function verifySuggestions(){
 const expected={
   P0:['style','radius','nearestEach','buffers','regions','coverage','blindSpots','distance','area','style','style',/框选范围/],
   P1:['clusterTile','heatTile','h3Tile','quadTile','clusters','hotspots','route','tour','isochrone','sites'],
   P2:['query','boundary','raster','hierarchy',['transform','concave'],'aggregate','importMap',/追加步骤/]
 };
 let actions=0,guides=0;
 for(const [id,task] of Object.entries(before.任务)){
   const [priority,index]=id.split('-'),target=expected[priority][Number(index)-1];
   const checked=[];
   for(const [i,question] of task.问法.entries()){
     await click('重置');await fill('描述需求',question);await click('识别操作');
     const choice=Array.isArray(target)?target[i]:target;
     const notice=await dialog.locator('.sa-side [role=status]').innerText();
     if(choice instanceof RegExp){assert.match(notice,choice);guides++;checked.push(notice)}
     else{
       assert.match(notice,/已建议操作/);assert.equal(await data.getAttribute('data-op'),choice,id+' '+question);
       checked.push(operations[choice]);actions++;
     }
   }
   evidence.任务[id].页面问法核对=checked;
 }
 assert.equal(actions,56);assert.equal(guides,4);
 console.log('60 句页面实测通过，操作建议',actions,'路径引导',guides);
}
async function record(id,extra={}){
 const result={...extra};
 if(id!=='P0-12'){
   await data.locator('header').waitFor();result.操作=await data.getAttribute('data-op');result.摘要=await summary();
   result.行数=Number(await data.getAttribute('data-count'));result.首行=await data.locator('tbody tr').first().innerText();
   assert(result.行数>0);assert.equal(await dialog.locator('.sa-chart [role=alert]').count(),0);
 }
 await capture(id,result);
 result.问法建议=before.任务[id].问法.map(text=>{try{return suggest(text)}catch(e){return e.message}});
 evidence.任务[id]=result;console.log(id,result.摘要??result.联合筛选);
}
async function network(key){
 await op(key,'有向路网');await choose('起点字段','a');await choose('终点字段','b');await choose('耗时字段（秒）','seconds');
 await choose('通行方向','按路段方向');await choose('起点','A');if(key!=='isochrone')await choose('路线权重','最短距离');
}
async function show(){await page.getByRole('button',{name:'高级分析',exact:true}).click();await dialog.locator('[data-ready=true]').waitFor();await frame()}
try{
 await page.goto(origin+'/analysis.html');await page.locator('.mx-canvas [data-ready=true]').waitFor();await quickMapCheck(page);await show();
 await fill('描述需求','查询站点附近 150 米');await click('识别操作');assert.equal(await label('半径（米）').inputValue(),'150');
 const canvas=dialog.locator('.sa-map');const b=await canvas.boundingBox();
 // 定位范围使用 38 像素内边距，合成点 B 位于经度跨度的 1/8 处。
 const scale=Math.min((b.width-76)/8,(b.height-76)/3);
 await page.mouse.click(b.x+b.width/2-scale*3,b.y+b.height/2+scale*1.5);
 await count(3);assert.deepEqual(await names(),['B','A','C']);await shot('radius');
 const range=150/111.195,px=Math.min((b.width-76)/(7+range),(b.height-76)/(3+range));
 await page.mouse.click(b.x+b.width/2+px*(2-(9-range)/2),b.y+b.height/2+px*(3-range)/2);
 await count(2);assert.deepEqual(await names(),['C','B']);await param(90);await count(1);await label('排除中心对象').check();await count(0);
 await param(150);await count(1);assert.deepEqual(await names(),['B']);await record('P0-02',{地图点击:['B','C'],结果数:[3,2,1,0,1]});
 await click('重置');await op('nearest');await choose('中心对象','B');await count(2);assert.deepEqual(await names(),['A','C']);
 await op('nearestEach');await count(6);assert.match(await data.innerText(),/A、C/);await record('P0-03',{单点并列:['A','C']});
 await op('buffers');await param(100);await count(6);const area=await summary();await param(200);await count(6);assert.notEqual(await summary(),area);await record('P0-04',{调整前:area});
 await op('regions');await choose('分区面来源','分区边界');await count(3);await record('P0-05');
 for(const key of ['coverage','blindSpots']){
   await op(key,'分区边界');await choose('基准区域','西一');await choose('覆盖面或点来源','覆盖面');await count(1);
   const partial=await summary();await choose('覆盖面或点来源','分区边界');await count(1);
   if(key==='blindSpots')assert.match(await summary(),/无盲区/);
   await record(key==='coverage'?'P0-06':'P0-07',{部分覆盖:partial});
 }
 await op('distance','站点');await canvas.click({position:{x:200,y:170}});await canvas.click({position:{x:400,y:170}});await count(1);
 assert.match(await summary(),/直线距离/);await record('P0-08');await click('重新测距');assert.match(await data.innerText(),/依次点选/);
 await op('area','分区边界');await count(3);await click('矩形');const rect=await dialog.locator('.rectangle-input').boundingBox();
 await page.mouse.move(rect.x+80,rect.y+60);await page.mouse.down();await page.mouse.move(rect.x+320,rect.y+210,{steps:5});await page.mouse.up();
 await count(1);assert.match(await summary(),/圈选面积/);await record('P0-09');await click('清除范围');await count(3);
 await op('style','站点');await choose('主标签','name');await choose('副标签','group');await choose('分类字段','group');await count(6);
 assert.match(await data.innerText(),/西站/);await click('放大');await click('缩小');await click('A');await dialog.locator('tr[aria-selected=true]').waitFor();await record('P0-01');
 await choose('设色方式','数值分段');await choose('度量字段','level');await fill('分段阈值','2,2');await label('分段阈值').press('Tab');assert.match(await data.innerText(),/递增/);
 await fill('分段阈值','2,5');await label('分段阈值').press('Tab');await count(6);await choose('点图标','菱形');await label('按度量缩放大小').check();
 assert.match(await data.innerText(),/缺失值/);await record('P0-11',{图例:await data.locator('.sa-legend').innerText()});await shot('legend');
 await choose('设色方式','连续渐变');await count(6);await record('P0-10',{重复阈值:'已拒绝'});
 await click('关闭');const date=page.locator('input[type=date]').first();await date.fill('2026-01-02');await date.press('Tab');
 await page.getByRole('button',{name:'乙',exact:true}).click();await page.locator('[data-widget=list][data-count="3"]').waitFor();
 await show();await op('nearestEach');await count(3);assert.deepEqual(await names(),['B','D','F']);await record('P0-12',{联合筛选:await names()});
 await click('关闭');await page.getByRole('button',{name:'重置筛选'}).click();await show();
 await op('clusters');await param(120);await fill('最少点数（含自身）',3);await count(6);const cluster=await summary();await param(50);assert.match(await summary(),/噪声 6/);await record('P1-05',{调整前:cluster});
 await op('hotspots');await param(250);await choose('度量字段','demand');await count(6);await record('P1-06');
 await network('route');await choose('终点','C');await count(1);const short=await summary();await choose('路线权重','最短耗时');assert.match(await summary(),/4 秒/);await record('P1-07',{最短:short});await shot('route');
 await network('tour');await label('途经节点').selectOption([{label:'B'},{label:'C'}]);await count(1);await label('返回起点').check();assert.match(await data.innerText(),/通行方向/);
 await choose('通行方向','允许双向');await count(1);assert.match(await summary(),/A → B → C → A/);await record('P1-08');
 await network('isochrone');await fill('时间上限（秒）',3);await count(3);assert.match(await data.innerText(),/30.00%/);await record('P1-09');
 await op('sites','站点');await choose('候选点来源','站点');await param(120);await fill('选址上限',2);await choose('度量字段','demand');await count(2);await record('P1-10');
 await op('boundary','分区边界');await choose('区域编号字段','region');await choose('边界主键','西区');await choose('版本字段','version');await choose('指定版本','2');await count(1);assert.deepEqual(await names(),['西二']);await record('P2-02');
 await op('hierarchy','站点');await choose('网格','H3');await fill('分辨率',10);await choose('层级操作','向下一级');await record('P2-04',{下钻:await summary()});
 await choose('网格','Quadbin');await choose('层级操作','本格与一阶邻格');assert.match(await summary(),/去重 6/);
 await op('simplify','分区边界');await fill('Web Mercator 容差（米）',5);await count(3);const reduced=await data.locator('tbody tr').first().innerText();
 await op('transform','站点');await count(6);assert.match(await data.innerText(),/3857/);await op('concave');await fill('三角网最大边长（米）',400);await count(1);await record('P2-05',{简化:reduced,转换:'EPSG:3857'});
 await op('raster');await loadRaster();
 await choose('波段','温度');await count(6);await frame();await canvas.click({position:{x:b.width/2,y:b.height*.32}});assert.match(await summary(),/25 ℃/);await record('P2-03');await shot('raster');
 await op('importMap','站点');await loadMap();
 await choose('预览图层','位置');await count(6);assert.match(await dialog.innerText(),/visConfig.opacity/);await record('P2-07');
 await op('filter');await choose('筛选字段','group');await choose('等于','甲');await count(3);await click('追加步骤');await op('buffers');await param(100);await count(3);
 const download=page.waitForEvent('download');await click('导出分析配置');const file=JSON.parse(await readFile(await (await download).path(),'utf8'));
 assert.equal(file.steps.length,2);assert.deepEqual(Object.keys(file).sort(),['bindings','steps','version']);assert(!JSON.stringify(file).includes('rows'));
 await page.reload();await show();await upload('导入分析配置',{...file,rows:[]});await data.getByText(/导入失败/).waitFor();
 await upload('导入分析配置',file);await count(3);assert.deepEqual(await names(),['A','C','E']);await record('P2-08',{配置:file});await shot('workflow');
 await page.setViewportSize({width:390,height:850});await frame();assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));await shot('narrow');
 await page.setViewportSize({width:1360,height:900});await click('重置');await frame();
 for(const [i,key] of ['clusterTile','heatTile','h3Tile','quadTile'].entries()){
   await op(key);await data.locator('header').waitFor();const previous=await summary();assert.match(previous,/100000 条/);
   await click('放大');await page.waitForFunction(old=>{const current=document.querySelector('.sa-data header strong')?.innerText;return !!current&&current!==old},previous);
   await record('P1-0'+(i+1),{初始:previous});if(key==='h3Tile')await shot('tiles');
 }
 await op('aggregate');await count(2);assert.match(await summary(),/100000 条/);await choose('分类','甲');await count(1);assert.match(await summary(),/50000 条/);await record('P2-06');
 await op('query');await data.getByText(/超过 10000/).waitFor();for(let i=0;i<3;i++)await click('放大');await data.locator('header').waitFor();await choose('分类','乙');
 await data.locator('tbody tr').first().waitFor();assert.match(await data.locator('tbody tr').first().innerText(),/乙/);await record('P2-01');
 const denied=await fetch(origin+'/chora-analysis/sample/query?bbox=-1,-1,1,1',{headers:{'sec-fetch-site':'cross-site'}});assert.equal(denied.status,403);
 await replayAll();await verifySuggestions();console.log('已检查 28 份独立配置与 2 项临时操作');
 evidence.浏览器=browser.version();
 assert.deepEqual(Object.keys(evidence.任务).sort(),Object.keys(before.任务).sort());assert.deepEqual(evidence.异常,[]);
 console.log('已核对 30 项，页面异常为零');
}finally{
 await shot('last');console.log('当前面板', (await data.innerText({timeout:1000}).catch(()=>'' )).slice(0,150),evidence.异常.slice(0,2));
 await writeFile(join(dir,'browser.json'),JSON.stringify(evidence,null,2));await browser.close();
}
