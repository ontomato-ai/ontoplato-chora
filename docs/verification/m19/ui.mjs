import {chromium} from '../../../chora/node_modules/playwright/index.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {lab,origin,password} from '../m15/local.mjs';
const user='chora16shop';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
async function login(){
 const context=await browser.newContext({viewport:{width:1440,height:940},locale:'zh-CN'});
 const page=await context.newPage();
 page.setDefaultTimeout(60000);
 await page.context().route('**/*',route=>{
   const url=new URL(route.request().url());
   return url.origin===origin||['blob:','data:'].includes(url.protocol)?route.continue():route.abort();
 });
 page.on('pageerror',error=>console.log('pageerror',error.name,error.message.replace(/[^\p{L} .]/gu,'').slice(0,90)));
 page.on('response',r=>{if(r.status()>=400)console.log(r.status(),new URL(r.url()).pathname.slice(0,95))});
 await page.goto(origin);
 await page.locator('form.login-form input').first().fill(user);
 await page.locator('input[type=password]').fill(password(user));
 await page.locator('button[type=submit]').click();
 await page.locator('form.login-form').waitFor({state:'hidden'});
 await page.goto(origin+'/#/applications?view=market');
 await page.locator('[data-section="market"]').waitFor({timeout:90000});
 const card=page.locator('.chora-release');
 await card.waitFor();
 return page;
}
const snap=(page,name)=>page.screenshot({path:join(lab,'m19',name+'.png')});
const stage=process.argv[2];
const receipt=join(lab,'m19','receipt.json');
async function maps(page,latest){
 const kit=readFileSync(join(lab,'shop.kit'),'utf8').trim();
 const {appId}=JSON.parse(readFileSync(join(kit,'installed.json')));
 await page.goto(origin+'/#/applications/'+appId+'/workbench');
 await page.getByText('我的地图',{exact:true}).first().click();
 const search=page.getByRole('searchbox',{name:'搜索地图'});
 const hit=page.locator('.chora-card-link:visible').filter({hasText:'M15 shop'}).first();
 await hit.waitFor({timeout:15000});
 await search.fill('missing-title-xxxxx');
 await page.getByText('没有符合当前搜索条件的地图。',{exact:false}).waitFor();
 await search.fill('监测站 shop');
 await (latest?hit:page.getByText('没有符合当前搜索条件的地图。',{exact:false})).waitFor({timeout:8000});
 await snap(page,stage+'-map');
 console.log('multi-term search',latest?'found':'legacy empty');
}
async function interrupt(page,card){
 const download=page.waitForEvent('download');
 await card.getByText('保存恢复单').click();
 await (await download).saveAs(receipt);
 const other=await page.context().newPage();
 await other.goto(origin+'/#/applications?view=market');
 const upgrade='一键升级 1.1.0';
 await other.getByRole('button',{name:upgrade}).waitFor();
 let release;
 const gate=new Promise(resolve=>{release=resolve});
 await page.route('**/api/market/bundles/chora-1.1.0.zip',async route=>{
   await gate;await route.abort('internetdisconnected');
 },{times:1});
 const request=page.waitForRequest('**/api/market/bundles/chora-1.1.0.zip');
 await card.getByRole('button',{name:upgrade}).click();
 await request;
 try{
   await other.getByRole('button',{name:upgrade}).click();
   await other.getByText(/其他窗口正在操作/).waitFor();
   console.log('concurrent change blocked');
 }finally{release()}
 await other.close();
 await card.getByText('重新检查').waitFor();
 await snap(page,'offline');
 await page.reload();
 const applied=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/market/apply'&&r.ok(),{timeout:180000});
 await card.getByRole('button',{name:'继续完成 1.1.0'}).click();
 await applied;
 await page.context().close();
 console.log('closed after first apply');
}
async function finish(page,card){
 if(stage==='resume'){
   const input=card.getByLabel('导入恢复单');
   await input.waitFor();
   await snap(page,'partial');
   await input.setInputFiles(receipt);
 }
 const action={upgrade:'一键升级 1.1.0',resume:'继续完成 1.1.0',rollback:'一键回退 1.0.1'}[stage];
 let count=0;
 page.on('response',r=>{if(new URL(r.url()).pathname==='/api/market/apply'&&r.ok())count++});
 await card.getByRole('button',{name:action}).click();
 await card.getByRole('status').filter({hasText:/成功|未完成 · /}).waitFor({timeout:500000});
 console.log(await card.getByRole('status').innerText(),count);
 await snap(page,stage);
 if(!(await card.innerText()).includes('成功')||count!==(stage==='resume'?4:5))throw Error('unexpected result');
 await page.reload();
 const latest=stage!=='rollback';
 await card.getByText('已安装 '+(latest?'1.1.0':'1.0.1'),{exact:false}).waitFor();
 await maps(page,latest);
}
let page;
try{
 page=await login();
 const card=page.locator('.chora-release');
 if(stage==='before')await maps(page,false);
 else if(stage==='interrupt')await interrupt(page,card);
 else await finish(page,card);
}catch(error){
 if(page&&!page.isClosed())await snap(page,stage+'-error');
 throw error;
}finally{await browser.close()}
