import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const renderer=fileURLToPath(new URL('../../OntoPlato/ontomato/packages/workbench-server/resources/runtime-skills/compose-analysis/render.py',import.meta.url));
const viewer=new URL('../workbench/analysis/package/dist/analysis-shell.html',import.meta.url);
async function reviewDialog(page,review,c){
  const host=new URL('../../OntoPlato/platform/apps/workbench/web/public/analysis-object-preview.js',import.meta.url);
  const origin='https://offline.invalid';
  const requests=[];
  await page.route('**/*',route=>{
    const req=route.request();
    if(req.url()===origin+'/')return route.fulfill({contentType:'text/html',body:'<!doctype html><body></body>'});
    if(req.url()===origin+'/api/app-builder/spatial/review' && req.method()==='POST'){
      requests.push(req.url());
      return route.fulfill({json:review});
    }
    return route.abort();
  });
  await page.goto(origin+'/',{timeout:5000});
  await page.addScriptTag({content:await readFile(host,'utf8')});
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('analysis-create-spatial',{detail:{
    path:'/api/assistant/sessions/offline/artifacts/fixture/content',sha256:'a'.repeat(64)
  }})));
  const dialog=page.locator('dialog.spatial-create');
  await dialog.locator('summary').first().click({timeout:5000});
  const text=await dialog.innerText();
  if(c.measure)assert(text.includes([c.measure[1],c.measure[3],c.measure[4],c.grain].join(' · ')));
  if(review.sources[0].parameterMode==='defaults'){
    assert(text.includes('核对指标默认参数'));
    assert(text.includes(review.sources[0].revision));
  }
  assert.equal(await dialog.locator('input[type=checkbox]:required:not(:checked)').count(),review.requiresSettlement?2:1);
  if(process.env.EVAL_IMAGES)await dialog.screenshot({path:process.env.EVAL_IMAGES+'/'+c.id+'-review.png'});
  await dialog.getByRole('button',{name:'取消'}).click({timeout:5000});
  assert.equal(requests.length,1);
}
export async function checkDefaults(review){
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
  const browser=await chromium.launch({channel:'msedge',args:['--no-proxy-server']});
  try{
    const page=await browser.newPage({offline:true,locale:'zh-CN',viewport:{width:1360,height:920}});
    assert.equal(review.sources[0].parameterMode,'defaults');
    await reviewDialog(page,review,{id:'join'});
  }finally{await browser.close()}
}
export async function interact(c,plan,expected,report,review){
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
  const browser=await chromium.launch({channel:'msedge',args:['--no-proxy-server']});
  try {
    // Validate with the runtime renderer, then exercise the installed viewer shell offline.
    execFileSync('python3',['-I','-B',renderer,'--composition-stdin'],{
      input:JSON.stringify(plan),timeout:15000,maxBuffer:32*1024*1024});
    const context=await browser.newContext({offline:true,locale:'zh-CN',viewport:{width:1360,height:920}});
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    const html=await readFile(viewer,'utf8');
    await page.setContent(html.replace('<!--analysis-data-->',()=>JSON.stringify(plan).replaceAll('<','\\u003c')));
    const chart=page.locator('[data-component=ChoraBar] canvas').first();
    const table=page.locator('[data-component=ChoraTable]');
    const rows=table.locator('tbody tr');
    const wait=async count=>page.waitForFunction(expected=>
      document.querySelectorAll('[data-component=ChoraTable] tbody tr').length===expected,count,{timeout:5000});
    await wait(c.rows.length);
    await chart.waitFor({timeout:6000});
    assert((await table.locator('thead').innerText()).includes(c.dimension[1]));
    if(c.measure){
      assert((await table.locator('thead').innerText()).includes(c.measure[3]));
      assert((await page.locator('[data-component=ChoraBar] .cp-heading').innerText()).includes(
        c.measure[4]==='AVG'?'平均值':'合计'));
    }
    const before=await rows.count();
    const position=await chart.evaluate(canvas=>{
      const {width:w,height:h}=canvas;
      const rgba=canvas.getContext('2d').getImageData(0,0,w,h).data;
      const cols=Array.from({length:w},(_,x)=>{
        const ys=[];
        for(let y=0;y<h;y++){
          const n=(y*w+x)*4,rgb=rgba.slice(n,n+3);
          if(rgba[n+3]>150&&Math.max(...rgb)-Math.min(...rgb)>45)ys.push(y);
        }
        return ys;
      });
      const height=Math.max(...cols.map(ys=>ys.length));
      const left=cols.findIndex(ys=>ys.length===height);
      const width=cols.slice(left).findIndex(ys=>ys.length!==height);
      const x=left+Math.floor(width/2);
      return {x:x*canvas.clientWidth/w,y:cols[x][Math.floor(height/2)]*canvas.clientHeight/h};
    });
    await chart.click({position,timeout:5000});
    const selected=c.rows.filter(row=>row[0]===expected[0].key).length;
    await wait(selected);
    assert((await rows.allTextContents()).every(t=>t.includes(expected[0].key)));
    if(process.env.EVAL_IMAGES)await page.screenshot({path:process.env.EVAL_IMAGES+'/'+c.id+'.png'});
    await page.getByRole('button',{name:'重置筛选'}).click({timeout:5000});
    await wait(before);
    const reset=await rows.count();
    assert.equal(reset,before);
    await reviewDialog(page,review,c);
    assert.deepEqual(errors,[]);
    report.browser={dialogChecked:true,before,selected,reset,errors};
  } finally {await browser.close()}
}
