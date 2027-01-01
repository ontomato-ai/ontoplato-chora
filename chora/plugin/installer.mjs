import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {connect} from '../portable/connection.mjs';
import {openNative,label} from './native.mjs';
import {ensure} from './plan.mjs';

const view=`<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>Chora · 插件管理</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>body{background:#f1f5fa;color:#162642;font:16px/1.6 system-ui;margin:6%}main{background:white;border:1px solid #d6deec;border-radius:16px;padding:24px}
h1{margin:0;font-size:23px}small{color:#52657b;overflow-wrap:anywhere}button{font:inherit;cursor:pointer;border:0;border-radius:8px;background:#1156be;color:white;padding:9px 16px;margin:4px 10px 4px 0}
button:disabled{background:#68778a;cursor:not-allowed}
section{border-top:1px solid #d6deec;padding:12px 0}ul{list-style:none;padding:0;margin:8px 0}
li{display:grid;grid-template-columns:1.3fr 1.4fr 1fr;gap:6px;padding:3px 0;font-size:14px}
li[data-blocked=true],strong{color:#a22415}li span:last-child{text-align:right}p{overflow-wrap:anywhere}</style>
<main><h1>地理 Chora · 插件管理</h1><small></small><p id="version"></p><div></div>
<p role="status" aria-live="polite">正在核对本域市场库存…</p></main></html>`;

function publicError(error){
 if(error instanceof SyntaxError)return '交付清单或操作记录格式错误';
 if(error.code==='EEXIST')return '有操作正在进行或存在未清理的锁';
 if(error.code)return '无法读取或保存交付文件，请检查目录和权限';
 return /[一-龥]/u.test(error.message)?error.message.slice(0,160):'请检查连接及本机 Chrome 环境';
}

export async function showInstaller(page,options){
 await page.setContent(view);
 const progress=text=>page.locator('[role=status]').evaluate((el,value)=>{el.textContent=value},text);
 const identity=options.origin+' · 域 '+options.domain+' · '+options.login;
 let store,busy=false,reports=[];
 async function refresh(){
   await progress('正在核对交付文件和平台兼容性，请稍候…');
   store=await openNative(options);
   reports=[];
   for(const target of store.choices){
     const title=label(store,target);
     try{
       const rows=await store.preview(target);
       reports.push({title,rows,blocked:rows.some(r=>r.blocked)});
     }catch(error){
       reports.push({title,rows:[],blocked:true,reason:publicError(error)});
     }
   }
   await page.evaluate(({identity,current,reports})=>{
     document.querySelector('small').textContent=identity;
     document.querySelector('p').textContent=current?'已安装 '+current:'尚未安装 · 自动创建并绑定智能体';
     const controls=document.querySelector('div');
     const element=(tag,text)=>{
       const node=document.createElement(tag);
       node.textContent=text;
       return node;
     };
     controls.replaceChildren(...reports.map(({title,rows,blocked,reason},i)=>{
       const group=document.createElement('section');
       const list=document.createElement('ul');
       for(const {product,from,to,status,blocked} of rows){
         const row=document.createElement('li');
         row.dataset.blocked=String(blocked);
         const version=from&&from!==to?from+' → '+to:to;
         row.append(element('span',product),element('span',version),element('span',status));
         list.append(row);
       }
       const button=element('button',title);
       button.disabled=blocked;
       button.onclick=()=>{
         for(const el of controls.querySelectorAll('button'))el.disabled=true;
         window.changeVersion(i);
       };
       group.append(button,list);
       if(blocked)group.append(element('strong',reason||'平台检查未通过，已暂停此操作。'));
       return group;
     }));
   },{identity,current:store.current?.version,reports});
 }
 await page.exposeBinding('changeVersion',async({frame},index)=>{
   if(busy||frame!==page.mainFrame()||page.url()!=='about:blank'||!Number.isInteger(index)||!store.choices[index]||reports[index]?.blocked!==false)return;
   busy=true;
   const target=store.choices[index];
   try{
     const action=label(store,target);
     const proof=await store.change(target,progress);
     await refresh();
     ensure(store.current?.version===target.version,'目标版本未生效');
     const summary=proof?` · 地图投影 ${proof.projections}、编辑历史文件 ${proof.journals}、会话 ${proof.conversations}、共享策略 ${proof.policies}、直接成员 ${proof.members} 一致`:'';
     await progress(action+' 成功 · 已核对五项产品及智能体绑定'+summary);
   }catch(error){
     if(page.isClosed())return;
     const message=error.status?'平台拒绝请求 '+error.status:publicError(error);
     await progress('未完成 · '+message+' 请核对库存和操作记录后重新启动。');
   }finally{busy=false}
 });
 await refresh();
 await progress(reports.some(r=>r.blocked)?'只读检查未写入。请核对交付包及平台权限，重新打开后复检。':
   store.pending?'有未完成操作，请核对后继续。':store.current?'版本切换保留原实例，写入前再次预检。':'应用将在依赖安装和智能体绑定后预检。');
}

async function launch(){
 const [origin,login,domain,dir,...extra]=process.argv.slice(2);
 ensure(origin&&login&&domain&&dir&&!extra.length,'用法 node plugin/installer.mjs 站点 账号 域标识 私有目录');
 const {api}=await connect(origin,login,domain);
 const browser=await chromium.launch({channel:'chrome',headless:false});
 try{
   const page=await browser.newPage({viewport:{width:780,height:480}});
   await showInstaller(page,{origin,login,domain,folder:resolve(dir),api});
   await page.waitForEvent('close',{timeout:0});
 }finally{await browser.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 launch().catch(error=>{console.error('安装入口启动失败',publicError(error));process.exitCode=1});
