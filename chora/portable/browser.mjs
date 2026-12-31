import {seedRun,coverageAttachments,ingest,bindInPage} from '../evaluation/inline-attachments.mjs';
const fast=process.argv.includes('--fast');
const direct=fast&&process.argv.includes('--deliver');
function retrievalRows(question){
 const match=question.match(/不超过(800|1000)米/);
 assert(match);
 const {groups,percent}=coverage(sample,Number(match[1]));
 return groups.map(g=>({...g,coveragePercent:percent}));
}
const collision=process.argv.includes('--collision');
import {verifyAnalysis,verifyRoadSample} from './result-browser.mjs';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
import {exercise,fixture} from '../evaluation/geo-harness.mjs';
import {delta} from '../examples/retail/model.mjs';
import {parseReference,entryRoot} from './protocol.mjs';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {catalogue,navigation,editorFixture} from './catalogue-fixture.mjs';
import {nativeFixture} from './native-fixture.mjs';
import {scoped} from '../src/multi/model.mjs';
import {cases} from '../evaluation/geo-natural-cases.mjs';
import {coverage,verifyUpdate} from '../evaluation/geo-natural-data.mjs';
import {createHash as hashNaturalPreview} from 'node:crypto';
let native,naturalPreview,blockRead=false;
async function previewFixture(result,read){
 const [body,file]=await Promise.all([read(result.path),read(ref.path)]);
 assert.equal(result.delivery.match(/\]\(/g)?.length,1);
 assert(result.delivery.includes(result.present.target)&&!result.delivery.includes(result.path));
 naturalPreview={path:result.path,body,sha256:hashNaturalPreview('sha256').update(body).digest('hex')};
 attachment=JSON.parse(file);
}
const [output,dataDir]=process.argv.slice(2);
const directory=resolve(output);
const components=JSON.parse(await readFile(join(directory,'chora-editor/components.json'),'utf8'));
const {panel:{manifest}}=JSON.parse(await readFile(join(directory,'registration.json'),'utf8'));
const packages=resolve(process.env.OP??'../OntoPlato/ontomato','packages');
const shell=await build({stdin:{resolveDir:packages,contents:`
 export {pageContextLine,writtenText} from './contracts/src/page-context.ts';
 export {presentRequestSchema} from './contracts/src/agent-presentation.ts';
 export {createPanelState} from './panel-runtime/src/core/state.ts';
`},bundle:true,format:'esm',write:false,external:['vue']});
// Use the unmodified upstream package loader, including its import.meta URL
// and data-module rewrites. Only the host-owned SDK imports are test ports.
const loader=await build({
 entryPoints:[join(packages,'panel-runtime/src/core/component-packages.ts')],
 bundle:true,format:'esm',write:false,external:['vue'],plugins:[{name:'host-ports',setup(b){
   b.onResolve({filter:/^\.\.?\/(panel-entry|member|sdk-catalog|unavailable-template-component)$/},args=>{
     if(!args.importer.endsWith('/core/component-packages.ts'))return;
     const path='@ontomato/sdk/panel';
     return {path,external:true};
   });
 }}]
});
const sample=JSON.parse(await readFile(join(dataDir,'retail.json'),'utf8'));
const cls=delta.classDefs.find(c=>c.name==='retail_demand');
const rows=sample[cls.name];
let data=fixture([{className:cls.name,classDesc:cls.showName,attrs:cls.attrs.map(a=>({
 name:a.name,type:a.type,attrDesc:a.desc,primaryKey:a.primaryKey})),rows}]);
const source={source:cls.name,where:'covered_base',equals:0};
const replay=process.argv.includes('--wangjing');
const question=replay
 ?'在望京商圈，按现有网点 800 米服务半径，地图上只展示还没覆盖到的需求网格。告诉我有多少个网格、每天还有多少潜在需求未覆盖。用地理编辑器在对话旁打开，保留矩形圈选和这两个指标。只预览，不保存草稿，不发布。'
 :'在望京商圈，按现有网点 800 米服务半径，地图上只展示还没覆盖到的需求网格。只预览，不保存草稿，不发布。';
const layer=replay?{id:'uncoveredGrids',name:'未覆盖需求网格'}:{id:'dots',name:'未覆盖网格'};
const editedTitle=replay?'望京商圈 · 800 米服务盲区复核':'望京商圈 · 盲区复核';
const exact=replay?'只把「未覆盖需求网格」图层（uncoveredGrids）的颜色改为蓝色，保留当前手动修改的标题和两个指标，不改动其他内容'
 :'只把「未覆盖网格」图层（dots）的颜色改为蓝色，保留当前手动修改的标题和两个指标，不改动其他内容';
const config={title:'望京商圈 · 未覆盖需求网格',sources:[cls.name],app:{},
 layers:[{...source,type:'Point',...layer}],nodes:[
   {...source,id:'count',name:'网格数',component:'ChoraFormula',config:{operation:'COUNT'}},
   {...source,id:'demand',name:'潜在需求（单/日）',component:'ChoraFormula',config:{operation:'SUM',measure:'demand_day'}}]};
const items=new Map(),writes=[],errors=[],reports=[];
const who={domainId:'local',id:'tester'};
editorFixture(items);
const create=catalogue(items,writes,who);
let attachment,ref,formal,deny=false,forbidden=false,currentQuestion,currentRun,denyAppWrite=false;
function service(path,method,body){
 if(path==='/api/data-query/user/getCur')return {data:who};
 if(!native&&path==='/api/dashboards')return {data:[]};
 if(!native&&path==='/api/assistant/agents')return {agents:[{id:'00000000-0000-4000-8000-000000000001',name:'地理 Chora',enabled:true}]};
 if(path==='/api/data-query/platform/applications?purpose=navigation')return navigation(items,!forbidden);
 if(native&&(path.startsWith('/api/dashboards')||path==='/api/assistant/agents'||path.startsWith('/api/assistant/sessions?')||
    path.startsWith('/api/assistant/sessions/'+native.state.session+'/artifacts/')||path.includes('/runs/'+native.state.run+'/artifacts/resolve?')||
    path.endsWith('/runs/'+native.state.run)&&native.state.run!==currentRun))return native.service(path,method,body);
 if(native&&[...native.archive.keys()].some(key=>path.includes('/runs/'+key)))return native.service(path,method,body);
 if(path.startsWith('/api/assistant/')){
   const prefix='/api/assistant/sessions/'+ref.session;
   if(path===prefix+'/runs/'+currentRun&&currentQuestion)return {
     run:{sessionId:ref.session,id:currentRun,status:'running'},artifacts:native?.state.files??[],
     messages:[{runId:currentRun,message:{role:'user',content:currentQuestion}}]
   };
   if(path===prefix+'/runs/'+ref.run+'/artifacts/resolve?path='+encodeURIComponent(ref.path))
     return {artifact:{sessionId:ref.session,runId:ref.run,id:'file',sha256:ref.sha,path:ref.path}};
   assert.equal(path,prefix+'/artifacts/file/content');
   return attachment;
 }
 if(path.startsWith('/api/panel-operations/')||path.startsWith('/api/app-builder/projects/')){
   const reply=create(path,method,body);
   if(reply.outcome)formal=reply.outcome.data.id;
   return reply;
 }
 if(path.startsWith(entryRoot)){
   if(path.startsWith(entryRoot+'resolve-entry?'))return {data:{applicationId:navigation(items,true).data[0].id}};
   assert.equal(method,'GET');
   return items.get(path);
 }
 if(path.startsWith('/api/product-projections?')){
   return {items:[...items.values()].filter(a=>a.projection).map(({projection:p})=>({
     id:p.id,componentId:p.componentId,ownerId:p.ownerId,editable:p.editable&&!forbidden,name:p.name,revision:p.revision})),nextCursor:null};
 }
 if(path.startsWith('/api/data-query/'))return data(path.slice('/api/data-query'.length),body).body;
 assert(/^\/api\/product-(panels|projections)\//.test(path),path);
 const kind=path.includes('panels')?'panel':'projection';
 if(method==='PUT'){
   const old=items.get(path)?.[kind];
   assert.equal(old?.revision??0,body.revision);
   assert(!JSON.stringify(body).includes('"datasets"'));
   writes.push(path);
   items.set(path,{[kind]:{...body,id:path.split('/').at(-1),domainId:who.domainId,ownerId:who.id,editable:true,revision:body.revision+1}});
 }
 return items.get(path);
}
function pageHtml(live){
 const name=live?'ChoraPublishedMap':'ChoraMapEditor';
 const projection=live?[...items].find(([k])=>k.endsWith('-live'))[1].projection:{};
 return `<!doctype html><html lang="zh"><meta charset="utf-8"><style>body{margin:0}</style>
 <script type="importmap">{"imports":{"vue":"/vue.js","@ontomato/sdk/panel":"/ports.mjs"}}</script>
 <div id="page"></div><script type="module">
 import {createApp} from 'vue';import {packageComponent} from './loader.mjs';
 import {createPanelState,pageContextLine,writtenText,presentRequestSchema} from './shell.mjs';
 const sourceRef=new URLSearchParams(location.hash.split('?')[1]||location.search).get('sourceRef');
 const panel=createPanelState(${JSON.stringify(manifest)},{sourceRef}),inputs=panel.values;
 const target=()=>${JSON.stringify(navigation(items,true).data[0].panelUses[0].path)}+'?sourceRef='+inputs.value.sourceRef;
 window.reportState=(key,value)=>{panel.set(key,value);window.state=JSON.parse(inputs.value.editorState)};
 window.changePage=async patch=>{
   panel.setState(patch);
   window.state=JSON.parse(inputs.value.editorState);
   history.replaceState(null,'','?'+new URLSearchParams(panel.deepLinkable()));
   return {ok:true};
 };
 window.propose=proposal=>panel.setState(presentRequestSchema.parse({target:target(),state:{proposal}}).state);
 window.followup=(text,carriesPage=true)=>{
   const prompts={page:({label,url})=>'当前页面：'+label+'（'+url+'）',pageAddress:url=>'当前页面：'+url,
     selection:s=>'选中的：'+s,state:s=>'页面状态：'+s,file:({label,path})=>'当前文件：'+label+'（'+path+'）',closed:'当前页面：已关闭'};
   const line=pageContextLine({label:'地理可视化',url:target(),selection:[],state:inputs.value},prompts,carriesPage);
   const full=text+String.fromCharCode(10).repeat(2)+line;
   if(writtenText(full,prompts)!==text)throw Error('页面上下文未能还原问题');
   return full;
 };
 window.member={inputs,key:'map',projection:${JSON.stringify(projection)},data:{read:async()=>{
 const rows=(await (await fetch('/viewer-data')).json()).map(fields=>({primaryKey:fields.id,fields}));
 return {status:'ready',value:{rows,total:rows.length}}}}};
 const component=await packageComponent('chora-editor:${name}',{resolve:async()=>({
   name:'chora-editor',components:${JSON.stringify(components)},entries:{'chora-editor':'editor.mjs'},
   artifactRoot:'/',version:'test',digest:'test'})});
 const app=createApp(component);
 app.provide('choraPreviewMapStyle',{version:8,sources:{},layers:[{id:'base',type:'background',paint:{'background-color':'#e4ecee'}}]});
 app.mount('#page');
 // The real panel host unmounts on navigation. Dispose the two WebGL maps in the fixture too.
 window.addEventListener('pagehide',e=>{if(!e.persisted)app.unmount()},{once:true});
 </script></html>`;
}
async function respond(route){
 const req=route.request(),url=new URL(req.url());
 if(url.origin+'/'!==root)return route.abort();
 const part=url.pathname.slice(1);
 if(!part||part==='live')return route.fulfill({contentType:'text/html',body:pageHtml(part==='live')});
 if(part==='loader.mjs')return route.fulfill({contentType:'text/javascript',body:loader.outputFiles[0].text});
 if(part==='shell.mjs')return route.fulfill({contentType:'text/javascript',body:shell.outputFiles[0].text});
 if(part==='ports.mjs')return route.fulfill({contentType:'text/javascript',body:'export function unavailableTemplateComponent(name){return ()=>{throw Error("Unavailable "+name)}};export const getPanelSdkCatalog=()=>({officialModuleLoaders:{}});export const useMember=()=>window.member,usePanelContext=()=>({instance:{requestStateChange:window.changePage,output:(m,k,v)=>window.reportState(k,v)}});'});
 if(part==='viewer-data')return route.fulfill({json:rows.map(row=>
   Object.fromEntries(Object.entries(row).map(([key,value])=>[key,value==null?'':String(value)])))});
 if(['vue.js','editor.mjs','chora-react.mjs','site/libre.css'].includes(part))return route.fulfill({
   path:part==='vue.js'?join(packages,'panel-runtime/node_modules/vue/dist/vue.esm-browser.prod.js'):join(directory,'chora-editor/dist',part),
   contentType:part.endsWith('.css')?'text/css':'text/javascript'});
 if(!part.startsWith('api/'))return route.abort();
 if(deny&&part.includes('artifacts/'))return route.fulfill({status:403,json:{}});
 if(blockRead&&part.endsWith('/getWholeClassDataByPage'))return route.fulfill({status:403,json:{}});
 if(denyAppWrite&&req.method()==='PUT'&&part.startsWith('api/product-projections/chora-board-'))
   return route.fulfill({status:403,json:{}});
 try{
   if(naturalPreview){
     const base='/api/assistant/sessions/'+ref.session;
     const {path,sha256,body}=naturalPreview;
     if(url.pathname===base+'/runs/'+ref.run+'/artifacts/resolve'&&url.searchParams.get('path')===path)
       return route.fulfill({json:{artifact:{sessionId:ref.session,runId:ref.run,id:'natural',path,sha256,createdAt:'2026-12-15T04:53:04Z'}}});
     if(url.pathname===base+'/artifacts/natural/content')return route.fulfill({body,contentType:'text/plain'});
   }
   const value=service(url.pathname+url.search,req.method(),req.postDataJSON());
   return route.fulfill({status:value?200:404,json:value??{}});
 }catch(e){errors.push(e.message);return route.fulfill({status:500,json:{}})}
}
async function commit(page,runInTurn,text,carriesPage=true,tools){
 await page.waitForFunction(()=>!!window.state?.version);
 currentQuestion=await page.evaluate(([text,carry])=>window.followup(text,carry),[text,carriesPage]);
 const cmd=direct&&tools?await runInTurn(currentQuestion,'deliver'):await runInTurn(currentQuestion,'commit',await page.evaluate(()=>window.state.version));
 const {session,run}=JSON.parse(cmd.state.proposal);
 assert.equal(session,ref.session);
 assert.notEqual(run,ref.run);
 assert.notEqual(run,currentRun);
 currentRun=run;
 if(JSON.parse(cmd.state.proposal).action==='native'){
   native=nativeFixture(session,run);
   if(text===cases.followup){
     if(tools)coverageAttachments(native.state);
     const {groups,percent}=coverage(sample,800);
     native.state.data.rows=groups.map(g=>({...g,coveragePercent:percent}));
   }
 }
 await page.evaluate(value=>window.propose(value),cmd.state.proposal);
 if(tools)await bindInPage(page,native.state,currentQuestion,tools);
 await page.waitForFunction(id=>window.state.receipt?.run===id&&window.state.receipt.status!=='pending',run);
 const receipt=await page.evaluate(()=>window.state.receipt);
 assert.equal(receipt.status,'success',receipt.reason);
 return receipt;
}
async function rejectUnauthorized(page,runInTurn){
 const count=writes.length;
 const version=await page.evaluate(()=>window.state.version);
 const preview=await page.evaluate(()=>window.followup('只预览，不保存，不发布'));
 await assert.rejects(runInTurn(preview,'commit',version),/明确要求/);
 // A changed proposal or a stale observation cannot substitute for the actual run text.
 const original=await page.evaluate(()=>window.followup('发布到仪表盘'));
 const {state}=await runInTurn(original,'commit',version);
 currentRun=JSON.parse(state.proposal).run;
 currentQuestion=preview;
 await page.evaluate(value=>window.propose(value),state.proposal);
 await page.waitForFunction(id=>window.state.receipt?.run===id&&window.state.receipt.status==='rejected',currentRun);
 assert.match(await page.evaluate(()=>window.state.receipt.reason),/未授权/);
 await page.evaluate(value=>window.propose(value+' '),state.proposal);
 await page.getByText('此请求已处理。').waitFor();
 assert.equal(writes.length,count);
}
const formatNumber=v=>v.toLocaleString('zh-CN',{maximumFractionDigits:2});
async function selectWest(page){
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await click('定位数据');
 await click('矩形圈选');
 const area=page.locator('.rectangle-input');
 await area.scrollIntoViewIfNeeded();
 const {x,y,width,height}=await area.boundingBox();
 // North-up, unpitched bounds. Split between two actual longitudes to avoid boundary rounding.
 const source=rows.filter(r=>r.covered_base===0);
 const xValues=source.map(r=>r.longitude);
 const yValues=source.map(r=>Math.asinh(Math.tan(r.latitude*Math.PI/180))*180/Math.PI);
 const span=a=>Math.max(...a)-Math.min(...a);
 const scale=Math.min((width-88)/span(xValues),(height-88)/span(yValues),512*2**16/360);
 const center=(Math.max(...xValues)+Math.min(...xValues))/2;
 const split=(Math.max(...xValues.filter(v=>v<center))+Math.min(...xValues.filter(v=>v>=center)))/2;
 await page.mouse.move(x+4,y+4);await page.mouse.down();
 await page.mouse.move(x+width/2+(split-center)*scale,y+height-4,{steps:7});await page.mouse.up();
 const hit=source.filter(r=>r.longitude<split);
 assert(hit.length>0&&hit.length<source.length);
 const demand=hit.reduce((total,r)=>total+r.demand_day,0);
 await page.locator('[data-widget="count"][data-count="'+hit.length+'"]').waitFor();
 await page.locator('[data-widget="demand"]').getByText(formatNumber(demand),{exact:true}).waitFor();
 return {count:hit.length,demand};
}
async function mobile(page,name){
 const size=page.viewportSize();
 await page.setViewportSize({width:390,height:812});
 await page.evaluate(()=>window.scrollTo(0,0));
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
 const library=await page.locator('.ce-library').count();
 if(library){
   assert.equal(await page.getByRole('heading',{name:'数字孪生应用'}).count(),1);
   assert(await page.evaluate(()=>!document.elementFromPoint(20,760)?.closest('.ce-library header')));
 }
 await page.screenshot({path:join(directory,name+'.png'),fullPage:!library});
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
 await page.setViewportSize(size);
}
async function savedApplication(page,href){
 const card=page.locator('article[aria-current=true]');
 await page.getByRole('heading',{name:'数字孪生应用',exact:true}).waitFor();
 await card.getByText('已保存',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:/^数字孪生应用/}).getAttribute('aria-pressed'),'true');
 const link=card.getByRole('link',{name:/打开应用/});
 assert.equal(await link.getAttribute('href'),href+'&standalone=1');
 assert.equal(await link.getAttribute('target'),'_blank');
 assert.equal(await link.getAttribute('rel'),'noopener');
 assert.equal(await card.getByRole('link',{name:/继续编辑/}).getAttribute('target'),null);
 assert.equal(await card.getByRole('link',{name:/继续编辑/}).getAttribute('href'),href.replace('board-','draft-'));
 assert.equal(new URL(page.url()).search,href.slice(href.indexOf('?')).replace('board-','apps-'));
 assert.equal(await page.evaluate(()=>window.state.screen),'apps');
 assert.equal(await page.evaluate(()=>window.state.version),undefined);
 assert(!/应用内仪表盘|应用内看板/.test(await page.locator('body').innerText()));
}
async function checkStandalone(page,path,title){
 const original=page.url(),search=page.getByRole('searchbox');
 await search.fill(title);
 const [tab]=await Promise.all([page.context().waitForEvent('page',{timeout:8000}),
   page.getByRole('link',{name:/打开应用/}).click()]);
 tab.setDefaultTimeout(8000);
 try{
   const ready=()=>tab.getByRole('heading',{name:title,exact:true}).waitFor();
   await ready();
   assert.equal(new URL(tab.url()).hash,'#'+path+'&standalone=1');
   assert(await tab.evaluate(()=>window.opener===null));
   await tab.reload();await ready();
   assert.equal(await tab.title(),title);
   assert.equal(await tab.getByRole('link',{name:'数字孪生应用'}).count(),0);
   await tab.getByRole('button',{name:'更多操作'}).click();
   assert.equal(await tab.getByRole('link',{name:'进入编辑'}).getAttribute('href'),'#'+path.replace('board-','draft-'));
   await tab.keyboard.press('Escape');
   const copy=tab.getByRole('button',{name:'复制应用链接'});
   await tab.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
     value:{writeText:async value=>{window.copied=value}}}));
   await copy.click();
   await tab.getByText('已复制链接',{exact:true}).waitFor();
   assert.equal(await tab.evaluate(()=>window.copied),root+'#'+path+'&standalone=1');
   await tab.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
   await tab.getByRole('button',{name:'复制应用链接'}).click();
   assert.equal(await tab.getByLabel('应用链接',{exact:true}).inputValue(),root+'#'+path+'&standalone=1');
   await tab.goto('about:blank');
   await tab.goto(root+'#'+path+'&standalone=1');await ready();
   await tab.getByRole('button',{name:'刷新数据'}).click();
   await ready();assert.equal(await tab.title(),title);
   await tab.locator('.maplibregl-canvas').first().waitFor();
   await tab.screenshot({path:join(directory,'standalone.png')});
   reports.push({newTab:true,standalone:true,restore:true,clipboardPort:true,manualCopy:true});
 }finally{await tab.close()}
 assert.equal(page.url(),original);
 assert.equal(await search.inputValue(),title);
 await search.fill('');
}
async function checkComparison(browser,folder){
 const {version}=JSON.parse(await readFile(join(directory,'chora-editor/package.json'),'utf8'));
 const [html,schema]=await Promise.all(['preview1-0.html','fields.json'].map(f=>readFile(join(folder,f),'utf8')));
 const saved=JSON.parse(html.match(/id="composition">([\s\S]*?)<\/script>/)[1]);
 const [plans,flows]=saved.sources;
 const columns=JSON.parse(schema);
 const tables=saved.sources.map(s=>({className:s.type,classDesc:s.name,rows:saved.datasets[s.id].rows,
   attrs:columns.find(c=>c.name===s.type).attrs.map(a=>({...a,primaryKey:s.key===a.name}))}));
 data=fixture(tables,[{name:'plan_flow',type:'fk',fromclass:flows.type,toclass:plans.type,fromField:'plan_id',toField:plans.key}]);
 const compare={source:plans.type,flow:flows.type,left:'R800_BASE',right:'R800_BH',
   metrics:['blind_day','demand_pct','gain_day'],labelField:'name',flagField:'feasible'};
 const q='对比两张地图，分别用下拉框切换选址方案，同步视角和动态飞线，只预览。';
 await exercise(directory,data,async({run,snapshot})=>{
   const legacy=await run(q,'create',{title:'旧组件兼容',compare});
   assert(legacy.editorUnavailable&&!legacy.present&&!legacy.draft);
   assert(legacy.delivery.includes(legacy.path)&&legacy.delivery.includes('1.0.3'));
   assert.equal((await snapshot(legacy)).nodes.filter(n=>n.config.initialValue!==undefined).length,2);
 },{editor:true,editorVersion:'1.0.2'});
 await exercise(directory,data,async({run,runInTurn,read})=>{
   const result=await run(q,'create',{title:'方案对比',compare});
   assert(result.present&&!result.draft,result.delivery);
   ref=parseReference(result.present.target.split('=')[1]);
   await previewFixture(result,read);
   const pages=[];
   const full=data;
   data=(path,body)=>{
     const reply=full(path,body);
     if(path==='/data/getWholeClassDataByPage'){
       const {classname,pagenum,pagecount}=body;
       const payload=reply.body.data;
       pages.push([classname,pagenum,pagecount]);
       payload.total_page=Math.ceil(payload.total_count/pagecount);
       payload.data=payload.data.slice((pagenum-1)*pagecount,pagenum*pagecount);
     }
     return reply;
   };
   const page=await browser.newPage({viewport:{width:1370,height:880}});
   page.setDefaultTimeout(12000);
   page.on('crash',()=>console.error('渲染器退出',pages.length,writes.length,errors.slice(-3)));
   page.on('console',msg=>{if(msg.type()==='error'&&!msg.text().includes('404'))console.error(msg.text().slice(0,110))});

   page.on('pageerror',e=>errors.push(e.message.slice(0,120)));
   const diagnose=async e=>{
     if(e.message.includes('crash'))throw e;
     console.error({errors,requests:pages.length,writes:writes.length,alerts:await page.getByRole('alert').allTextContents(),
       status:await page.getByRole('status').allTextContents(),receipt:await page.evaluate(()=>window.state?.receipt?.status)});
     throw e;
   };

   await page.goto(root+'?'+result.present.target.split('?')[1]);
   const left=page.getByLabel('左图 · 选址方案',{exact:true}),right=page.getByLabel('右图 · 选址方案',{exact:true});
   await left.or(page.getByRole('alert')).first().waitFor();
   assert.equal(await page.getByRole('alert').count(),0,(await page.locator('body').innerText()).slice(0,160));
   const verify=async key=>{
     assert.equal(await left.inputValue(),key);
     assert.equal(await right.inputValue(),compare.right);
     for(const [side,id] of [['left',key],['right',compare.right]]){
       const count=tables[1].rows.filter(f=>f.plan_id===id).length;
       await page.locator('[data-widget="'+side+'Count"][data-count="'+count+'"]').waitFor();
     }
   };
   await verify(compare.left);
   assert.equal(await left.locator('option').count(),tables[0].rows.length);
   await left.selectOption('R800_BD');await verify('R800_BD');
   await left.selectOption(compare.left);await verify(compare.left);
   assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
   reports.push({version,previousSelectorFallback:'1.0.2',plans:tables[0].rows.length,flows:tables[1].rows.length,left:[compare.left,'R800_BD',compare.left],right:compare.right,writes:0});
   const verifyRead=()=>{
     const expected=tables.flatMap((table,i)=>{
       const size=i===0?100:1000;
       return Array.from({length:Math.ceil(table.rows.length/size)},(_,j)=>[table.className,j+1,size]);
     });
     assert.deepEqual(pages.splice(0),expected);
     return expected.length;
   };
   const press=name=>page.getByRole('button',{name,exact:true}).click();
   const renderer=await page.locator('.maplibregl-canvas').first().evaluate(c=>{
     const gl=c.getContext('webgl2')||c.getContext('webgl');
     if(!gl)throw Error('地图缺少可用的 WebGL 上下文');
     const debug=gl.getExtension('WEBGL_debug_renderer_info');
     return debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'unknown';
   });
   console.log('renderer',renderer);
   assert.deepEqual(pages,[]);
   await page.getByText(/数据快照/).waitFor();
   await press('更多操作');await press('原始地图预览');
   const original=page.getByRole('dialog',{name:'原始地图预览'});
   const originalFrame=original.locator('iframe');
   await originalFrame.waitFor();
   assert.equal(await originalFrame.getAttribute('sandbox'),'allow-scripts');
   await original.frameLocator('iframe').locator('.mx-key-choice select').nth(1).waitFor();
   await press('关闭预览');await original.waitFor({state:'hidden'});
   assert.deepEqual(pages,[]);
   await press('编辑地图');
   const heading=page.getByLabel('地图标题');
   await heading.fill('临时标题');await heading.press('Tab');
   await left.selectOption('R800_BD');await verify('R800_BD');
   assert.deepEqual(pages,[]);
   blockRead=true;
   await press('刷新本体数据');await page.getByText(/本体刷新失败/).waitFor();
   assert.equal(await heading.inputValue(),'临时标题');
   await verify('R800_BD');assert.deepEqual(writes,[]);
   blockRead=false;
   await press('刷新本体数据');await page.locator('.ce-freshness').filter({hasText:/^本体数据/}).waitFor();
   const refreshPages=verifyRead();
   assert.equal(await heading.inputValue(),'临时标题');
   await verify('R800_BD');
   await press('撤销');assert.equal(await heading.inputValue(),'方案对比');
   await press('完成编辑');await verify(compare.left);
   assert.deepEqual(writes,[]);
   await press('保存草稿');await press('确认保存');
   await page.getByText(/已回读私有草稿 v1/).waitFor();
   const savePages=verifyRead();
   await left.selectOption('R800_BD');await verify('R800_BD');
   await press('发布');await page.getByLabel('发布位置').selectOption('native');
   const createButton=page.getByRole('button',{name:'创建仪表盘'});
   await createButton.or(page.getByRole('alert')).first().waitFor();
   assert.equal(await page.getByRole('alert').count(),0,(await page.locator('dialog').innerText()).slice(0,240));
   assert(await createButton.isEnabled());
   assert.equal(await page.getByLabel('取数智能体').count(),0);
   assert.equal(await page.getByLabel('取数会话').count(),0);
   const summary=page.getByRole('table',{name:'本次发布的指标'});
   const row=await summary.locator('tbody tr').last().locator('td').allTextContents();
   assert.deepEqual(row,['R800_BD',compare.right].map(key=>String(tables[1].rows.filter(f=>f.plan_id===key).length)));
   await page.screenshot({path:join(directory,'auto-preview.png')});
   await press('取消');
   assert.deepEqual(pages,[]);assert.equal(writes.length,1);
   await left.selectOption(compare.left);await verify(compare.left);
   reports.push({autoDashboardPreview:true,readsBeforeConfirm:0,writesBeforeConfirm:0,activeSelection:row});
   await press('发布');await press('确认发布');
   const link=page.getByRole('link',{name:'打开正式地图'});
   await link.waitFor();
   const publishPages=verifyRead();
   const target=await link.getAttribute('href');
   assert.equal(target,(await page.getByText('打开已存草稿').getAttribute('href')).replace('sourceRef=draft-','sourceRef=live-'));
   assert.equal(formal,undefined);assert.equal(writes.length,2);
   const before=writes.length;

   await page.reload();await link.waitFor().catch(diagnose);
   assert.equal(await link.getAttribute('href'),target);
   assert.equal(before,writes.length);assert.deepEqual(errors,[]);
   assert.deepEqual(pages,[]);
   await page.getByText(/数据快照/).waitFor();
   await press('刷新本体数据');await page.locator('.ce-freshness').filter({hasText:/^本体数据/}).waitFor();
   reports.push({openPages:0,originalPreview:true,editPages:0,failedRefreshRetainedEdit:true,
     refreshPages,savePages,publishPages,reopenPages:0,reopenRefreshPages:verifyRead(),linkRestored:true});
   await page.goto(root);
   const publishedLink=page.getByRole('link',{name:/查看地图/});
   await publishedLink.waitFor();
   assert.equal(await page.getByRole('article').count(),1);
   assert.equal(await publishedLink.getAttribute('href'),target);
   assert.equal(await page.getByRole('link',{name:/继续编辑/}).count(),1);
   await page.screenshot({path:join(directory,'library.png')});
   await page.goto(root+'?'+target.split('?')[1]);
   await page.getByRole('link',{name:'进入编辑'}).waitFor();
   await verify(compare.left);
   assert.equal(await page.getByRole('button',{name:'编辑地图'}).count(),0);
   assert.equal(before,writes.length);
   assert.deepEqual(errors,[]);
   await page.goto(root+'?'+target.split('?')[1].replace('live-','draft-'));
   await press('编辑地图');
   await page.locator('[data-layer=leftArc]').getByRole('button',{name:/^左图/}).click();
   await page.getByLabel('动画速度').waitFor();
   assert.equal(await page.evaluate(()=>window.state.active),'leftArc');
   await page.screenshot({path:join(directory,'edit-comparison.png')});
   await page.getByLabel('地图标题').fill('望京商圈 · 双图服务覆盖');
   await page.getByLabel('地图标题').press('Tab');
   await press('完成编辑');
   const receipt=await commit(page,runInTurn,'保存并发布到地理可视化').catch(diagnose);
   const failure=await page.locator('.ce-error').allTextContents();
   assert.deepEqual(failure,[]);
   assert.equal(receipt.action,'geo');
   assert.equal(receipt.published,target.slice(1));
   assert.equal(receipt.revision,2);
   assert.equal(writes.length,before+2);
   assert.equal(JSON.parse(items.get(writes[1]).projection.config.definition).title,'望京商圈 · 双图服务覆盖');
   assert.deepEqual(errors,[]);
   reports.push({currentPageCommit:true,revision:receipt.revision,registeredApps:0});
   await press('保存应用');
   assert.equal(await page.getByLabel('发布位置').count(),0);
   await page.screenshot({path:join(directory,'destination.png')});
   await press('确认保存');
   await savedApplication(page,target.replace('live-','board-')).catch(diagnose);
   const board=page.getByRole('link',{name:/打开应用/});
   await page.screenshot({path:join(directory,'published-tools.png')});
   const boardHref=await board.getAttribute('href');
   assert.equal(boardHref,target.replace('live-','board-')+'&standalone=1');
   assert.equal(writes.length,before+3);
   await page.reload();await board.waitFor();
   assert.equal(await page.getByText('已保存',{exact:true}).count(),0);
   assert.equal(await page.getByRole('article').count(),1);
   await page.goto(root+'?'+boardHref.split('?')[1]);
   await page.getByText('应用 v1',{exact:true}).waitFor();
   assert.equal(await page.getByRole('link',{name:'数字孪生应用'}).getAttribute('href'),target.replace('live-','apps-'));
   const compareWithSource=async key=>{
     const metrics=id=>{
       const row=tables[0].rows.find(r=>r[plans.key]===id);
       return [...compare.metrics.map(field=>row[field]),tables[1].rows.filter(f=>f.plan_id===id).length];
     };
     const a=metrics(key),b=metrics(compare.right);
     const diff=b.map((v,i)=>v-a[i]);
     const actual=await page.locator('[data-difference]').allTextContents();
     assert.deepEqual(actual,diff.map(d=>(d>0?'+':'')+formatNumber(d)));
     return actual;
   };
   await verify(compare.left);
   const base=await compareWithSource(compare.left);
   await left.selectOption(compare.right);await verify(compare.right);
   const same=await compareWithSource(compare.right);
   await press('重置筛选');await verify(compare.left);
   await compareWithSource(compare.left);
   await left.selectOption('R800_BD');await verify('R800_BD');
   const switched=await compareWithSource('R800_BD');
   await page.locator('.maplibregl-canvas').first().waitFor();
   await page.screenshot({path:join(directory,'dashboard.png')});
   await mobile(page,'dashboard-mobile');
   assert.equal(writes.length,before+3);
   await page.goto(root);
   await page.getByRole('link',{name:/打开应用/}).waitFor();
   assert.equal(await page.getByRole('article').count(),2);
   await page.getByRole('searchbox').fill('未匹配名称');
   await page.getByText('未找到匹配的地图。').waitFor();
   await page.getByRole('searchbox').fill('');
   await page.screenshot({path:join(directory,'library.png')});
   await page.getByRole('button',{name:/^数字孪生应用/}).click();
   assert.equal(await page.getByRole('article').count(),1);
   await page.setViewportSize({width:390,height:812});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   reports.push({dashboard:true,left:'R800_BD',right:compare.right,metrics:[...compare.metrics,'flows'],base,same,switched,reset:true,mobile:true});
   assert.deepEqual(errors,[]);
   await page.close();
 },{editor:true,editorVersion:version});
}
async function naturalReadback(map,dashboard){
 const live=[...items.values()].map(v=>v.projection).filter(p=>p?.id.endsWith('-live'));
 assert.equal(live.length,1);
 const plan=JSON.parse(live[0].config.definition);
 const views=scoped(plan,{[cls.name]:rows},[]);
 const gridIds=layer=>views[layer.id].rows.map(g=>g.id);
 const blind=plan.layers.find(l=>l.distanceBand.inside===false);
 const {board}=native.state;
 const [group]=board.groups;
 const cards=[...group.tables,...group.charts];
 const results=await Promise.all(cards.map(card=>native.api('/api/dashboards/query-card',
   {method:'POST',body:{dashboardId:board.id,cardId:card.id}})));
 const stats=results[0].data.rows;
 for(const response of results)assert.deepEqual(response.data.rows,stats);
 return {map,dashboard,maps:[map.split('=')[0]+'=live-'+live[0].id.slice(10,-5)],
   dashboards:['/dashboards?dashboardId='+board.id],revision:live[0].revision,
   cardIds:cards.map(c=>c.id),radius:blind.distanceBand.meters,blindIds:gridIds(blind),
   redIds:plan.layers.filter(l=>l.color==='#dc2626').flatMap(gridIds),percent:stats[0].coveragePercent,
   groups:stats.map(({status,count,demand})=>({status,count,demand}))};
}
async function exerciseUpdate(browser,result,runInTurn,tools){
 const page=await browser.newPage();
 page.setDefaultTimeout(10000);
 const address=root+'?'+result.draft.href.split('?')[1];
 const map=result.draft.href.replace('draft-','live-');
 try{
   await progressProbe(page);
   await page.goto(address);
   const linked=page.getByRole('link',{name:'打开平台仪表盘'});
   assert.equal(await linked.getAttribute('href'),'#'+result.published.path);
   await page.getByRole('button',{name:'发布',exact:true}).click();
   await page.getByRole('button',{name:'确认发布',exact:true}).click();
   await page.getByRole('dialog').waitFor({state:'hidden'});
   const before=await naturalReadback(map,result.published.path);
   if(direct)assert.equal(await page.evaluate(()=>window.state.linked),true,'手动发布后未立即回传关联状态');
   else {await page.reload();await page.waitForFunction(()=>!!window.state?.version)}
   currentQuestion=await page.evaluate(t=>window.followup(t),cases.update);
   const cmd=direct&&tools?await runInTurn(currentQuestion,'deliver'):await runInTurn(currentQuestion,'sync',await page.evaluate(()=>window.state.version));
   const {session,run}=JSON.parse(cmd.state.proposal);
   assert.equal(session,native.state.session);
   currentRun=run;ref={session,run:native.state.run};
   const {groups,percent}=coverage(sample,1000);
   native.advance(run,groups.map(g=>({...g,coveragePercent:percent})));
   if(tools)coverageAttachments(native.state);
   await page.evaluate(value=>window.propose(value),cmd.state.proposal);
   if(tools)await bindInPage(page,native.state,currentQuestion,tools);
   await page.waitForFunction(id=>window.state.receipt?.run===id&&window.state.receipt.status!=='pending',run);
   const receipt=await page.evaluate(()=>window.state.receipt);
   assert.equal(receipt.status,'success',receipt.reason);
   const after=await naturalReadback(receipt.published,receipt.dashboard);
   verifyUpdate(sample,{before,after});
   const progress=await page.evaluate(()=>window.progressLabels);
   assert(progress.some(m=>m.includes('更新图表 2 / 2')));
   assert(progress.some(m=>m.includes('正在更新正式地图')));
   await page.reload();
   assert.equal(await linked.getAttribute('href'),'#'+receipt.dashboard);
   await page.goto(root+'?'+receipt.published.split('?')[1]);
   await page.locator('.maplibregl-canvas').waitFor();
   await page.screenshot({path:join(directory,'natural-update.png')});
   reports.push({case:3,status:'isolated',groups,percent,revision:after.revision,cards:after.cardIds.length});
 }finally{await page.close()}
}
async function progressProbe(page){
 await page.addInitScript(()=>{
   window.progressLabels=[];
   new MutationObserver(()=>{
     const label=document.querySelector('.ce-publish-progress [role=status]')?.textContent;
     if(label&&label!==window.progressLabels.at(-1))window.progressLabels.push(label);
   }).observe(document,{childList:true,subtree:true,characterData:true});
 });
}
async function checkNatural(browser){
 const {groups,percent}=coverage(sample,800);
 const title='望京商圈 · 现有门店服务覆盖';
 const firstTitle=collision?title+'（2）':title;
 const secondTitle=collision?title+'（3）':title+'（2）';
 if(collision)items.set('/api/product-projections/chora-edit-'+'a'.repeat(32),{projection:{
   id:'chora-edit-'+'a'.repeat(32),name:title,componentId:'chora-editor:ChoraPublishedMap',
   editable:true,ownerId:who.id,domainId:who.domainId,revision:1
 }});
 const previewEndpoint=(path,body,method)=>{
   if(native&&(path.startsWith('/api/dashboards')||path.includes('/artifacts/')))return {body:native.service(path,method,body)};
   return data(path,body);
 };
 await exercise(directory,previewEndpoint,async({run,runInTurn,read,snapshot})=>{
   const found=await run(cases.preview,'discover');
   assert.equal(found.create.layers[0].distanceBand.meters,800);
   const result=await run(cases.preview,'create',{...found.create,title});
   assert(!result.draft&&!result.published&&result.present);
   ref=parseReference(result.present.target.split('=')[1]);
   await previewFixture(result,read);
   assert.deepEqual((await snapshot(result)).datasets[cls.name].rows.map(g=>g.id).sort(),rows.map(g=>g.id).sort());
   const page=await browser.newPage();
   page.setDefaultTimeout(10000);
   try{
     await progressProbe(page);
     await page.goto(root+'?'+result.present.target.split('?')[1]);
     await page.locator('.maplibregl-canvas').waitFor();
     assert.equal(writes.length,0);
     const receipt=await commit(page,runInTurn,cases.followup,true,fast?{run,read}:null);
     assert.equal(receipt.action,'native');
     assert.equal(receipt.published,'/dashboards?dashboardId='+native.state.board.id);
     assert.equal(receipt.revision,1);
     assert.equal(writes.length,1);
     assert.deepEqual(native.state.data.rows,groups.map(g=>({...g,coveragePercent:percent})));
     assert.equal(native.state.writes.length,3);
     await page.getByRole('link',{name:'打开平台仪表盘'}).waitFor();
     await page.screenshot({path:join(directory,'natural-followup.png')});
     if(collision&&fast){
       const board=native.state.board;
       const previous=board.id;
       const [group]=board.groups;
       group.charts=[];
       await page.getByRole('button',{name:'发布',exact:true}).click();
       await page.getByLabel('发布位置').selectOption('native');
       await page.getByRole('button',{name:'补齐图表'}).click();
       await page.getByRole('dialog').waitFor({state:'hidden'});
       assert.equal(board.id,previous);
       assert.equal(group.tables.length,1);
       assert.equal(group.charts.length,2);
       assert.deepEqual(native.state.writes.slice(3),['/api/dashboards/add-chart-file','/api/dashboards/add-chart-file']);
     }
     const countBeforeDenied=native.state.writes.length;
     // A preview saved only as a draft has no prior published map to replace.
     const version=await page.evaluate(()=>window.state.version);
     await assert.rejects(runInTurn(await page.evaluate(t=>window.followup(t),cases.update),'commit',version),/明确要求/);
     assert.equal(writes.length,1);
     assert.equal(native.state.writes.length,countBeforeDenied);
     const progress=await page.evaluate(()=>window.progressLabels);
     assert(progress.some(m=>m.includes(collision?'已区分同名成果':'保存新地图')));
     assert(progress.some(m=>m.includes('发布图表 2 / 2')));
     assert.equal(await page.locator('.ce-publish-progress').count(),0);
     reports.push({case:1,previewWrites:0,draft:receipt.revision,cards:3,progress});
   }catch(error){console.error((await page.locator('body').innerText()).slice(0,200),errors.slice(0,2));throw error}
   finally{naturalPreview=null;await page.close()}
 },{editor:true,...fast?{...direct?{retrievalRows}:{seedRun},runArtifacts:()=>native?.state.files??[]}:{} });
 const priorMap=structuredClone(items.get(writes[0]));
 const priorBoard=structuredClone(native.state.board);
 assert.equal(priorMap.projection.name,firstTitle);
 assert.equal(priorBoard.name,firstTitle);
 native=null;
 const endpoint=(path,body,method)=>{
   if(path==='/api/component-packages/chora-editor')return {body:{name:'chora-editor',version:manifestVersion}};
   const key=path.startsWith('/api/')?path:'/api/data-query'+path;
   const value=service(key,method,body);
   return value?{body:value}:{status:404,body:{}};
 };
 const {version:manifestVersion}=JSON.parse(await readFile(join(directory,'chora-editor/package.json'),'utf8'));
 await exercise(directory,endpoint,async({run,runInTurn,snapshot,read})=>{
   const found=await run(cases.create,'discover');
   assert.match(found.delivery,/--publish/);
   assert.match(found.next,/coveragePercent/);
   const prepared=direct?await run(cases.create,'deliver'):null;
   if(direct){
     assert.deepEqual(prepared.create,found.create);
     assert.equal(prepared.coveragePercent,percent);
     assert(!prepared.state);
   }
   const spec={...(prepared??found).create,title};
   const result=await run(cases.create,'create',spec,'--publish');
   if(fast){
     assert.equal(result.next,'geo finish '+result.draft.href.split('sourceRef=')[1],result.delivery);
     assert.equal(native.state.writes.length,1);
     await ingest(native.state,read);
     const monitor=await browser.newPage({viewport:{width:720,height:810}});
     currentRun=native.state.run;
     ref={session:native.state.session,run:currentRun};
     currentQuestion=cases.create;
     await monitor.goto(root+'?'+result.present.target.split('?')[1]);
     await monitor.locator('.ce-publish-progress').waitFor({timeout:8500});
     await monitor.screenshot({path:join(directory,'publishing.png')});
     const reply=await run(cases.create,'finish',result.next.split(' ')[2]);
     assert.match(reply.delivery,/打开平台仪表盘/);
     await monitor.getByRole('link',{name:'打开平台仪表盘'}).waitFor({timeout:8500});
     await monitor.close();
     Object.assign(result,reply);
   }
   assert.equal(result.published?.destination,'native',result.delivery);
   assert.equal(result.published.path,'/dashboards?dashboardId='+native.state.board.id);
   assert(result.delivery.includes(result.published.path));
   assert.equal(result.present.target,result.draft.href);
   assert.match(result.draft.href,/\/map\?sourceRef=draft-[a-f0-9]{32}$/);
   const reopened=await browser.newPage();
   try{
     await reopened.goto(root+'?'+result.present.target.split('?')[1]);
     await reopened.locator('.maplibregl-canvas').waitFor({timeout:10000});
     assert.equal(await reopened.evaluate(()=>window.state.title),secondTitle);
     assert.equal(native.state.board.name,secondTitle);
     assert.notEqual(native.state.board.id,priorBoard.id);
   }finally{await reopened.close()}
   assert.equal(result.draft.revision,1);
   assert.equal((await snapshot(result)).datasets[cls.name].rows.length,rows.length);
   assert.equal(writes.length,2);
   assert.notEqual(writes[0],writes[1]);
   for(const path of writes)assert.equal(items.get(path).projection.visibility,'private');
   assert.equal(native.state.writes.length,3);
   const {board}=native.state;
   const cards=[...board.groups[0].tables,...board.groups[0].charts];
   assert.equal(cards.length,3);
   for(const card of cards){
     const response=await native.api('/api/dashboards/query-card',{method:'POST',body:{dashboardId:board.id,cardId:card.id}});
     assert.deepEqual(response.data.rows,groups.map(g=>({...g,coveragePercent:percent})));
   }
   reports.push({case:2,draft:1,cards:3,groups,percent});
   await exerciseUpdate(browser,result,runInTurn,fast?{run,read}:null);
   assert.deepEqual(items.get(writes[0]),priorMap);
   assert.equal(items.get(writes[1]).projection.name,secondTitle);
   assert.equal(native.state.board.name,secondTitle);
 },{editor:'unified',...direct?{retrievalRows}:fast?{seedRun}:{},runArtifacts(session,run){
   if(!native){
     native=nativeFixture(session,run);
     if(fast)coverageAttachments(native.state);
     native.state.data.rows=groups.map(g=>({...g,coveragePercent:percent}));
   }
   return native.state.files;
 }});
 const updated=coverage(sample,1000);
 const index=process.argv.indexOf('--update-readback');
 if(index!==-1){
   const record=JSON.parse(await readFile(process.argv[index+1],'utf8'));
   verifyUpdate(sample,record);
   reports.push({case:3,status:'readback-verified',expected:updated.groups,percent:updated.percent});
 }
 assert.deepEqual(errors,[]);
}
// Serve the same fixture over a real loopback socket. Large data: module
// stack traces on intercepted requests can overwhelm Chromium's debugger.
const server=createServer(async(req,res)=>{
 try{
   let raw='';
   for await(const chunk of req)raw+=chunk;
   const url=new URL(req.url,root);
   if(req.headers.host!==url.host||url.origin+'/'!==root){res.writeHead(403).end();return}
   if(url.pathname==='/favicon.ico'){res.writeHead(204).end();return}
   const request={url:()=>url.href,method:()=>req.method,postDataJSON:()=>raw?JSON.parse(raw):null};
   await respond({request:()=>request,abort:()=>res.writeHead(404).end(),
     fulfill:async({status=200,contentType='application/json',body,json,path})=>{
       const value=path?await readFile(path):body??JSON.stringify(json);
       res.writeHead(status,{'Content-Type':contentType,'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:"});
       res.end(value);
     }});
 }catch(e){errors.push(e.message);res.writeHead(500).end()}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port+'/';
const browser=await chromium.launch({channel:process.argv.includes('--chrome')?'chrome':'msedge',headless:true,args:process.argv.includes('--metal')?['--use-angle=metal']:['--enable-unsafe-swiftshader']});
try{
 if(process.argv.includes('--analysis')){
   const {version}=JSON.parse(await readFile(join(directory,'chora-editor/package.json'),'utf8'));
   const test=process.argv.includes('--road-sample')?verifyRoadSample:verifyAnalysis;
   await test({directory,version,connect:async(endpoint,result,read)=>{
     data=endpoint;
     ref=parseReference(result.present.target.split('=')[1]);
     await previewFixture(result,read);
     const page=await browser.newPage({viewport:{width:900,height:820}});
     page.setDefaultTimeout(7000);
     page.on('pageerror',e=>errors.push(e.message.slice(0,140)));
     const go=async path=>{await page.goto('about:blank');await page.goto(root+path)};
     await go('#'+result.present.target);
     return {page,writes,go,errors};
   }},process.argv.at(-1));
   console.log('分析结果回放通过');
 }else if(process.argv.includes('--natural')){
   await checkNatural(browser);
   await writeFile(join(directory,'browser-natural.json'),JSON.stringify({mode:'isolated',cases,reports},null,2));
   console.log(reports);
   if(reports.some(r=>r.status==='blocked'))process.exitCode=1;
 }else if(process.argv.includes('--compare')){
   await checkComparison(browser,process.argv[process.argv.indexOf('--compare')+1]);
   await writeFile(join(directory,'browser-compare.json'),JSON.stringify(reports,null,2));console.log(reports);
 }else{
 await exercise(directory,data,async({run,runInTurn,files,snapshot,read})=>{
   const result=await run(question,'create',config,'--draft');
   assert(result.writeBlocked&&!result.draft&&result.present,result.delivery);
   const url=root+'?'+result.present.target.split('?')[1];
   ref=parseReference(result.present.target.split('=')[1]);
   assert((await files()).includes(ref.path));
   await previewFixture(result,read);
   const {datasets,...definition}=await snapshot(result);
   assert.deepEqual(attachment,definition);
   assert.equal(datasets.retail_demand.rows.length,204);
   const page=await browser.newPage({viewport:{width:960,height:780}});
   page.setDefaultTimeout(8000);

   page.on('pageerror',e=>errors.push(e.message.slice(0,140)));
   const btn=name=>page.getByRole('button',{name,exact:true});
   const click=name=>btn(name).click();
   const version=()=>page.evaluate(()=>window.state.version);
   const text=async()=>page.locator('body').innerText();
   try{
     deny=true;await page.goto(url);await page.getByRole('alert').waitFor();
     deny=false;await click('重新加载');await btn('编辑地图').waitFor();
     await page.locator('[data-widget=count][data-count="204"]').waitFor();
     await page.getByText(/8,?888/).first().waitFor();
     await page.locator('.maplibregl-canvas').waitFor();
     await page.screenshot({path:join(directory,'preview.png')});
     await click('保存应用');await click('取消');
     assert.equal(writes.length,0);
     const first=await version();
     await click('编辑地图');
     const title=page.getByLabel('地图标题');
     await title.fill(editedTitle);await title.press('Tab');
     const addLayer=page.getByRole('button',{name:'添加图层',exact:true});
     const toggle=page.getByText('添加图层与管理地图',{exact:true});
     await toggle.waitFor();
     assert.equal(await addLayer.isVisible(),false);
     await toggle.click();await addLayer.waitFor();await toggle.click();
     await page.screenshot({path:join(directory,'edit.png')});
     const color=()=>page.evaluate(()=>window.state.layers[0].color);
     const originalColor=await color();
     await click('绿色');assert.equal(await color(),'#188654');
     await click('撤销');assert.equal(await color(),originalColor);
     await click('重做');assert.equal(await color(),'#188654');
     await click('撤销');assert.equal(await color(),originalColor);
     await click('高级设置');await page.getByLabel('替换图层类型').waitFor();
     await click('常用');await mobile(page,'edit-mobile');
     assert.notEqual(first,await version());
     const status=()=>page.evaluate(()=>window.state.receipt?.status);
     const offer=async(v,text='将 '+layer.id+' 改为红色')=>{
       const reply=await runInTurn(await page.evaluate(t=>window.followup(t),text),'suggest',v,text);
       await page.evaluate(p=>window.propose(p),reply.state.proposal);
       assert.equal(await page.evaluate(()=>window.state.receipt?.run),JSON.parse(reply.state.proposal).run);
     };
     await offer(first);await page.getByText(/地图已变化/).first().waitFor();
     assert.equal(await status(),'rejected');
     const keep='只把当前图层改为红色，保留两个指标和矩形圈选';
     await offer(await version(),keep);
     await page.getByText(keep,{exact:true}).waitFor();
     assert.equal(await status(),'review');assert.equal(await color(),originalColor);
     await page.screenshot({path:join(directory,'review.png')});
     await click('取消');assert.equal(await status(),'cancelled');assert.equal(await color(),originalColor);
     if(replay){
       const request='只把当前图层「未覆盖需求网格」的符号颜色改为红色，保留标题、两个指标和矩形圈选，不要改动其他内容';
       await offer(await version(),request);
       assert.equal(await status(),'review');
       await page.getByText(request,{exact:true}).waitFor();
       await click('取消');assert.equal(await status(),'cancelled');
       assert.equal(await color(),originalColor);assert.equal(writes.length,0);
     }
     await click('完成编辑');
     const picked=await selectWest(page);
     await offer(await version(),exact);
     await page.getByText(exact,{exact:true}).waitFor();
     await click('应用建议');
     await page.waitForFunction(()=>window.state.layers[0].color==='#2169b4');
     assert.equal(await status(),'applied');
     assert.equal(await page.locator('[data-widget=count]').getAttribute('data-count'),String(picked.count));
     await click('清除选区');await click('编辑地图');
     assert.equal(await title.inputValue(),editedTitle);
     assert.equal(await page.evaluate(()=>window.state.charts.length),2);
     assert.equal(writes.length,0);
     await offer(await version(),keep);await click('应用建议');
     assert.equal(await title.inputValue(),editedTitle);
     await click('完成编辑');await click('保存草稿');await click('取消');assert.equal(writes.length,0);
     await click('保存草稿');await click('确认保存');await page.getByText(/已回读私有草稿/).waitFor();
     const href=await page.getByText('打开已存草稿').getAttribute('href');
     assert.equal(writes.length,1);
     const draft=()=>JSON.parse(items.get(writes[0]).projection.config.definition);
     assert.equal(draft().layers[0].color,'#d83a35');
     assert.equal(draft().title,editedTitle);
     deny=true;
     await page.goto(root+'?'+href.split('?')[1]);
     await click('发布');await click('确认发布');
     await page.getByText(/已核对正式地图 v1/).waitFor();
     const live=()=>JSON.parse(items.get(writes[1]).projection.config.definition);
     assert.deepEqual(live(),draft());
     await click('编辑地图');await title.fill(editedTitle+'（更新）');await title.press('Tab');
     await click('保存草稿');await click('确认保存');await page.getByText(/已回读私有草稿 v2/).waitFor();
     assert.notEqual(live().title,draft().title);
     await click('发布更新');await click('确认发布');await page.getByText(/已核对正式地图 v2/).waitFor();
     assert.deepEqual(live(),draft());
     await page.goto(root+'live');await page.getByText(live().title,{exact:true}).waitFor();
     await page.locator('[data-widget=count][data-count="204"]').waitFor();
     await page.getByText('8,888',{exact:true}).waitFor();
     assert.equal(await page.getByRole('link',{name:'进入编辑'}).getAttribute('href'),href);
     assert.equal(await btn('编辑地图').count(),0);
     await page.setViewportSize({width:390,height:800});
     await page.screenshot({path:join(directory,'live-mobile.png')});
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     forbidden=true;deny=false;await page.reload();await page.getByText('8,888',{exact:true}).waitFor();
     assert.equal(await page.getByRole('link',{name:'进入编辑'}).count(),0);
     await page.goto(url);await page.getByText(/仅查看/).waitFor();
     assert.equal(await btn('保存草稿').count(),0);
     assert.equal(await btn('保存应用').count(),0);
     assert.deepEqual(errors,[]);
     reports.push({rows:204,writes:writes.length,previewWrites:0,originalQuestion:question,proposal:exact,editedTitle,accessDenied:true,staleRejected:true,
       manualChangePreserved:true,proposalConfirmed:true,privateReopen:true,liveRevisions:[1,2],sdkBoundary:'native loader, page line, panel state and present schema, simulated transport'});
     forbidden=false;
     await page.setViewportSize({width:1120,height:860});
     await page.goto(root+'?'+href.split('?')[1]);await click('编辑地图');
     const newTitle=editedTitle+' · 选区分析';
     await title.fill(newTitle);await title.press('Tab');await click('完成编辑');
     await rejectUnauthorized(page,runInTurn);
     const save=await commit(page,runInTurn,'请保存当前地图，不发布');
     assert.equal(save.action,'save');assert.equal(save.revision,3);assert(!save.published);
     assert.equal(draft().title,newTitle);assert.equal(writes.length,5);
     deny=false;
     const platform=await commit(page,runInTurn,'保存并发布到仪表盘');
     assert.equal(platform.action,'native');
     assert.equal(platform.published,'/dashboards?dashboardId='+native.state.board.id);
     assert.equal(native.state.writes.length,3);
     assert.equal(writes.length,5);
     await page.getByRole('link',{name:'打开平台仪表盘'}).waitFor();
     await click('发布更新');
     await page.getByLabel('发布位置').selectOption('native');
     await btn('确认发布').waitFor();
     assert(await btn('确认发布').isDisabled());
     assert.equal(await page.getByLabel('取数智能体').count(),0);
     assert.equal(await page.getByLabel('取数会话').count(),0);
     await click('高级设置');
     await page.getByLabel('取数智能体').selectOption(native.state.agent);
     await page.getByLabel('取数会话').selectOption(native.state.session);
     await page.getByText('望京统计 · 2 行').waitFor();
     await page.screenshot({path:join(directory,'native.png')});
     await click('确认发布');
     await page.getByRole('dialog').waitFor({state:'hidden'});
     await page.getByText(/已发布到左侧仪表盘/).waitFor();
     assert.equal(native.state.writes.length,3);
     reports.push({native:true,cards:3,duplicateWrites:0});
     native=null;
     const board=await commit(page,runInTurn,'保存应用',false);
     assert.equal(board.action,'dashboard');assert.equal(board.publishedRevision,1);
     assert.equal(board.published,href.slice(1).replace('draft-','board-'));
     assert.equal(board.list,href.slice(1).replace('draft-','apps-'));
     await savedApplication(page,'#'+board.published);
     assert.deepEqual(await page.evaluate(()=>window.state.receipt),board);
     await page.screenshot({path:join(directory,'apps.png')});
     await mobile(page,'apps-mobile');
     await checkStandalone(page,board.published,newTitle);
     assert.equal(live().title,editedTitle+'（更新）');assert.equal(writes.length,6);
     await page.goto(root+'?'+board.published.split('?')[1]);
     await page.getByText('初始范围 8,888',{exact:true}).waitFor();
     await page.getByText(newTitle,{exact:true}).waitFor();
     const selected=await selectWest(page);
     await page.getByText('初始范围 204',{exact:true}).waitFor();
     for(const ratio of [selected.count/204,selected.demand/8888])
       await page.getByText('占 '+formatNumber(100*ratio)+'%',{exact:true}).first().waitFor();
     await page.screenshot({path:join(directory,'single-selection.png'),fullPage:true});
     await mobile(page,'single-mobile');
     await click('清除选区');
     await page.locator('[data-widget=count][data-count="204"]').waitFor();
     await page.getByText('8,888',{exact:true}).waitFor();
     assert.equal(writes.length,6);assert.deepEqual(errors,[]);
     await page.goto(root+'?'+href.split('?')[1]);
     await click('保存应用');await click('确认保存');
     await savedApplication(page,'#'+board.published);
     assert.equal(writes.length,6);
     await page.goto(root+'?'+href.split('?')[1]);
     const prior=await commit(page,runInTurn,'把当前地图发布到应用内仪表盘');
     await savedApplication(page,'#'+board.published);
     assert.equal(prior.publishedRevision,1);assert.equal(writes.length,6);
     await page.goto(root+'?'+href.split('?')[1]);await click('编辑地图');
     await title.fill(editedTitle+' · 新版');await title.press('Tab');
     await click('保存应用');await click('确认保存');
     await savedApplication(page,'#'+board.published);
     assert.equal(writes.length,8);
     assert.equal(writes[5],writes[7]);
     assert.equal(items.get(writes[7]).projection.revision,2);
     assert.equal(live().title,editedTitle+'（更新）');
     assert.equal(await page.getByRole('article').count(),1);
     const fresh=await runInTurn(question,'create',config);
     ref=parseReference(fresh.present.target.split('=')[1]);
     await previewFixture(fresh,read);
     await page.goto(root+'?'+fresh.present.target.split('?')[1]);
     await btn('保存应用').waitFor();assert.equal(await btn('发布').count(),0);
     await click('保存应用');await click('确认保存');
     await page.getByRole('heading',{name:'数字孪生应用'}).waitFor();
     const appUrl=await page.getByRole('article').first().getByRole('link',{name:/打开应用/}).getAttribute('href');
     assert.notEqual(appUrl,'#'+board.published+'&standalone=1');
     await savedApplication(page,appUrl.replace(/&standalone=1$/,''));
     assert.equal(writes.length,10);
     assert.equal(await page.getByRole('article').count(),2);
     await page.screenshot({path:join(directory,'twin-apps.png')});
     await mobile(page,'twin-apps-mobile');
     await page.getByRole('searchbox').fill('无匹配项');
     await page.getByText('未找到匹配的应用。').waitFor();
     await page.getByRole('searchbox').fill('');
     await page.goto(root+'?'+href.split('?')[1]);await click('编辑地图');
     await title.fill('保存被拒时保留草稿');await title.press('Tab');
     denyAppWrite=true;
     await click('保存应用');await click('确认保存');
     await page.getByText(/应用保存未确认/).waitFor();
     assert.equal(writes.length,11);
     assert.equal(draft().title,'保存被拒时保留草稿');
     assert.equal(items.get(writes[7]).projection.revision,2);
     assert.equal(await page.getByRole('heading',{name:'数字孪生应用'}).count(),0);
     assert.equal(await title.inputValue(),draft().title);
     denyAppWrite=false;
     assert.deepEqual(errors,[]);
     reports.push({directFromPreview:true,agentSave:true,listReceipt:true,appRevisions:[1,2],repeatWrites:0,legacyCommand:true,apps:2,deniedAppKeptDraft:true});
     reports.push({undoRedo:true,mobile:true,selectionPreserved:true,receipts:['rejected','review','cancelled','applied'],saveRevision:save.revision,
       publishedBoard:board.publishedRevision,geoUnaffected:true,selected,reset:true,selectionWrites:0,unauthorizedAndReplayWrites:0});
   }catch(e){console.error((await text()).slice(0,400),errors.slice(0,3));throw e}
 },{editor:true});
 await writeFile(join(directory,replay?'browser-wangjing.json':'browser.json'),JSON.stringify(reports,null,2));console.log(reports);
 }
}finally{server.close();await browser.close()}
