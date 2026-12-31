import {chromium} from '../../../chora/node_modules/playwright/index.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {lab,origin,password} from '../m15/local.mjs';
const user='chora16shop';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
try{
 const page=await browser.newPage({viewport:{width:1440,height:940},locale:'zh-CN'});
 page.setDefaultTimeout(60000);
 await page.route('**/*',route=>{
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
 const stage=process.argv[2]??'view';
 const snap=name=>page.screenshot({path:join(lab,'m18',name+'.png')});
 await snap('before-'+stage);
 await card.waitFor({timeout:25000});
 const button=card.getByRole('button');
 await button.waitFor();
 console.log('market',await card.innerText());
 if(stage!=='view'){
   const action={install:'一键安装 1.0.0',upgrade:'一键升级 1.0.1',rollback:'一键回退 1.0.0',resume:'继续完成 1.0.0'}[stage];
   if(!action)throw Error('未知阶段');
   if(stage==='install')await card.getByRole('combobox').selectOption('1.0.0');
   await snap(stage+'-ready');
   page.on('response',r=>{
     const path=new URL(r.url()).pathname;
     if(/^\/api\/market\/(inspect|preflight|apply)$/.test(path))console.log(path,r.status());
   });
   await card.getByRole('button',{name:action,exact:true}).click();
   await card.getByRole('status').filter({hasText:/成功|未完成 · /}).waitFor({timeout:600000});
   console.log('result',await card.innerText());
   await snap(stage);
   if(!(await card.innerText()).includes('成功'))throw Error('未完成');
   await page.reload();
   await page.locator('.chora-release button:visible').waitFor();
   const expected=stage==='upgrade'?'1.0.1':'1.0.0';
   await card.getByText('已安装 '+expected,{exact:false}).waitFor();
   console.log('reload',expected);
 }
 await snap(stage+'-final');
}finally{await browser.close()}
