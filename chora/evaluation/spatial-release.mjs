// ADR-033, original campus release. Recompute expectations from this reader's
// current ontology. Never submit a prompt, write a draft or grant access.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {origin,loginEncryption} from '../platform/platform-api.mjs';
import {verifySharing,verifyWeb,waitForWorkbench} from './workbench-release.mjs';

const baseline=JSON.parse(await readFile(new URL('../../docs/verification/spatial-edit-20261213.json',import.meta.url)));
const {release,interaction}=baseline;
const columns={
  pump_demo_device:['id','name','longitude','latitude','alarm_state'],
  pump_demo_inspection:['id','pump_id','created_at','note','order_id'],
  pump_demo_order:['id','pump_id','status']
};
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const match=(a,b,reason)=>assert(isDeepStrictEqual(a,b),reason);
const button=(root,name)=>root.getByRole('button',{name,exact:true}).first();
const hourMs=3600000;
const hour=Date.parse('2026-12-11T09:00:00+08:00'); // ADR-033, interaction.timeWindow
const pump=interaction.order.pump;

export function fingerprint(type,rows){
  const keys=new Set();
  const values=rows.map(row=>{
    assert(typeof row.id==='string'&&row.id&&!keys.has(row.id),'对象主键缺失或重复');
    keys.add(row.id);
    return columns[type].map(key=>{
      assert(Object.hasOwn(row,key),'字段缺失 '+key);
      // DOMAIN.md: only non-empty order references are links. The SDK
      // serializes the ontology's null order_id as an empty string.
      if(key==='order_id'&&row[key]==='')return null;
      if(key==='created_at'){const t=Date.parse(row[key]);assert(Number.isFinite(t),'无效时间');return t}
      if(key==='longitude'||key==='latitude'){
        assert(String(row[key]??'').trim()&&Number.isFinite(Number(row[key])),'无效坐标');
        return Number(row[key]);
      }
      return row[key];
    });
  }).sort(([a],[b])=>a<b?-1:a>b?1:0);
  return {count:values.length,sha256:digest(values)};
}

async function readClass(api,classname){
  const rows=[];
  let total,pages,fields;
  for(let pagenum=1;;pagenum++){
    const result=await api('/api/data-query/data/getWholeClassDataByPage',{method:'POST',body:{classname,pagenum,pagecount:100}});
    const batch=Array.isArray(result.data)?result:result.data;
    assert(Array.isArray(batch.data)&&batch.cur_page===pagenum,'本体分页响应异常');
    if(pagenum===1){
      ({total_count:total,total_page:pages,readable_fields:fields}=batch);
      assert(Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(pages)&&pages>0&&pages<=total,'样本为空或分页信息异常');
      assert(Array.isArray(fields),'无可读字段信息');
    }
    match([batch.total_count,batch.total_page,batch.readable_fields],[total,pages,fields],'分页期间数据量或可见范围变化');
    assert(batch.data.length&&rows.length+batch.data.length<=total,'本体分页不完整');
    rows.push(...batch.data);
    if(pagenum===pages){assert.equal(rows.length,total);return rows}
  }
}

async function snapshot(api){
  const id=release.appId;
  const [version,{projection},entry,pkg,...tables]=await Promise.all([
    api('/api/app-builder/spatial/projects/'+id+'/versions'),api('/api/product-projections/'+id+'-map'),
    api('/api/data-query/platform/applications/resolve-entry?path='+encodeURIComponent(release.path)),
    api('/api/component-packages/chora'),...Object.keys(columns).map(type=>readClass(api,type))
  ]);
  assert.equal(entry.data.applicationId,id);
  assert.equal(version.status,'verified');
  assert.equal(version.last.commit,release.commit);
  assert.equal(version.revision,release.revision);
  assert.equal(projection.revision,release.revision);
  const plan=JSON.parse(projection.config.definition);
  assert.equal(plan.spatialProject,id);
  assert.equal(version.head,release.commit,'草稿已有新版本，请核对验收基线');
  match(plan,version.definition,'正式投影与草稿不同');
  assert(/^[a-f0-9]{64}$/.test(pkg.digest));
  const data=Object.fromEntries(Object.keys(columns).map((type,i)=>[type,fingerprint(type,tables[i])]));
  return {tables,proof:{appId:id,revision:version.revision,commit:version.last.commit,
    definitionSha256:digest(plan),mapVersion:pkg.version,mapDigest:pkg.digest,data}};
}

// A short first page may be followed by either a full replacement or more pages.
export function compareReads(expected,batches){
  const pending=new Map();
  for(const {status,value} of batches){
    assert(status==='ready'&&value?.rows?.length,'SDK 读取未就绪');
    const type=value.rows[0].className;
    assert(type==='pump_demo_device'||type==='pump_demo_inspection','意外的本体来源');
    const rows=value.rows.map(r=>{
      assert(r.className===type&&r.primaryKey===r.fields?.id,'SDK 对象身份不匹配');
      return r.fields;
    });
    if(value.total!=null)assert.equal(value.total,expected[type].count);
    const prior=pending.get(type)??[];
    assert(prior.length<expected[type].count,'同一轮中重复读取完整来源');
    pending.set(type,rows.length===expected[type].count?rows:[...prior,...rows]);
  }
  for(const type of ['pump_demo_device','pump_demo_inspection']){
    assert(pending.has(type),'未重新读取 '+type);
    match(fingerprint(type,pending.get(type)),expected[type],type+' 的 SDK 数据与本体不同');
  }
}

function observe(page,proof,isolated){
  const reads=[],details=[],errors=[],assets=new Set();
  const agentDirectory={blocked:0};
  const requests={assistant:0,workspaces:0,'app-builder':0};
  page.on('request',request=>{
    const u=new URL(request.url());
    const service=u.pathname.split('/');
    if(u.origin===origin&&service[1]==='api'&&Object.hasOwn(requests,service[2]))requests[service[2]]++;
  });
  page.on('pageerror',()=>errors.push('pageerror'));
  page.on('response',res=>{
    const u=new URL(res.url());
    if(u.origin!==origin)return;
    if(u.pathname==='/api/product-panels/read'){
      // The native object browser in the dialog uses the same endpoint
      // for its metadata and record, without a map source's rows array.
      const target=res.frame()===page.mainFrame()?reads:details;
      target.push(res.json().catch(()=>null));
    }
    if(res.ok()&&u.pathname.startsWith('/apps-sdk/component-packages/chora/'))assets.add(u.pathname);
  });
  const guard=async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.continue();
    if(url.pathname==='/api/assistant/agents'&&route.request().method()==='GET')agentDirectory.blocked++;
    else errors.push('请求会话、工作区、构建或其他助手接口');
    await route.abort();
  };
  return {
    start:()=>isolated?page.route(url=>/^\/api\/(assistant|workspaces|app-builder)(\/|$)/.test(url.pathname),guard):undefined,
    requests,
    checkDetail:async()=>{
      const replies=await Promise.all(details.splice(0));
      assert(replies.length&&replies.every(r=>r?.status==='ready'),'工单详情未完整读取');
      assert.equal(reads.length,0,'筛选或下钻过程中发生额外地图取数');
      return replies.length;
    },
    check:async()=>{
      const batches=await Promise.all(reads.splice(0));
      assert(batches.every(Boolean),'读取响应无法解析');
      compareReads(proof.data,batches);
      const prefix='/apps-sdk/component-packages/chora/'+proof.mapDigest+'/';
      assert(assets.has(prefix+'dist/multi.mjs')&&[...assets].every(p=>p.startsWith(prefix)),'浏览器加载的地图包与安装记录不一致');
      match(errors,[],'独立运行出现脚本错误或依赖工作区服务');
      return batches.length;
    },
    agentDirectory
  };
}

const stats=(devices,reports)=>[devices.length,reports.length,devices.filter(d=>d.alarm_state==='ALARM').length,new Set(reports.map(r=>r.pump_id)).size];
async function metrics(page,devices,reports){
  const expected=stats(devices,reports);
  await page.waitForFunction(numbers=>{
    const actual=[...document.querySelectorAll('[data-widget-type=ChoraFormula] .MuiTypography-root')].map(n=>Number(n.textContent));
    const tables=[...document.querySelectorAll('[data-widget-type=ChoraTable]')].map(t=>Number(t.dataset.count));
    return actual.length===numbers.length&&numbers.every((n,i)=>actual[i]===n)&&tables.length===2&&tables.every((n,i)=>n===numbers[i]);
  },expected);
  assert.equal(await page.locator('.mx [role=alert]').count(),0);
  return expected;
}

async function rectangle(page,devices){
  await button(page,'定位数据').click();
  await button(page,'矩形圈选').click();
  const area=page.locator('.rectangle-input');
  await area.scrollIntoViewIfNeeded();
  const {x,y,width,height}=await area.boundingBox();
  const lons=devices.map(d=>Number(d.longitude));
  const mercator=deg=>Math.asinh(Math.tan(deg*Math.PI/180))*180/Math.PI;
  const ys=devices.map(d=>mercator(Number(d.latitude)));
  // North-up MapLibre fit, matching src/multi/map.mjs fit().
  const span=a=>Math.max(...a)-Math.min(...a);
  const scale=Math.min((width-2*44)/span(lons),(height-2*44)/span(ys),512*2**16/360);
  const center=(Math.max(...lons)+Math.min(...lons))/2;
  const {center:left,middle:right}=interaction.geometry;
  const pixel=lon=>x+width/2+(lon-center)*scale;
  assert(pixel(left)>x&&pixel(right)<x+width,'原圈选范围超出当前视口');
  await page.mouse.move(pixel(left),y+5);
  await page.mouse.down();
  await page.mouse.move(pixel(right),y+height-5,{steps:10});
  await page.mouse.up();
  const picked=devices.filter(d=>d.longitude>=left&&d.longitude<=right);
  assert(picked.length&&picked.length<devices.length,'原圈选样本已变化');
  return picked;
}

async function drill(page,table,selected,orders){
  const id=interaction.order.id;
  const order=orders.find(o=>o.id===id);
  assert(order?.pump_id===pump&&selected.some(r=>r.order_id===id),'原工单关系不再成立');
  const state=async()=>Promise.all([page.locator('[data-control=hour]').inputValue(),page.locator('.mx-filters').innerText(),
    page.locator('[data-widget-type=ChoraTable] tbody tr').allTextContents()]);
  const before=await state();
  const links=await table.locator('tbody button').allTextContents();
  match(links.sort(),selected.map(r=>r.order_id).filter(Boolean).sort(),'工单关联不符');
  await button(table,id).click();
  const dialog=page.locator('.mx-detail[role=dialog]');
  await dialog.waitFor();
  assert.equal(decodeURIComponent(await dialog.locator('iframe').getAttribute('src')),'/#/browser/views?selected=pump_demo_order~'+id);
  const frame=dialog.frameLocator('iframe');
  for(const text of [id,pump,order.status])await frame.getByText(text,{exact:false}).first().waitFor();
  await button(dialog,'返回地图').click();
  await dialog.waitFor({state:'hidden'});
  match(await state(),before,'返回地图后筛选或行内容发生变化');
  return {id,pump,status:order.status,retained:true};
}

async function exercise(page,[devices,reports,orders],record){
  const times=page.locator('[data-control=hour]');
  const table=page.locator('[data-widget-type=ChoraTable]').last();
  const options=await times.locator('option[value]:not([value=""])').evaluateAll(os=>os.map(o=>[Number(o.value),Number(o.textContent.match(/· (\d+)/)?.[1])]));
  const inHour=(r,t)=>Date.parse(r.created_at)>=t&&Date.parse(r.created_at)<t+hourMs;
  assert.equal(new Set(options.map(([t])=>t)).size,options.length);
  assert.equal(options.reduce((sum,[,n])=>sum+n,0),reports.length);
  for(const [t,n] of options)assert.equal(n,reports.filter(r=>inHour(r,t)).length);
  record.hours=options.length;
  const picked=await rectangle(page,devices),ids=new Set(picked.map(d=>d.id));
  const local=reports.filter(r=>ids.has(r.pump_id));
  record.rectangle=await metrics(page,picked,local);
  await times.selectOption(String(hour));
  const both=local.filter(r=>inHour(r,hour));
  record.rectangleHour=await metrics(page,picked.filter(d=>both.some(r=>r.pump_id===d.id)),both);
  const visible=await table.locator('tbody tr').allTextContents();
  assert(visible.length===both.length&&both.every(r=>visible.some(row=>row.includes(r.id)&&row.includes(r.pump_id))),'时段明细不匹配');
  await page.locator('[data-widget-type=ChoraCategory]').getByText(pump,{exact:true}).first().click();
  const chosen=picked.filter(d=>d.id===pump),selected=both.filter(r=>r.pump_id===pump);
  record.chosen=await metrics(page,chosen,selected);
  record.order=await drill(page,table,selected,orders);
  record.returned=await metrics(page,chosen,selected);
  await button(page,'重置筛选').click();
  record.reset=await metrics(page,devices,reports);
  const alarms=devices.filter(d=>d.alarm_state==='ALARM');
  await page.locator('[data-widget-type=ChoraPie]').getByText('ALARM',{exact:true}).last().click();
  record.alarms=await metrics(page,alarms,reports.filter(r=>alarms.some(d=>d.id===r.pump_id)));
}

async function runRelease({page,api},stage,isolated){
  assert.equal(origin,'http://127.0.0.1:3000');
  stage('核对当前本体、发布版本与入口');
  const {proof,tables}=await snapshot(api);
  const monitor=observe(page,proof,isolated);
  await monitor.start();
  stage(isolated?'在助手与工作区接口不可用时打开正式页':'直接打开正式页');
  await page.goto(origin+baseline.standalone.href);
  await page.locator('.mx-canvas [data-ready=true]').first().waitFor();
  assert.equal(await page.locator('.mx h2').innerText(),release.title);
  assert.equal(await page.getByRole('button',{name:/编辑地图|保存地图|保存草稿/}).count(),0);
  const result={...proof,all:await metrics(page,tables[0],tables[1])};
  result.initialReads=await monitor.check();
  stage('实点圈选、时段、排行、原生工单、返回与饼图');
  await exercise(page,tables,result);
  result.detailReads=await monitor.checkDetail();
  stage('刷新并重新核验所有来源');
  await button(page,'刷新数据').click();
  result.refreshed=await metrics(page,tables[0],tables[1]);
  result.refreshReads=await monitor.check();
  match((await snapshot(api)).proof,proof,'验收期间正式版本或源数据发生变化');
  if(isolated){
    stage('核对独立模式下的助手与工作区请求');
    assert.equal(monitor.agentDirectory.blocked,0,'未点开助手时仍请求目录，请核对工作台 Web 版本');
    assert(Object.values(monitor.requests).every(n=>n===0),'独立模式存在额外的助手、工作区或构建请求');
  }
  return {...result,requests:{...monitor.requests},agentDirectory:{...monitor.agentDirectory},at:new Date().toISOString()};
}

export function verifyRelease(ctx,stage=()=>{}){
  return runRelease(ctx,stage,true);
}

export function compareVisits(normal,independent){
  const identity=run=>[run.appId,run.commit,run.revision,run.definitionSha256,run.mapVersion,run.mapDigest,run.data];
  match(identity(normal),identity(independent),'两次访问之间正式版本或数据已变化');
  for(const result of [normal,independent])
    match(result.requests,{assistant:0,workspaces:0,'app-builder':0},'查看正式应用时请求了助手、工作区或应用构建服务');
}

// Separate tabs prevent the injected failure from affecting the normal path.
// A normal result alone never satisfies the independent-use check.
export async function verifyBoth({page,api},stage,report){
  const live=await page.context().newPage();
  let normal;
  try{
    normal=await runRelease({page:live,api},s=>stage('正常访问 · '+s),false);
    report('normal',normal);
  }finally{await live.close()}
  const independent=await verifyRelease({page,api},s=>stage('独立运行 · '+s));
  stage('核对两轮正式版本与数据');
  compareVisits(normal,independent);
  report('independent',independent);
}

async function main(){
  let phase='检查本机地址和登录文件',browser;
  try{
    assert.equal(origin,'http://127.0.0.1:3000');
    assert(process.env.PUMP_ACCOUNT_FILE,'未提供凭据文件');
    const password=(await readFile(process.env.PUMP_ACCOUNT_FILE,'utf8')).trim();
    assert(password);
    phase='核对工作台服务路由';
    await waitForWorkbench(origin);
    phase='加载 Playwright 和 Edge';
    const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
    browser=await chromium.launch({channel:'msedge',args:['--no-proxy-server','--enable-unsafe-swiftshader']});
    const context=await browser.newContext({serviceWorkers:'block',locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1760,height:1160}});
    context.setDefaultTimeout(25000);
    const page=await context.newPage();
    phase='登录园区域';
    const domainId=process.env.CHORA_AUDIT_DOMAIN;
    assert(domainId&&process.env.CHORA_AUDIT_USER);
    const encrypt=await loginEncryption();
    const response=await page.request.post(origin+'/api/data-query/sso/doLogin',{maxRedirects:0,data:{
      domainId,loginCode:encrypt(process.env.CHORA_AUDIT_USER),password:encrypt(password)}});
    const {data}=await response.json();
    assert(data?.tk&&String(data.user?.domainId)===domainId);
    await page.goto(origin+'/#/login');
    await page.evaluate(({tk,user})=>{
      localStorage.setItem('data_agent_token',tk);
      localStorage.setItem('data_agent_user',JSON.stringify(user));
      localStorage.setItem('app-locale','zh-CN');
    },{tk:data.tk,user:data.user});
    const api=async(path,{method='GET',body}={})=>{
      assert(path.startsWith('/api/'));
      const res=await page.request.fetch(origin+path,{method,data:body,maxRedirects:0,headers:{tk:data.tk}});
      assert(res.ok());
      const value=await res.json();
      assert(value.success!==false);
      return value;
    };
    const report=(mode,result)=>console.log(JSON.stringify({mode,result}));
    // Keep collecting browser evidence even if a deployment check fails.
    const checks=[['sharing',()=>verifySharing(api,{...release,entryAllowed:true})]];
    const web=(process.env.CHORA_WORKBENCH_WEB??process.env.CARTO_WORKBENCH_WEB);
    if(web)checks.push(['web',()=>verifyWeb(origin,web)]);
    else report('web',{status:'未核对',reason:'未指定 CHORA_WORKBENCH_WEB 构建目录'});
    for(const [mode,check] of checks){
      try{report(mode,await check())}
      catch(error){
        report(mode,{status:'失败',reason:error.name==='AssertionError'?error.message:'无法读取，请核对工作台、账号或构建目录'});
        process.exitCode=1;
      }
    }
    await verifyBoth({page,api},s=>{phase=s},report);
  }catch(error){
    console.error(phase+'失败，请检查账号文件、环境与发布基线。',error.name);
    process.exitCode=1;
  }finally{await browser?.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
