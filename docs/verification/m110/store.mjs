import assert from 'node:assert/strict';
import {join} from 'node:path';
import {chromium} from '../../../chora/node_modules/playwright/index.mjs';
import {lab,origin,password} from '../m15/local.mjs';

const stage=process.argv[2],side=process.argv[3]??'blank';
assert(side==='blank'||(['clean','retain','vault'].includes(side)&&stage==='install'));
const verb={install:'一键安装',upgrade:'一键升级',rollback:'一键回退'}[stage];
assert(verb);
const version=side==='vault'?'1.2.1':side==='retain'?'1.2.0':stage==='upgrade'?'1.1.1':'1.1.0';
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940},locale:'zh-CN'});
 const snap=name=>page.screenshot({path:join(lab,side==='vault'?'m112':side==='retain'?'m111':'m110',side+'-'+stage+'-'+name+'.png')});
 page.setDefaultTimeout(90000);
 await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   return url.origin===origin||['blob:','data:'].includes(url.protocol)?route.continue():route.abort();
 });
 await page.goto(origin);
 const user=side==='vault'?'chora112vault':side==='retain'?'chora111retain':'chora110'+side;
 await page.locator('form.login-form input').first().fill(user);
 await page.locator('input[type=password]').fill(password(user));
 await page.locator('button[type=submit]').click();
 await page.locator('form.login-form').waitFor({state:'hidden'});
 await page.goto(origin+'/#/applications?view=market');
 const card=page.locator('.chora-release');
 const button=card.getByRole('button',{name:verb+' '+version,exact:true});
 const writes=[];
 page.on('response',r=>{
   if(new URL(r.url()).pathname==='/api/market/apply'){
     writes.push(r.ok());
     console.log(stage,'apply',writes.length,r.status());
   }
 });
 await button.waitFor();
 await snap('before');
 await button.click();
 await card.getByRole('status').filter({hasText:/成功|未完成 · /}).waitFor({timeout:600000});
 await snap('result');
 assert((await card.innerText()).includes(verb+'成功'),'市场切换未完成，请核对页面回执');
 assert.deepEqual(writes,Array(5).fill(true));
 await page.reload();
 await card.getByText('已安装 '+version,{exact:false}).waitFor();
 console.log('reloaded',version);
}finally{await browser.close()}
