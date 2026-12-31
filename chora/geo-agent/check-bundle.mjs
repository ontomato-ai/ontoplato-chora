import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';

const bundle=resolve(process.argv[2],'chora-spatial','geo.cjs');
const cwd=await mkdtemp(join(tmpdir(),'chora-check-'));
const points=[0,1,2,3].map(id=>({id:'P'+id,x:116+id*.001,y:40,w:id+1}));
const roads=points.slice(1).map((p,i)=>({id:'road'+i,from:points[i].id,to:p.id,seconds:5,
  geometry:{type:'LineString',coordinates:[[points[i].x,40],[p.x,40]]}}));
const projections=new Map(),workspaces=[],contents=new Map(),writes=[];
let deny=false;
let question='查看站点分布';
const binding={sources:[{type:'facility',key:'code',name:'设施',x:'longitude',y:'latitude'}],
  focus:{anchor:'facility',terms:{facility:['设施']}},predicates:[]};
const config=await readFile(join(resolve(process.argv[2]),'chora-profile','profile.json'),'utf8')
  .then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;return null});
const anchor=binding.sources.find(s=>s.type===binding.focus?.anchor);
const readClasses=[],requests=[];
function storage(req,res,body){
  const {pathname,searchParams}=new URL(req.url,'http://localhost');
  if(req.method!=='GET')writes.push(pathname);
  function answer(data,status=200){
    res.writeHead(status,{'Content-Type':'application/json'});
    res.end(typeof data==='string'?data:JSON.stringify(data));
  }
  if(pathname==='/api/assistant/sessions/fixture/runs/current'){
    return answer({run:{sessionId:'fixture',id:'current'},messages:[
      {runId:'current',message:{role:'user',content:question}}]});
  }
  if(pathname.startsWith('/api/product-projections/')){
    if(deny)return answer({},403);
    if(req.method==='PUT')projections.set(pathname,{...body,revision:1});
    return projections.has(pathname)?answer({projection:projections.get(pathname)}):answer({},404);
  }
  if(pathname==='/api/workspaces'&&req.method==='GET')return answer({items:workspaces});
  if(pathname==='/api/workspaces'){
    const workspace={id:workspaces.length?'test'+workspaces.length:'test',headCommit:'empty',name:body.name};
    contents.set(workspace.id,new Map());
    workspaces.push(workspace);return answer(workspace);
  }
  const workspace=workspaces.find(w=>pathname.startsWith('/api/workspaces/'+w.id+'/'));
  if(!workspace)return answer({},404);
  const files=contents.get(workspace.id);
  if(pathname.endsWith('/tree'))return answer({files:[...files.keys()]});
  if(pathname.endsWith('/import')){
    for(const file of body.files)files.set(file.path,file.content);
    workspace.headCommit='saved';return answer({commit:'saved'});
  }
  if(pathname.endsWith('/files/content'))return answer(files.get(searchParams.get('path')));
  return answer({},404);
}
const server=createServer(async(req,res)=>{
  let input='';
  for await(const bytes of req)input+=bytes;
  const body=input?JSON.parse(input):{};
  if(req.url.startsWith('/api/'))return storage(req,res,body);
  const {id}=body;
  if(req.url==='/ontology/query/schema')assert.deepEqual(body.classNames,['facility']);
  if(req.url==='/data/getWholeClassDataByPage'){readClasses.push(body.classname);requests.push(body)}
  const rule=binding.predicates.find(r=>r.type===anchor?.type);
  const row=anchor?{[anchor.key]:'ASSET-89',[anchor.x]:116,[anchor.y]:40,...rule?{[rule.field]:rule.equals}:{}}:{};
  const data=req.url==='/user/getCur'?{domainId:config?.domainId}:
    req.url==='/ontology/query/overview'?{classes:binding.sources.map(s=>({name:s.type,description:s.name}))}:
    req.url==='/ontology/query/schema'?{classes:[{className:anchor.type,classDesc:anchor.name,attrs:Object.keys(row).map(name=>({name,primaryKey:name===anchor.key,type:name===anchor.key?'varchar':'double'}))}]}:
    req.url==='/data/getWholeClassDataByPage'?{data:[row,{...row,[anchor.key]:'ASSET-999'}],total_page:1,total_count:2,cur_page:1,readable_fields:Object.keys(row)}:
    req.url==='/metricView/queryList'?[]:
    req.url==='/metricView/queryById'?{status:'PUBLISHED'}:
    req.url==='/metricView/execute'?{rows:id==='sites'?points:roads}:null;
  res.writeHead(data?200:404,{'Content-Type':'application/json'});
  res.end(JSON.stringify({data}));
});
try{
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  const run=async(...args)=>{
    const {stdout}=await promisify(execFile)(process.execPath,[bundle,...args],{cwd,timeout:30000,
      env:{PATH:process.env.PATH,ONTOMATO_TK:'fixture',ONTOMATO_WORKBENCH_URL:url,ONTOMATO_ONTOLOGY_URL:url,
        ONTOMATO_SESSION_ID:'fixture',ONTOMATO_RUN_ID:'current'}});
    return JSON.parse(stdout);
  };
  const sources=[{id:'sites',type:'sites',key:'id',kind:'metric',x:'x',y:'y'},
    {id:'roads',type:'roads',key:'id',kind:'metric',geometry:'geometry'}];
  const discovery=await run('discover');
  const {guide}=await run('guide');
  assert(guide.includes('filterBindings')&&guide.includes('geo publish')&&guide.includes('geo revise'));
  assert.deepEqual(discovery.create.requiredConfig.ChoraTimeSeries,['dimension']);
  assert.deepEqual((await run('catalog','ChoraTable','ChoraBar')).map(c=>c.exportName).sort(),['ChoraBar','ChoraTable']);
  assert(discovery.components.nodes.includes('ChoraTable'));
  assert(discovery.components.panels.includes('ChoraWidgetPanel'));
  assert(discovery.components.controls.includes('ChoraMapControls'));
  assert.equal(discovery.sourceHints,undefined);
  if(anchor?.x&&anchor.y){
    question=binding.focus.terms[anchor.type][0]+'总览';
    const menu=await run('discover');
    assert.deepEqual(menu.choices.sources,[anchor.type]);
    assert.deepEqual(readClasses,[]);
    const view=await run('create',JSON.stringify(menu.create));
    assert.deepEqual(Object.keys(view.counts),[anchor.type]);
    assert.deepEqual(readClasses,[anchor.type]);
    // ADR-245 adds missing report widgets after authorized rows become available.
    assert.deepEqual(menu.choices.items.map(n=>n.component),['ChoraFormula','ChoraTable']);
    assert.deepEqual(view.widgets.map(n=>n.component),[...menu.choices.items.map(n=>n.component),'ChoraBar']);
    assert.equal(writes.length,0);
    assert((await run('discover','--full')).components.nodes.includes('ChoraTable'));
    question='定位'+anchor.name+' ASSET-89，查看详情。仅预览，不保存。';
    const focus=await run('discover');
    assert.equal(focus.choices.scopes[0].id,'ASSET-89');
    const object=await run('create',JSON.stringify(focus.create),'--draft');
    assert.equal(object.scope.views[0].positions,1);
    assert.deepEqual(requests.at(-1).filters,[{field:anchor.key,operator:'eq',value:'ASSET-89'}]);
    const checkSnapshot=async result=>{
      const html=await readFile(join(cwd,result.path),'utf8');
      const {datasets}=JSON.parse(html.match(/id="composition">([\s\S]*?)<\/script>/)[1]);
      assert.deepEqual(result.counts,{[anchor.type]:1});
      assert.deepEqual(datasets[anchor.type].rows.map(r=>r[anchor.key]),['ASSET-89']);
      assert(!html.includes('ASSET-999'));
    };
    await checkSnapshot(object);
    await checkSnapshot(await run('refresh',object.definition));
    await checkSnapshot(await run('edit',object.definition,JSON.stringify([
      {section:'layers',op:'update',id:'positions_0',value:{size:10}}])));
    await assert.rejects(run('refresh',view.definition),/指定范围/);
    assert.equal(object.writeBlocked,true);
    assert(object.delivery.includes(object.path));
    assert.equal(writes.length,0);
    question=question.replace('ASSET-89','ASSET-88');
    await assert.rejects(run('create',JSON.stringify(focus.create)),/未唯一命中/);
    question='查看站点分布';
  }
  const original=await run('create',JSON.stringify({title:'Check',sources,layers:[{type:'Heatmap',source:'sites'}],nodes:[]}));
  const read=file=>readFile(join(cwd,file),'utf8');
  const spec=JSON.stringify({title:'Field sites',sources:[sources[0]],app:{filters:[{source:'sites',kind:'range',field:'w'}]}});
  const preview=await run('create',spec);
  assert(preview.components.includes('ChoraNumericControl'));
  const defaultWidgets=['ChoraFormula','ChoraHistogram','ChoraTable'];
  assert.deepEqual(preview.widgets.map(w=>w.component),['ChoraNumericControl',...defaultWidgets]);
  const mapOnly=await run('create',JSON.stringify({title:'Only sites',sources:[sources[0]],app:{},nodes:[]}));
  assert.deepEqual(mapOnly.widgets.map(w=>w.component),defaultWidgets);
  const tableRequest={title:'Review sites',sources:[sources[0]],app:{},nodes:[
    {id:'sitesTable',source:'sites',name:'Records',component:'ChoraTable',config:{},layout:'primary',side:'left'}],
    filterBindings:[{from:'layer0',scope:'targets',targets:['sitesTable']}]};
  const tablePreview=await run('create',JSON.stringify(tableRequest));
  assert.deepEqual(tablePreview.widgets.map(w=>w.component),['ChoraTable','ChoraFormula','ChoraHistogram']);
  const view=JSON.parse(await read(tablePreview.definition));
  assert.equal(view.nodes[0].layout,'primary');
  const [,formula,histogram]=view.nodes;
  assert.deepEqual(view.filterBindings,[
    ...tableRequest.filterBindings,
    {from:formula.id,scope:'source'},{from:histogram.id,scope:'source'}]);
  question='只给我交互预览，不保存、不发布、不更改数据或权限。';
  const blocked=await run('create',spec,'--draft');
  assert.equal(blocked.writeBlocked,true);
  assert.equal(blocked.draft,undefined);
  await assert.rejects(run('save',blocked.definition),/已阻止/);
  await assert.rejects(run('publish',blocked.definition),/已阻止/);
  const local=await run('revise',blocked.definition,'把点位改成蓝色','--draft');
  assert.equal(local.writeBlocked,true);
  const changed=await run('edit',blocked.definition,JSON.stringify([{section:'layers',op:'update',id:'layer0',value:{size:9}}]),'--draft');
  assert.equal(changed.writeBlocked,true);
  assert.equal(writes.length,0);
  const artifacts=()=>readdir(join(cwd,'outputs'));
  const initial=await artifacts();
  for(const text of ['统计各站实付金额','回放配送员的实际轨迹','按供应商汇总']){
    question=text;
    await assert.rejects(run('create',spec,'--draft'),/缺少可核验/);
    await assert.rejects(run('save',preview.definition),/缺少可核验/);
    assert.deepEqual(await artifacts(),initial);
  }
  question='查看站点分布';
  await assert.rejects(run('create','@missing.json','--draft'),/指定参数文件不存在/);
  assert.equal(writes.length,0);
  const saved=await run('create',spec,'--draft');
  assert.equal(saved.draft.href,'/#/app-builder/test/panel-preview/saved/multimap');
  assert.equal(writes.length,3);
  const repeated=await run('create',spec,'--draft');
  assert.deepEqual(repeated.draft,saved.draft);
  assert.equal(writes.length,3);
  const opened=await run('open',saved.draft.projectionId);
  assert.equal(await read(opened.definition),await read(saved.definition));
  assert(![...projections.values()][0].config.definition.includes('P0'));
  deny=true;
  await assert.rejects(run('create',spec,'--draft'),asyncError=>{
    assert.match(asyncError.stderr,/HTTP 403.*保留预览 outputs\/map-.*\.html/);
    return true;
  });
  deny=false;
  assert.equal(writes.length,3);
  const before=await read(original.definition);
  const edited=await run('edit',saved.definition,JSON.stringify([{section:'layers',op:'update',id:'layer0',value:{size:9}}]),'--draft');
  assert.notEqual(edited.draft.projectionId,saved.draft.projectionId);
  assert.notEqual(edited.draft.href,saved.draft.href);
  assert.deepEqual((await run('create',spec,'--draft')).draft,saved.draft);
  assert(!edited.delivery.includes(edited.path)&&edited.delivery.includes(edited.draft.href));
  assert.equal(edited.delivery.match(/\]\(/g)?.length,1);
  assert((await read(edited.path)).includes('id="composition"'));
  const reread=await run('open',edited.draft.projectionId);
  assert.equal(await read(edited.definition),await read(reread.definition));
  assert.equal(JSON.parse(await read(reread.definition)).layers[0].size,9);
  const savedTable=await run('create',JSON.stringify(tableRequest),'--draft');
  const tableAgain=await run('open',savedTable.draft.projectionId);
  assert.deepEqual(JSON.parse(await read(tableAgain.definition)),view);
  const next=await run('revise',original.definition,'把热力图改成六边形');
  assert.equal(await read(original.definition),before);
  assert.equal(next.layers[0].type,'H3');
  const network={from:'roads',start:'P0',startField:'from',endField:'to',bidirectional:false,secondsField:'seconds',cost:'seconds'};
  const route=await run('calc',next.definition,JSON.stringify({...network,op:'route',end:'P3'}));
  assert.equal(route.seconds,15);
  const report={};
  for(const query of [{...network,op:'isochrone',seconds:8},{...network,op:'tour',stops:['P3','P1'],returnToStart:false},
    {op:'clusters',radius:100,minPoints:2},{op:'hotspots',radius:100,measure:'w'},
    {op:'sites',to:'sites',radius:100,limit:2},{op:'buffers',radius:100},{op:'H3',resolution:9}]){
    const args=JSON.stringify({from:'sites',...query});
    const result=await run('analyze',next.definition,args);
    assert.deepEqual(result.warnings,[]);
    const plan=JSON.parse((await read(result.path)).match(/id="composition">([\s\S]*?)<\/script>/)[1]);
    assert.equal(plan.datasets.result.rows.length,result.count);
    if(query.op==='isochrone'){
      assert.match(result.reachReport,/完整可达的方向为 P0→P1。/);
      assert.match(result.reachReport,/部分可达的方向为 P1→P2。/);
      assert.doesNotMatch(result.reachReport,/P2→P1|P1→P0/);
    }else assert.equal(result.reachReport,undefined);
    assert(plan.datasets.result.rows.every(r=>r.geometry));
    report[query.op]=result.count;
  }
  question='两个设施之间直线距离有多远？';
  const business=await run('discover','--analysis');
  assert.equal(business.sources[0].type,'facility');
  const place=id=>({source:'facility',id});
  const args={title:'设施距离',op:'distance',from:'facility',a:place('ASSET-89'),b:place('ASSET-999')};
  const solved=await run('solve',JSON.stringify(args));
  assert.equal(solved.sample[0].meters,0);
  assert.equal(solved.count,1);
  await assert.rejects(run('solve',JSON.stringify({...args,b:place('不存在')})),/未找到/);
  await assert.rejects(run('solve',JSON.stringify({...args,publish:true})),/业务条件/);
  const filtered=await run('steps',JSON.stringify([{op:'filter',from:'facility',field:'code',equals:'ASSET-89'}]));
  assert.equal(filtered.count,1);
  await writeFile(join(cwd,'empty.json'),'{"sources":[]}');
  await assert.rejects(run('calc','empty.json','{}'),/缺少数据源/);
  console.log({seconds:route.seconds,report});
}finally{
  server.close();
  await rm(cwd,{recursive:true,force:true});
}
