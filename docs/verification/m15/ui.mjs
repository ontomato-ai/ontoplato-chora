import {chromium} from '../../../chora/node_modules/playwright/index.mjs';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {lab,origin,password} from './local.mjs';
const [side,view,account]=process.argv.slice(2);
if(!['east','west','trial','fresh','shop','clean','blank','retain','vault'].includes(side)||!['draft','live','edit','replay','home'].includes(view))throw Error('测试参数错误');
const interactive=account==='--open'&&view!=='edit';
const member=account==='member'&&['east','blank','retain','vault'].includes(side)&&view==='live';
const kit=readFileSync(join(lab,side+'.kit'),'utf8');
const {appId}=JSON.parse(readFileSync(join(kit,'installed.json')));
const browser=await chromium.launch({channel:'chrome',headless:!interactive,args:['--enable-unsafe-swiftshader']});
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
 const user=side==='vault'?(member?'chora112viewer':'chora112vault'):side==='retain'?(member?'chora111member':'chora111retain'):['blank','clean'].includes(side)?(member?'chora110member':'chora110'+side):member?'chora15member':(['trial','fresh','shop'].includes(side)?'chora16':'chora15b')+side;
 await page.locator('form.login-form input').first().fill(user);
 await page.locator('input[type=password]').fill(password(user));
 await page.locator('button[type=submit]').click();
 await page.locator('form.login-form').waitFor({state:'hidden'});
 const suffix=view==='replay'?'?sessionId='+readFileSync(join(kit,'session.id'),'utf8'):
  ['draft','live','edit'].includes(view)?'?sourceRef='+(view==='edit'?'draft':view)+'-'+readFileSync(join(kit,'map.key'),'utf8'):'';
 await page.goto(origin+'/#/applications/'+appId+'/workbench'+suffix);
 await page.getByText('我的地图',{exact:true}).first().waitFor();
 const press=name=>page.getByRole('button',{name,exact:true}).first().click();
 if(view==='edit'){
   await press('编辑地图');
   const heading=page.getByLabel('地图标题');
   const version=page.locator('.ce-version').filter({hasText:/私有草稿 v/}).first();
   const next=Number((await version.innerText()).split(' v')[1])+1;
   const title='M15 '+side+' 模拟监测站分布 · 页面编辑 '+next;
   await heading.fill(title);
   await heading.press('Tab');
   await press('完成编辑');
   await press('保存草稿');
   await page.getByText('私有草稿 v'+next,{exact:true}).first().waitFor();
   await page.reload();
   await page.getByText(title,{exact:true}).first().waitFor();
   await page.getByText('私有草稿 v'+next,{exact:true}).first().waitFor();
   console.log('edit persisted');
 }
 if(view==='replay'){
   await page.getByText(/M15验收 · 模拟监测站地图已生成/).first().waitFor();
   const card=page.locator('.xp-open').first();
   await card.waitFor();
   await card.click();
   await page.locator('[aria-label="会话交互地图"] canvas').first().waitFor();
 }
 if(side==='retain'&&view==='replay'){
   await page.getByRole('button',{name:'采集监控'}).click();
   const dialog=page.getByRole('dialog',{name:'采集任务健康监控'});
   await dialog.getByText('最近展开耗时（仅本页）').click();
   await page.screenshot({path:join(lab,'m111/health.png')});
   await dialog.getByText('关闭',{exact:true}).click();
 }
 if(['draft','live','edit','replay'].includes(view)){
   await page.locator('canvas').first().waitFor();
   await page.getByText('模拟监测站',{exact:true}).first().waitFor();
 }
 if(side==='vault'&&view==='draft'){
   const {history}=JSON.parse(readFileSync(join(lab,'m112/snapshot.json')));
   await page.locator('.mx-more:has(button:text-is("编辑历史")) > button').first().click();
   await press('编辑历史');
   const dialog=page.getByRole('dialog',{name:'地图编辑历史'});
   for(const item of history.items)await dialog.getByText(item.text,{exact:true}).first().waitFor();
   await page.screenshot({path:join(lab,'m112/restored-journal.png')});
   await dialog.getByText('关闭',{exact:true}).click();
   console.log('journal UI',history.items.length);
 }
 if(member)await page.getByText('仅查看',{exact:true}).first().waitFor();
 await page.waitForTimeout(2500);
 console.log('workspace',side,view,'canvas',await page.locator('canvas').count());
 await page.screenshot({path:join(lab,side+'-'+view+(member?'-member':'')+'.png')});
 if(interactive)await page.waitForEvent('close',{timeout:0});
}finally{await browser.close()}
