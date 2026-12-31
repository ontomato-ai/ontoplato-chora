// 使用仓库的隔离本体接口与真实技能包，不接入模型或业务环境。
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {exercise,fixture,temporaryStorage} from './geo-harness.mjs';
import {checks,previews} from './check-chora-tasks.mjs';

const folder=resolve(process.argv[2]);
const renderer=resolve(folder,'chora-spatial/render.py');
const report=JSON.parse(readFileSync(new URL('../../docs/verification/chora-tasks-20261214.json',import.meta.url),'utf8'));
const fields=[['code','varchar','站点编号'],['east','double','经度'],['north','double','纬度'],
  ['weight','double','需求量'],['status','varchar','状态'],['observed','timestamp','记录时间']];
const sites={className:'places',classDesc:'站点',
  attrs:fields.map(([name,type,attrDesc],i)=>({name,type,attrDesc,primaryKey:i===0})),
  rows:[0,1,2].map(i=>({code:'ABC'[i],east:116.3+i*.001,north:39.9,weight:i+1,
    status:i===0?'待查':'正常',observed:'2026-01-02T03:04:00Z'}))};
assert.deepEqual(Object.keys(report.任务),Object.keys(checks.检查项));
for(const sources of [[sites],[]]){
  await exercise(folder,fixture(sources),async({run,snapshot})=>{
    for(const [id,{问法}] of Object.entries(report.任务)){
      assert.equal(问法.length,2);
      for(const question of sources.length?问法:问法.slice(0,1)){
        const menu=await run(question,'discover');
        if(!sources.length){assert(menu.unavailable);console.log(id,'空域无来源');continue}
        if(!menu.create?.pick){console.log(id,question,'需完整配置');continue}
        const map=await snapshot(await run(question,'create',{...menu.create,title:'站点分析'}));
        console.log(id,question,map.sources.map(s=>s.id),map.layers.map(l=>l.type),map.nodes.map(n=>n.component));
      }
    }
  });
}

// 区分可重开的站点底图和一次性半径结果。草稿只写入本次测试的临时存储。
await exercise(folder,temporaryStorage(fixture([sites])),async({run,snapshot,received})=>{
  const question=report.任务['P0-02'].问法[0];
  const options={...(await run(question,'discover')).create,title:'站点周边'};
  const base=await run(question,'create',options);
  const params={op:'buffer',from:'places',center:[116.3,39.9],radius:500};
  const search=async overrides=>(await run(question,'calc',base.definition,{...params,...overrides})).map(r=>r.id);
  assert.deepEqual(await search({}),['A','B','C']);
  assert.deepEqual(await search({center:[116.301,39.9],radius:50}),['B']);
  assert.deepEqual(await search({center:[116,39.9],radius:10}),[]);
  const result=await run(question,'analyze',base.definition,params);
  assert.equal(result.count,3);
  console.log('半径查询结果含定义',!!result.definition,'含草稿',!!result.draft);
  const save=()=>run('保存站点总览作为草稿','create',options,'--draft');
  const first=await save(),next=await save();
  assert.equal(first.draft.projectionId,next.draft.projectionId);
  assert.equal((await snapshot(first)).datasets.places.rows.length,3);
  const reopen=()=>run('打开站点总览','open',first.draft.projectionId);
  sites.rows=sites.rows.slice(0,1);
  assert.equal((await snapshot(await reopen())).datasets.places.rows.length,1);
  sites.deny=true;
  await assert.rejects(reopen(),/403/);
  assert.deepEqual([...new Set(received.filter(r=>r.path.includes('DataByPage')).map(r=>r.body.classname))],['places']);
  console.log('站点草稿重复保存、缩小数据重开、拒读通过');
});

// 各页面使用实际构建的渲染器，隔离外网。仅断言页面已有的基础交互。
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try{
  for(const [id,plan] of Object.entries(previews)){
    const html=execFileSync('python3',['-I','-B',renderer,'--composition-stdin'],{
      input:JSON.stringify(plan),maxBuffer:32*1024*1024});
    const page=await browser.newPage({viewport:{width:1360,height:900},locale:'zh-CN',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    const url='http://127.0.0.1/'+id+'.html';
    await page.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',body:html}):r.abort());
    page.setDefaultTimeout(8000);
    await page.goto(url);
    await page.locator('.mx-canvas [data-ready=true]').waitFor();
    const table=page.locator('[data-widget='+plan.nodes[0].id+']');
    const rows=table.locator('tbody tr');
    await rows.first().waitFor();
    const n=Object.values(plan.datasets)[0].rows.length;
    assert.equal(await rows.count(),n);
    const action=name=>page.getByRole('button',{name,exact:true}).click();
    if(id==='P0-02'){
      const b=await page.locator('canvas.maplibregl-canvas').boundingBox();
      await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
      await page.locator('[data-widget=details][data-count="1"]').waitFor();
      assert.deepEqual(await table.locator('tbody tr td:first-child').allInnerTexts(),['B']);
      await action('重置筛选');
      await page.locator('[data-widget=details][data-count="3"]').waitFor();
    }
    if(id==='P0-12'){
      const colors=()=>page.locator('.mx-legend i').evaluateAll(items=>
        Object.fromEntries(items.map(i=>[i.parentElement.innerText.trim(),i.style.background])));
      const original=await colors();
      await action('矩形圈选');
      const b=await page.locator('.rectangle-input').boundingBox();
      await page.mouse.move(b.x+b.width*.01,b.y+b.height*.34);await page.mouse.down();
      await page.mouse.move(b.x+b.width*.4,b.y+b.height*.75,{steps:7});await page.mouse.up();
      await page.locator('[data-widget=list][data-count="3"]').waitFor();
      const date=page.locator('input[type=date]').first();await date.fill('2026-01-02');await date.press('Tab');
      await page.locator('[data-widget=list][data-count="2"]').waitFor();
      const filtered=await colors();
      assert.deepEqual(Object.keys(filtered).sort(),['乙','甲'].sort());
      console.log('P0-10 分类颜色',original,filtered,'固定配色',original.甲===filtered.甲&&original.乙===filtered.乙);
      await action('乙');
      await page.locator('[data-widget=list][data-count="1"]').waitFor();
      assert.deepEqual(await table.locator('tbody tr td:first-child').allInnerTexts(),['B']);
      await page.locator('.mx-filters button').filter({hasText:'类别'}).click();
      await page.locator('[data-widget=list][data-count="2"]').waitFor();
      await action('清除选区');
      await page.locator('[data-widget=list][data-count="3"]').waitFor();
      assert.deepEqual(await table.locator('tbody tr td:first-child').allInnerTexts(),['B','C','D']);
    }else{
      await rows.first().click();
      await page.locator('.mx-filters button').filter({hasText:'×'}).first().waitFor();
    }
    await action('重置筛选');
    await page.locator('.mx-filters button').filter({hasText:'×'}).first().waitFor({state:'detached'});
    assert.equal(await rows.count(),n);
    await page.setViewportSize({width:390,height:850});
    await page.waitForFunction(()=>document.querySelector('.mx-canvas').clientWidth<400);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.deepEqual(errors,[]);
    console.log(id,'页面明细',n,'重置与窄屏通过');
    await page.close();
  }
}finally{await browser.close()}
