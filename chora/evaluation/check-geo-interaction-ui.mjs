// Exercise the generated attachments unchanged, with external tiles disabled.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';

const dir=process.argv[2];
const [histogram]=JSON.parse(await readFile(join(dir,'after.json'),'utf8'));
const {count,bins}=histogram;
const index=4,selected=bins[index].count;
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:830},locale:'zh-CN'});
 const errors=[];
 page.setDefaultTimeout(10000);
 page.on('pageerror',e=>errors.push(e.name));
 const site='https://map.example.test/';
 let html;
 await page.route('**/*',route=>route.request().url()===site?
   route.fulfill({contentType:'text/html',body:html}):route.abort());
 const open=async file=>{
   html=await readFile(join(dir,file+'.html'),'utf8');
   await page.goto(site);
   await page.locator('.mx-canvas [data-ready=true]').first().waitFor();
 };
 const shot=name=>page.screenshot({path:join(dir,name+'.png')});
 const text=label=>page.getByText(label,{exact:true}).first();
 const widget=kind=>page.locator('[data-widget-type=Chora'+kind+']');
 const rows=n=>page.locator('[data-widget-type=ChoraTable][data-count="'+n+'"]').waitFor();
 const clickBar=async(kind,fraction)=>{
   const canvas=widget(kind).locator('canvas').first();
   const rect=await canvas.boundingBox();
   await canvas.click({position:{x:Math.round(rect.width*fraction),y:Math.round(rect.height*.46)}});
 };
 for(const file of ['ChoraHistogram','linked']){
   await open(file);
   const linked=file==='linked';
   if(linked)await rows(count);
   await text('点一根柱子查看对应位置').waitFor();
   await shot(file);
   await clickBar('Histogram',(index+.5)/bins.length);
   await text('已选 '+selected+' 条').waitFor();
   if(linked)await rows(selected);
   // The tooltip includes the count below the formatted bounds and wraps the dash in its own span.
   const bounds=[bins[index].low,bins[index].high].map(v=>Number(v.toFixed(1))).join(' — ');
   await page.waitForFunction(label=>document.body.innerText.includes(label),bounds);
   await shot(file+'-selected');
   await text(linked?'重置筛选':'清除').click();
   await text('点一根柱子查看对应位置').waitFor();
   if(linked)await rows(count);
   assert.equal(await text('已选 '+selected+' 条').count(),0);
 }
 await open('ChoraBar');
 await text('点一个类别查看对应位置').waitFor();
 await clickBar('Bar',.5);
 await text('已选 1 类').waitFor();
 await shot('ChoraBar-selected');
 await text('清除').click();
 await text('点一个类别查看对应位置').waitFor();
 await open('ChoraPie');
 await text('点一块查看对应位置').waitFor();
 await widget('Pie').getByText('西北',{exact:true}).last().click();
 await text('已选 1 类').waitFor();
 await shot('ChoraPie-selected');
 await text('清除').click();
 await text('点一块查看对应位置').waitFor();
 await open('ChoraRange');
 const minimum=widget('Range').locator('input[type=number]').first();
 await minimum.fill('20');
 await minimum.press('Tab');
 const active=page.locator('[data-control-id=filters] button').filter({hasText:'×'});
 await active.waitFor();
 await text('清除').waitFor();
 await shot('ChoraRange-selected');
 await text('清除').click();
 await active.waitFor({state:'detached'});
 assert.equal(await minimum.inputValue(),String(bins[0].low));
 await open('ChoraTable');
 await rows(count);
 await text('每页条数').waitFor();
 assert.match(await widget('Table').innerText(),new RegExp('共 '+count+' 条'));
 const tools=page.locator('[data-control-id=tools]');
 await tools.getByText('矩形圈选',{exact:true}).click();
 const rect=await page.locator('.rectangle-input').boundingBox();
 const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
 await page.mouse.move(x-60,y-60);
 await page.mouse.down();
 await page.mouse.move(x+60,y+60,{steps:6});
 await page.mouse.up();
 await page.waitForFunction(total=>{
   const n=Number(document.querySelector('[data-widget-type=ChoraTable]')?.dataset.count);
   return n>0&&n<total;
 },count);
 const inside=Number(await widget('Table').getAttribute('data-count'));
 await shot('ChoraTable');
 await tools.getByText('清除选区',{exact:true}).click();
 await rows(count);
 await open('ChoraInfoCard');
 await text('请选择一个对象查看属性').waitFor();
 // At this viewport the four closest cell centers in the simulated grid are 8px from each axis.
 const map=await page.locator('.mx-canvas').boundingBox();
 await page.mouse.click(map.x+map.width/2-8,map.y+map.height/2-8);
 await widget('InfoCard').locator('.ci-box').waitFor();
 assert.match(await widget('InfoCard').innerText(),/G\d{3}/);
 await shot('ChoraInfoCard');
 assert.deepEqual(errors,[]);
 const report={tiles:'offline',tableCounts:[count,selected,count],chartSelectionCleared:true,
   categoryCleared:true,shareCleared:true,minimumReset:true,rectangleRows:[count,inside,count],pointDetails:true,errors};
 await writeFile(join(dir,'ui.json'),JSON.stringify(report,null,2)+'\n');
 console.log(report);
}finally{await browser.close()}
