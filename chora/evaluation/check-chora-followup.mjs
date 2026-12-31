// 在隔离构建目录执行。仅启动回环地址服务，只读本脚本创建的临时点文件。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,rename,unlink,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';
import {operations,exportRecipe} from '../src/analysis/definition.mjs';
import {queryBoundView,tileOps} from '../src/analysis/tiles.mjs';
import {compose} from '../geo-agent/compose.mjs';
import {cases,loaded,bindings,readings} from './composition-v4.mjs';

const dir=resolve(process.argv[2]??'../artifacts/chora-followup');
await mkdir(dir,{recursive:true});
const scratch=await mkdtemp(join(tmpdir(),'chora-followup-')),file=join(scratch,'points.json');
const points=Array.from({length:1101},(_,i)=>({id:'站'+i,objectId:i%120,group:i%2?'北站':'南站',lon:(i%41-20)*.002,lat:(i%37-18)*.002,value:i%10}));
const from='station-test';
async function replace(rows,id=from){
  await writeFile(file+'.next',JSON.stringify({version:'chora-points-v1',id,rows}));await rename(file+'.next',file);
}
await replace(points);
const server=spawn(process.execPath,['serve.mjs'],{env:{PATH:process.env.PATH,CHORA_PORT:'0',CHORA_ANALYSIS_FILE:file},stdio:['ignore','pipe','inherit']});
const report={任务:{},异常:[]};
let browser,origin;
const request=(path,options)=>fetch(origin+path,options);
const query=(op,zoom=10,group,read=request)=>queryBoundView({from,op,group},from,[-.06,-.06,.06,.06],zoom,AbortSignal.timeout(15000),read);
async function service(){
  const path='/chora-analysis/source';
  const info=await (await request(path)).json();assert.equal(info.id,from);assert.deepEqual(Object.keys(info).sort(),['bounds','groups','id']);
  for(const headers of [{origin:'null'},{'sec-fetch-site':'cross-site'}])assert.equal((await request(path,{headers})).status,403);
  assert.equal((await request(path,{method:'POST'})).status,405);
  assert.equal((await request('/chora-analysis/sample/query?bbox=-1,-1,1,1')).status,403);
  const offsets=[];
  const detail=await query('query',10,undefined,(path,opts)=>{offsets.push(new URL(path,origin).searchParams.get('offset'));return request(path,opts)});
  assert.deepEqual(offsets,['0','500','1000']);assert.deepEqual(detail.rows.map(r=>r.id),points.map(r=>r.id));
  report.任务['P2-01']={分页起点:offsets,明细:detail.count};
  const expected=points.reduce((n,r)=>n+r.value,0);
  for(const [i,op] of tileOps.entries()){
    const low=await query(op,6),high=await query(op,12),subset=await query(op,12,'北站');
    for(const x of [low,high]){assert.equal(x.count,points.length);assert.equal(x.weight,expected)}
    assert(high.resolution>low.resolution);assert(high.rows.length>low.rows.length);assert.equal(subset.count,550);
    assert.equal(subset.weight,points.filter(r=>r.group==='北站').reduce((n,r)=>n+r.value,0));
    report.任务['P1-0'+(i+1)]={操作:op,分辨率:[low.resolution,high.resolution],结果数:[low.rows.length,high.rows.length],计数:high.count,权重和:high.weight,筛选后:subset.count};
  }
  for(const op of ['query',...tileOps]){
    let first;
    await assert.rejects(query(op,10,undefined,async(path,opts)=>{
      if(first){await first;return request(path,opts)}
      first=request(path,opts).then(async response=>{
        await response.clone().arrayBuffer();await replace(points.map(p=>({...p,value:p.value+1})));
        return response;
      });
      return first;
    }),/修订已变化/);
    await replace(points);
  }
  report.混合修订拒绝=['query',...tileOps];
  const nullable=points.map((r,i)=>({...r,value:i%2===1||i===0?null:r.value}));
  await replace(nullable);
  const grouped=await query('aggregate');
  const total=nullable.reduce((n,r)=>n+(r.value??0),0);
  assert.deepEqual(grouped.rows,[{id:'南站',count:551,distinct:60,missing:1,weight:total},{id:'北站',count:550,distinct:60,missing:550,weight:null}]);
  assert.deepEqual((await query('aggregate',10,'北站')).rows,[grouped.rows[1]]);
  await assert.rejects(query('heatTile'),/400/);
  report.任务['P2-06']={摘要:grouped.summary,分组:grouped.rows};
  await replace([]);assert.equal((await query('query')).count,0);
  await replace([points[0],points[0]]);assert.equal((await request(path)).status,403);
  await replace(points);
}
async function editor(page){
  await page.goto(origin+'/editor.html?source=ontology');await page.locator('#save-map:visible').waitFor();
  await page.evaluate(()=>{
    window.addEventListener('message',e=>{if(e.data.kind==='editor-save')window.exported=e.data.config});
    window.postMessage({kind:'load-map',rows:[{id:'p',name:'测试',longitude:116,latitude:40,status:'正常'}],type:'站点'},location.origin);
  });
  await page.locator('#save-map').click();await page.waitForFunction(()=>window.exported);
  return page.evaluate(()=>JSON.parse(window.exported));
}
function controls(page){
  const dialog=page.locator('.sa-window'),data=dialog.locator('.sa-data');
  const label=name=>dialog.getByLabel(name,{exact:true});
  const choose=(name,value)=>label(name).selectOption({label:value});
  const click=name=>dialog.getByRole('button',{name,exact:true}).click();
  const op=key=>choose('分析操作',operations[key]);
  const count=n=>dialog.locator('.sa-data[data-count="'+n+'"]').waitFor();
  const upload=(name,obj)=>label(name).setInputFiles({name:'配置.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
  const show=async()=>{await page.getByRole('button',{name:'高级分析',exact:true}).click();await dialog.locator('[data-ready=true]').waitFor()};
  const frame=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const names=()=>data.locator('tr[data-id]').evaluateAll(rows=>rows.map(r=>r.dataset.id));
  return {dialog,data,label,choose,click,op,count,upload,show,frame,names};
}
async function workbench(page){
  const {dialog,data,show,upload,names,count,click}=controls(page);
  const plan=compose(cases.map,loaded,bindings);
  const config=exportRecipe(loaded,[{op:'radius',from:'sites',centerId:'S01',radius:5000},{op:'buffers',from:'@previous',radius:100}]);
  const code=['<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8">',
    '<script type="importmap">{"imports":{"vue":"/vue.js","@ontomato/sdk/panel":"/ports.mjs"}}</script>',
    '<div id="app"></div><script type="module">',
    'import {createApp} from "vue";import {ChoraMap} from "/multi.mjs";',
    'window.member={projection:{config:{definition:'+JSON.stringify(JSON.stringify(plan))+'},editable:false},',
    'data:{read:async id=>{const r=await fetch("/fixture/"+id);return r.json()}}};',
    'const app=createApp(ChoraMap);app.provide("choraPreviewMapStyle",{version:8,sources:{},layers:[{id:"land",type:"background",paint:{"background-color":"#eee"}}]});app.mount("#app");</script></html>'].join('\n');
  const files={'/multi.mjs':'package/dist/multi.mjs','/chora-react.mjs':'package/dist/chora-react.mjs','/vue.js':'node_modules/vue/dist/vue.esm-browser.prod.js'};
  const reads=[];let limit=3;
  await page.route(origin+'/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==='/fixture/app')return route.fulfill({contentType:'text/html',body:code});
    if(path==='/ports.mjs')return route.fulfill({contentType:'text/javascript',body:'export const useMember=()=>window.member;'});
    if(Object.hasOwn(files,path))return route.fulfill({contentType:'text/javascript',body:await readFile(files[path])});
    if(path==='/fixture/sites'){
      reads.push(limit);
      if(limit===403)return route.fulfill({status:403,json:{status:'error'}});
      const rows=readings.slice(0,limit).map(fields=>({primaryKey:fields.id,fields}));
      return route.fulfill({json:{status:'ready',value:{rows,total:rows.length}}});
    }
    if(path.endsWith('.css'))return route.fulfill({contentType:'text/css',body:await readFile('public/libre.css')});
    return route.abort();
  });
  await page.goto(origin+'/fixture/app');await page.locator('.mx-canvas [data-ready=true]').waitFor();await show();
  const replay=async()=>{await upload('导入分析配置',config)};
  await replay();await count(3);assert.deepEqual(await names(),['S01','S02','S03']);
  limit=1;await replay();await count(1);assert.deepEqual(await names(),['S01']);
  limit=403;await replay();await data.getByText(/第 1 步.*权限/).waitFor();assert.deepEqual(await names(),[]);
  assert(await dialog.getByRole('button',{name:'导出分析配置'}).isDisabled());
  limit=3;await replay();await count(3);assert.deepEqual(await names(),['S01','S02','S03']);
  await upload('导入分析配置',{...config,steps:[config.steps[0],{...config.steps[1],radius:0}]});
  await data.getByText(/第 2 步.*缓冲区/).waitFor();assert.deepEqual(await names(),[]);
  await click('关闭');assert.deepEqual(reads,[3,3,1,403,3,3]);
  const original=await page.evaluate(()=>JSON.parse(window.member.projection.config.definition));assert.deepEqual(original,plan);
  assert(!Object.hasOwn(original,'analysis')&&!Object.hasOwn(original,'datasets'));
  report.任务['P0-02']={范围:'隔离宿主，打包组件及独立配置',重读:reads.slice(1,5),恢复后主键:['S01','S02','S03']};
  report.任务['P2-08']={步骤数:config.steps.length,拒读清空:true,恢复后可重试:true,错误步骤:[1,2],地图声明未变化:true};
}
async function demo(page,saved){
  const {dialog,data,label,choose,click,op,count,upload,show,frame,names}=controls(page);
  await page.goto(origin+'/analysis.html');await page.locator('.mx-canvas [data-ready=true]').waitFor();await show();
  const summary=()=>data.locator('header strong').innerText();
  for(const [i,key] of tileOps.entries()){
    await op(key);await data.locator('header').waitFor();const start=await summary();assert.match(start,/1101 条/);
    await choose('分类','北站');await data.getByText(/550 条/).first().waitFor();const filtered=await summary();
    await click('放大');await page.waitForFunction(old=>{const s=document.querySelector('.sa-data header strong')?.innerText;return s&&s!==old},filtered);
    const evidence=report.任务['P1-0'+(i+1)];evidence.浏览器=[start,filtered,await summary()];
    await replace(points.slice(0,4));await click('重新查询');await data.getByText(/· 2 条 ·/).waitFor();
    await unlink(file);await click('重新查询');await data.getByText(/没有读取权限/).waitFor();assert.deepEqual(await names(),[]);
    await replace(points);await click('重新查询');await data.locator('header').waitFor();evidence.收窄与撤回='2 条、拒读清空、恢复后重试';
  }
  await op('aggregate');await count(2);assert.match(await summary(),/1101 条/);
  await choose('分类','北站');await count(1);assert.match(await summary(),/550 条/);
  await replace(points.slice(0,4));await click('重新查询');await data.getByText(/· 2 条 ·/).waitFor();
  await unlink(file);await click('重新查询');await data.getByText(/没有读取权限/).waitFor();assert.deepEqual(await names(),[]);
  await replace(points);await click('重新查询');await data.getByText(/550 条/).first().waitFor();
  report.任务['P2-06'].收窄与撤回='2 条、拒读清空、恢复至 550 条';
  await op('query');await count(1101);await click('下一页');assert.equal((await names())[0],'站50');
  // 延迟一次真实查询的响应，确认取消不会让迟到的数据恢复旧表格。
  const held=Promise.withResolvers(),release=Promise.withResolvers(),done=Promise.withResolvers();
  const deadline=AbortSignal.timeout(12000);
  const bounded=promise=>Promise.race([promise,once(deadline,'abort').then(()=>deadline.throwIfAborted())]);
  await page.route(origin+'/chora-analysis/'+from+'/query?**',async route=>{
    const response=await route.fetch();held.resolve(response.status());await release.promise;
    await route.fulfill({response});done.resolve();
  },{times:1});
  await click('重新查询');try{
    assert.equal(await bounded(held.promise),200);
    await click('取消查询');await data.getByText('已取消本次查询').waitFor();assert.deepEqual(await names(),[]);
    await choose('分类','北站');await count(550);
  }finally{release.resolve()}
  await bounded(done.promise);await frame();assert.equal(await data.getAttribute('data-count'),'550');
  assert.equal((await names())[0],'站1');await choose('分类','全部分类');await count(1101);
  report.任务['P2-01'].取消='取消已发出的全量查询，筛选后 550 条，旧响应返回未覆盖';
  const save=page.waitForEvent('download');await click('导出分析配置');const recipe=JSON.parse(await readFile(await (await save).path(),'utf8'));
  assert.deepEqual(recipe,{version:'chora-analysis-v1',steps:[{op:'query',from}],bindings:[]});
  await replace(points.slice(0,2));await upload('导入分析配置',recipe);await count(2);assert.deepEqual(await names(),['站0','站1']);
  await replace(points,'different');await click('重新查询');await data.getByText(/没有读取权限/).waitFor();assert.deepEqual(await names(),[]);
  await page.reload();await show();await upload('导入分析配置',recipe);await data.getByText(/来源已变化/).waitFor();assert.deepEqual(await names(),[]);
  await replace(points);await page.reload();await show();await upload('导入分析配置',recipe);await count(1101);
  report.任务['P2-01'].重放='1101 条、2 条、不同来源拒读、恢复 1101 条';
  await op('importMap');await upload('导入地图配置',saved);const layer=saved.config.visState.layers[0];
  await choose('预览图层',layer.config.label);await count(6);assert.match(await dialog.innerText(),/#fba851.*14/);
  await upload('导入地图配置',{keplerMapConfig:saved,title:'本机静态地图'});await count(6);assert.match(await dialog.innerText(),/title/);
  const layers=['line','geojson','heatmap'].map(type=>({id:type,type,config:{label:type,dataId:'other',color:[1,2,3]}}));
  await upload('导入地图配置',{keplerMapConfig:{version:'v1',config:{visState:{layers}}}});
  await choose('预览图层','line');await data.getByText(/几何类型不符/).waitFor();await choose('输入来源','有向路网');await count(4);
  await choose('预览图层','geojson');await choose('输入来源','分区边界');await count(3);assert.match(await dialog.innerText(),/暂不转换 heatmap/);
  const unsafe=structuredClone(saved);unsafe.config.visState.editor.features.push({type:'Feature'});
  await upload('导入地图配置',unsafe);await data.getByText(/导入失败/).waitFor();assert.equal(await label('预览图层').locator('option').count(),1);
  report.任务['P2-07']={来源:'项目 Kepler 编辑器原生导出、脱敏 CARTO 结构样例',版本:saved.version,点色:'#fba851',半径:14,点线面:[6,4,3],非空绘制数据:'已拒绝',未转换:'heatmap'};
  await op('raster');await label('导入数值栅格').setInputFiles('evaluation/chora-bands.tif');await choose('波段','温度');await count(6);await frame();
  const map=dialog.locator('.sa-map'),b=await map.boundingBox();const offset=Math.min((b.height-76)/4,(b.width-76)/6);
  const point=sign=>map.click({position:{x:b.width/2,y:b.height/2+sign*offset}});
  await point(-1);assert.match(await summary(),/25 ℃/);await frame();
  await page.screenshot({path:join(dir,'geotiff.png')});await point(1);assert.match(await summary(),/无数据/);
  await choose('波段','高度');assert.match(await summary(),/0 米/);await point(-1);assert.match(await summary(),/102 米/);
  await label('导入数值栅格').setInputFiles({name:'无效.tif',mimeType:'image/tiff',buffer:Buffer.alloc(20)});
  await data.getByText(/导入失败/).waitFor();assert.equal(await label('波段').locator('option').count(),1);assert.deepEqual(await names(),[]);
  report.任务['P2-03']={格式:'双波段 GeoTIFF',点选:['25 ℃','无数据','0 米','102 米'],损坏文件:'已拒绝并清空旧波段'};
}
try{
  origin=String((await once(server.stdout,'data',{signal:AbortSignal.timeout(12000)}))[0]).trim();
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);await service();console.log('文件服务核对通过');
  browser=await chromium.launch({channel:process.env.CHORA_BROWSER??'chrome',args:['--enable-unsafe-swiftshader']});report.浏览器=browser.version();
  const context=await browser.newContext({viewport:{width:1360,height:900},locale:'zh-CN',reducedMotion:'reduce'});
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  context.on('page',p=>p.on('pageerror',e=>report.异常.push(e.name+' '+e.message.slice(0,80))));context.setDefaultTimeout(12000);
  const app=await context.newPage();await workbench(app);await app.close();console.log('独立配置重读通过');
  const page=await context.newPage();const saved=await editor(page);await demo(page,saved);
  assert.deepEqual(report.异常,[]);assert.equal(Object.keys(report.任务).length,10);
  console.log('十项专项实测通过');await writeFile(join(dir,'followup.json'),JSON.stringify(report,null,2)+'\n');
}finally{
  if(browser){
    for(const page of browser.contexts().flatMap(c=>c.pages())){
      if(!report.任务['P2-03']||report.异常.length){
        console.log(await page.locator('.sa-data').allTextContents(),report.异常);
        await page.screenshot({path:join(dir,'followup-error.png')});
      }
    }
    await browser.close();
  }
  server.kill();await rm(scratch,{recursive:true,force:true});
}
