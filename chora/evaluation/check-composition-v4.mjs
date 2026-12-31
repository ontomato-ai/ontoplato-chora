// Run from chora with the workspace tsx loader. SDK data and model transport are external boundaries.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {compileChanges} from '../../OntoPlato/ontomato/packages/workbench-server/src/services/app-builder/spatial-changes.ts';
import {compose} from '../geo-agent/compose.mjs';
import {cases,readings,loaded,bindings} from './composition-v4.mjs';

const dest='../artifacts/chora-composition-v4';
await mkdir(dest,{recursive:true});
const root='https://map.example.test/';
const site='geo-test-map';
const files={'vue.js':'../OntoPlato/ontomato/packages/apps-sdk/node_modules/vue/dist/vue.esm-browser.prod.js',
  'multi.mjs':'package/dist/multi.mjs','chora-react.mjs':'package/dist/chora-react.mjs','site/libre.css':'public/libre.css'};
let record,calls=0,saves=0;
let draft;
const results={},errors=[];
function pageHtml(){
  return `<!doctype html><html lang="zh"><meta charset="utf-8"><style>body{margin:0}</style>
    <script type="importmap">{"imports":{"vue":"/vue.js","@ontomato/sdk/panel":"/ports.mjs"}}</script>
    <div id="page"></div><script type="module">
    import {createApp} from 'vue';import {ChoraMap} from './multi.mjs';
    const rows=${JSON.stringify(readings)}.map(fields=>({primaryKey:fields.id,fields}));
    window.member={projection:${JSON.stringify(record)},data:{read:async()=>({status:'ready',value:{rows,total:rows.length}})}};
    const app=createApp(ChoraMap);
    app.provide('choraPreviewMapStyle',{version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#e4ecee'}}]});
    app.mount('#page');</script></html>`;
}
function proposal(){
  const p=JSON.parse(record.config.definition);
  const plan={...p,spatialProject:'projection',sources:p.sources.map(s=>({...s,fields:Object.fromEntries(Object.keys(s.display.labels).map(k=>[k,k]))}))};
  return compileChanges(plan,JSON.stringify({changes:[
    {op:'summary',id:'summary',kind:'count',name:'站点数',source:'sites',side:'top'},
    {op:'layout',id:'records',mode:'split',side:'right'},
    {op:'bind',id:'pins',scope:'targets',targets:['records']}
  ]}),true);
}
async function respond(route){
  const req=route.request(),url=req.url();
  if(!url.startsWith(root))return route.abort();
  const path=url.slice(root.length);
  if(!path)return route.fulfill({contentType:'text/html',body:pageHtml()});
  if(path==='ports.mjs')return route.fulfill({contentType:'text/javascript',body:'export const useMember=()=>window.member;'});
  if(Object.hasOwn(files,path))return route.fulfill({path:files[path],contentType:path.endsWith('css')?'text/css':'text/javascript'});
  if(path==='api/data-query/model-options')return route.fulfill({json:{data:{defaultModel:'fixture'}}});
  if(path==='api/data-query/user/getCur')return route.fulfill({json:{data:{domainId:'test',id:'editor'}}});
  if(/^api\/product-projections\/(?:chora|carto)-draft-/.test(path)){
    if(req.method()==='PUT'){
      const next=req.postDataJSON();
      assert.equal(next.revision,draft?.revision??0);
      assert.equal(next.visibility,'private');
      draft={...next,editable:true,id:path.split('/').at(-1),revision:next.revision+1};
    }
    return draft?route.fulfill({json:{projection:draft}}):route.fulfill({status:404,json:{}});
  }
  if(path==='api/app-builder/spatial/projections/'+site+'/suggestions'){
    calls++;
    assert.deepEqual(req.postDataJSON(),{expectedHead:1,model:'fixture',request:'左右等宽，明细放右边，添加站点数，点选只联动明细'});
    return route.fulfill({json:{changes:proposal(),model:'fixture',head:1,promptVersion:'spatial-edit-v2',traceId:'offline'}});
  }
  if(path==='api/product-projections/'+site){
    if(req.method()==='PUT'){
      const next=req.postDataJSON();assert.equal(next.revision,record.revision);
      saves++;record={...record,...next,revision:record.revision+1};
    }
    return route.fulfill({json:{projection:record}});
  }
  return route.abort();
}
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
  const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
  const click=name=>page.getByRole('button',{name,exact:true}).first().click();
  page.setDefaultTimeout(9000);
  await page.route('**/*',respond);
  page.on('pageerror',e=>errors.push(e.message.slice(0,140)));
  const shot=name=>page.screenshot({path:dest+'/'+name+'.png',fullPage:true});
  const geometry=()=>page.evaluate(()=>{
    const width=selector=>Math.round(document.querySelector(selector)?.getBoundingClientRect().width??0);
    return {focusHeight:Math.round(document.querySelector('.mx-emphasis')?.getBoundingClientRect().height??0),map:width('.mx-stage'),focus:width('.mx-emphasis'),canvases:document.querySelectorAll('.mx-mapblock').length,
      overflow:document.documentElement.scrollWidth-innerWidth};
  });
  for(const mode of ['map','chart','split','compare','table']){
    const p=compose(cases[mode],loaded,bindings);
    record={id:site,editable:true,revision:1,componentId:'chora:ChoraMap',config:{definition:JSON.stringify(p)}};
    await page.setViewportSize({width:1360,height:900});
    await page.goto(root);
    await page.locator('[data-ready=true]').last().waitFor();
    await page.waitForFunction(()=>document.querySelectorAll('[data-ready=true]').length===document.querySelectorAll('.mx-mapblock').length);
    if(mode==='split'||mode==='chart'){
      await click('异常');
      await page.locator('[data-widget="'+(mode==='split'?'records':'trend')+'"][data-count="4"]').waitFor();
    }
    if(mode==='compare'){
      await page.getByLabel('时段 A 日期截止').fill('2026-01-01');
      await page.locator('[data-widget=beforeCount][data-count="3"]').waitFor();
      await page.locator('[data-widget=afterCount][data-count="12"]').waitFor();
    }
    await page.waitForTimeout(400);
    const desktop=await geometry();
    assert.equal(desktop.overflow,0);
    if(mode==='split')assert(Math.abs(desktop.focus-desktop.map)<=2);
    if(['table','chart'].includes(mode))assert(desktop.focus>desktop.map);
    if(mode==='compare')assert.equal(desktop.canvases,2);
    if(mode==='table'){
      await page.getByText('站点 2',{exact:true}).first().click();
      await page.getByRole('button',{name:'重置筛选',exact:true}).click();
    }
    await shot(mode);
    await page.setViewportSize({width:390,height:850});
    await page.waitForTimeout(250);
    const mobile=await geometry();
    await shot(mode+'-mobile');
    assert.equal(mobile.overflow,0);
    if(desktop.focus)assert(mobile.focusHeight>0&&desktop.focusHeight>0);
    results[mode]={desktop,mobile};
  }
  const input=page.getByLabel('修改要求',{exact:true});
  for(const name of ['继续改图','应用修改','生成修改建议'])assert.equal(await page.getByRole('button',{name,exact:true}).count(),0);
  await click('AI 修改');
  await input.waitFor();
  assert.equal(await page.getByText('本地规则',{exact:false}).count(),0);
  const send=page.getByRole('button',{name:'发送修改要求'});
  assert(await send.isDisabled());
  await click('调整配色');
  assert.match(await input.inputValue(),/站点位置/);
  await input.fill('把站点位置改成蓝色');
  await input.press('Shift+Enter');assert((await input.inputValue()).includes('\n'));
  await input.press('Enter');
  const dialog=page.getByRole('dialog',{name:'AI 修改'});
  await dialog.getByText('核对修改建议').waitFor();
  assert.equal(calls,0);assert.equal(saves,0);
  assert(await dialog.getByText('应用所选修改').isDisabled());
  await dialog.getByRole('checkbox').check();
  await dialog.getByText('查看原图').click();
  assert(await dialog.getByText('应用所选修改').isDisabled());
  await dialog.getByText('查看修改后').click();
  await dialog.getByText('应用所选修改').click();
  await page.getByText('已应用 1 项修改',{exact:false}).waitFor();
  assert.equal(calls,0);
  await click('AI 修改');
  assert(await send.isDisabled());
  await click('撤销');
  await page.route('**/api/data-query/model-options',route=>route.fulfill({json:{data:{}}}),{times:1});
  await input.fill('将图表移到右侧');
  await input.press('Enter');
  await dialog.getByText(/当前域未配置对话模型/).waitFor();
  await dialog.getByText('返回修改').click();
  assert.equal(await input.inputValue(),'将图表移到右侧');
  assert.equal(calls,0);assert.equal(saves,0);
  await page.locator('.mx-left.mx-emphasis').waitFor();
  await input.fill('左右等宽，明细放右边，添加站点数，点选只联动明细');
  assert.equal((await geometry()).overflow,0);
  await shot('revise-mobile');
  await send.click();
  await dialog.getByText('核对修改建议').waitFor();
  assert.equal(await dialog.locator('input:checked').count(),0);
  assert(await dialog.getByText('应用所选修改').isDisabled());
  for(const item of await dialog.getByRole('checkbox').all())await item.check();
  await page.setViewportSize({width:1360,height:900});
  await dialog.locator('.mx-right.mx-emphasis').waitFor();
  await shot('review');
  assert.equal(saves,0);
  await click('应用所选修改');
  await page.locator('.mx-right.mx-emphasis').waitFor();
  await click('撤销');await page.locator('.mx-left.mx-emphasis').waitFor();
  await click('重做');await page.locator('.mx-right.mx-emphasis').waitFor();
  await click('保存地图');await page.locator('[data-map-revision="2"]').waitFor();
  await page.reload();
  await page.locator('.mx-right.mx-emphasis').waitFor();
  await page.locator('[data-widget=summary][data-count="12"]').waitFor();
  assert.equal(calls,1);assert.equal(saves,1);
  assert.deepEqual(JSON.parse(record.config.definition).filterBindings.find(b=>b.from==='pins').targets,['records']);
  const published=root+'#/applications/app-geo-test/map';
  const btn=name=>page.getByRole('button',{name,exact:true}).first();
  const verifyPublished=async editable=>{
    record={...record,name:'站点',data:{},visibility:'private',editable};
    await page.goto(published);await page.reload();
    await page.locator('[data-ready=true]').first().waitFor();
    for(const name of ['继续改图','编辑地图','AI 修改','手动编辑','快捷修改','保存配置','保存地图','保存草稿','发布更新'])
      assert.equal(await btn(name).count(),0,name);
    assert.equal(await btn('进入编辑').count(),Number(editable));
    await click('刷新数据');
  };
  await verifyPublished(false);await shot('viewer');
  await verifyPublished(true);await shot('author');
  await click('进入编辑');await btn('保存草稿').waitFor();
  assert(await btn('发布更新').isDisabled());
  await click('手动编辑');
  await page.getByLabel('地图标题').fill('新版站点');
  await page.getByLabel('地图标题').blur();
  await click('保存草稿');
  await page.getByText('编辑工作区 · 已保存草稿',{exact:true}).waitFor();
  assert.equal(saves,1);assert.equal(record.revision,2);
  assert.equal(JSON.parse(draft.config.definition).title,'新版站点');
  await shot('draft');
  await click('返回正式应用');await btn('进入编辑').waitFor();
  assert.notEqual(await page.locator('.mx-head h2').textContent(),'新版站点');
  await click('进入编辑');await btn('发布更新').waitFor();
  assert.equal(await page.locator('.mx-head h2').textContent(),'新版站点');
  page.once('dialog',d=>d.dismiss());await click('发布更新');assert.equal(saves,1);
  page.once('dialog',d=>d.accept());await click('发布更新');
  await page.locator('[data-map-revision="3"]').waitFor();
  assert.equal(saves,2);assert.equal(record.revision,3);
  assert.equal(await page.locator('.mx-head h2').textContent(),'新版站点');
  assert.equal(await btn('保存草稿').count(),0);
  results.formal={viewerReadOnly:true,draftRevision:draft.revision,reopened:true,publishedRevision:record.revision};
  assert.deepEqual(errors,[]);
  await writeFile(dest+'/checks.json',JSON.stringify({results,calls,saves,errors},null,2));
  console.log({results,calls,saves});
} catch(error){console.error(errors);throw error}
finally{await browser.close()}
