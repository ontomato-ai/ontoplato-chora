// Offline visual regression. Only the browser and map tile transport sit outside the renderer.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import {cases,datasets,bindings,loaded} from './composition-v4.mjs';
import {compose} from '../geo-agent/compose.mjs';
import {arrangePage} from '../geo-agent/page-layout.mjs';
import {effectIntent,preparePair} from '../geo-agent/effects.mjs';

const bundle=resolve(process.argv[2],'chora-spatial','render.py');
const modulePath=resolve(process.argv[3]??'package/dist/multi.mjs');
const input={...cases.map,title:'站点联动核对',nodes:[
  {id:'value',component:'ChoraFormula',name:'站点数',source:'sites',side:'right',config:{operation:'COUNT'}},
  {id:'dates',component:'ChoraDateRangeControl',name:'记录日期',source:'sites',side:'right',config:{dimension:'day'}},
  {id:'daily',component:'ChoraTimeSeries',name:'每日记录',source:'sites',side:'right',config:{dimension:'day',stepSize:'day'}},
  ...['tableA','tableB'].map((id,i)=>({id,component:'ChoraTable',name:'记录 '+(i+1),source:'sites',side:'right',config:{}}))
]};
const plan=arrangePage(compose(input,loaded,bindings));
const data=structuredClone(datasets);
for(const r of data.sites.rows)r.id+='-0a971d51-1483-40ea-ba02-cebe85d03fb9';
const preview=execFileSync('python3',['-I','-B',bundle,'--composition-stdin'],{
  input:JSON.stringify({...plan,datasets:data}),encoding:'utf8',maxBuffer:32*1024*1024});
const comparison=compose({...cases.compare,panels:[],app:{filters:cases.compare.app.filters.map(({panel,...date})=>date)},
  nodes:cases.compare.nodes.map(({panel,...item})=>item)},loaded,bindings);
preparePair(comparison,effectIntent('双图对比，同步视角，左右独立框选'),[]);
const dual=execFileSync('python3',['-I','-B',bundle,'--composition-stdin'],{
  input:JSON.stringify({...comparison,datasets}),encoding:'utf8',maxBuffer:32*1024*1024});
const files={'multi.mjs':modulePath,'chora-react.mjs':'package/dist/chora-react.mjs',
  'vue.js':'../OntoPlato/ontomato/packages/apps-sdk/node_modules/vue/dist/vue.esm-browser.prod.js'};
const app=`<!doctype html><html lang="zh"><meta charset="utf-8"><style>body{margin:0}</style>
<script type="importmap">{"imports":{"vue":"/vue.js","@ontomato/sdk/panel":"/ports.mjs"}}</script>
<div id="app"></div><script type="module">
import {createApp,h,provide} from 'vue';import {ChoraMap} from './multi.mjs';
const rows=${JSON.stringify(data.sites.rows)}.map(fields=>({primaryKey:fields.id,fields}));
window.member={projection:{config:{definition:${JSON.stringify(JSON.stringify(plan))}},editable:false},
 data:{read:async()=>({status:'ready',value:{rows,total:rows.length}})}};
const app=createApp(ChoraMap);
app.provide('choraPreviewMapStyle',{version:8,sources:{},layers:[]});app.mount('#app');</script></html>`;
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
const origin='https://map.example.test/';
const errors=[];
try{
 const page=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
 page.setDefaultTimeout(8000);
 page.on('pageerror',e=>errors.push(e.name));
 await page.route('**/*',async r=>{
  const path=r.request().url().slice(origin.length);
  if(!r.request().url().startsWith(origin))return r.abort();
  if(path==='dual')return r.fulfill({contentType:'text/html',body:dual});
  if(path==='preview'||path==='app')return r.fulfill({contentType:'text/html',body:path==='preview'?preview:app});
  if(path==='ports.mjs')return r.fulfill({contentType:'text/javascript',body:'export const useMember=()=>window.member;'});
  if(Object.hasOwn(files,path))return r.fulfill({contentType:'text/javascript',body:await readFile(files[path])});
  if(path.endsWith('.css'))return r.fulfill({contentType:'text/css',body:''});
  return r.abort();
 });
 for(const mode of ['preview','app']){
   await page.goto(origin+mode,{waitUntil:'domcontentloaded'});
   const tabs=page.getByRole('tab');
   await page.locator('[data-widget=tableA][data-count="12"] tbody tr').first().waitFor();
   assert.equal(await tabs.count(),2);
   assert.equal(await page.locator('.mx-top [data-widget]').count(),2);
   for(const width of [1440,820,390]){
     await page.setViewportSize({width,height:940});
     const sizes=await page.evaluate(()=>{
       const measure=s=>document.querySelector(s).getBoundingClientRect();
       const table=measure('.mx-details'),map=measure('.mx-canvas');
       return [innerWidth,document.documentElement.scrollWidth,table.width,map.width,table.top>=map.bottom];
     });
     assert.equal(sizes[0],sizes[1]);assert(sizes[2]>width*.85&&sizes[3]>250&&sizes[4]);
     console.log(mode,sizes);
   }
   const date=page.locator('input[type=date]');
   await date.first().fill('2026-01-04');await date.first().press('Tab');
   await page.locator('[data-widget=tableA][data-count="3"]').waitFor();
   const single=page.locator('.ix-single [data-bucket]');
   assert.equal(await single.locator('time').innerText(),'2026-01-04');
   assert.equal(await single.locator('strong').innerText(),'3');
   await single.press('Enter');
   assert.equal(await single.getAttribute('aria-pressed'),'true');
   await single.press('Space');
   assert.equal(await single.getAttribute('aria-pressed'),'false');
   await tabs.first().press('ArrowRight');
   assert.equal(await tabs.last().getAttribute('aria-selected'),'true');
   assert.equal(await page.locator('[data-widget=tableB] tbody tr').count(),3);
   assert.equal(await date.first().inputValue(),'2026-01-04');
   await tabs.last().press('Home');assert.equal(await tabs.first().getAttribute('aria-selected'),'true');
   await date.first().fill('');await date.first().press('Tab');
   await page.locator('[data-widget=daily] canvas').first().waitFor();
   assert.equal(await single.count(),0);
   assert.equal(await page.locator('[data-widget=tableA]').getAttribute('data-count'),'12');
   assert.equal(await page.locator('.mx [role=alert]').count(),0);
 }
 await page.goto(origin+'dual',{waitUntil:'domcontentloaded'});
 await page.locator('.mx-canvas [data-ready=true]').nth(1).waitFor();
 for(const width of [1440,727,390]){
   await page.setViewportSize({width,height:940});
   const [a,b]=await page.locator('.mx-canvas').evaluateAll(list=>list.map(e=>e.getBoundingClientRect().toJSON()));
   assert.equal(await page.locator('.mx-top [data-widget-type=ChoraFormula]').count(),2);
   assert.equal(await page.locator('.mx-top [data-tool=box]').count(),2);
   const tools=await page.locator('.mx-top [data-tool=box]').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
   if(width===727)assert.equal(tools[0],tools[1]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   assert(a.width>250&&b.width>250&&a.height>0&&b.height>0);
   if(width===390)assert(b.top>=a.bottom);
   else assert(a.right<=b.left&&a.top===b.top);
   console.log('dual',width,a.width,b.width,a.top===b.top);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close()}
