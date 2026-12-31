import {marketBinding} from '../portable/market-binding.mjs';
import {withMapReport} from './map-report.mjs';
import {pointPair} from './point-pair.mjs';
import {enrichBrief} from './brief-relations.mjs';
import {briefRequest,bindBrief,briefSpec} from './brief-view.mjs';
import {displayLayout} from './display-layout.mjs';
import {viewText,bindView,directPlan} from './direct-view.mjs';
import {dashboardReceipt,cardsForTurn,finishDashboard,hasCoverageFiles} from './run-dashboard.mjs';
import {dashboardFiles,bindFiles} from './dashboard-retrieval.mjs';
import {coverageFiles} from './coverage-retrieval.mjs';
import {deliveryStep,verifyProfile} from './delivery-step.mjs';
import {coverageView,verifyCoverageChoices} from './coverage-view.mjs';
import {coverageCandidate,statisticsGuide,coverageStats} from '../portable/coverage.mjs';
import {choraPlan} from '../package/dist/chora.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {dirname,join} from 'node:path';
import {renderLayout,renderComposition} from './display-render.mjs';
import {client} from './client.mjs';
import {minimalRequest,sourceAdvice} from './minimal.mjs';
import {choiceMenu,compactDetails,expandChoices} from './choices.mjs';
import {focusMenu,expandFocus,verifyFocus,requireRange} from './focus.mjs';
import {present,presentationText} from './report-request.mjs';
import {deliveryData} from './delivery.mjs';
import {availableRanks,rankedInput,rankedMap} from './rank.mjs';
import {analysisList} from './analysis-list.mjs';
import {analysisSource,catalogue,taskPlan,taskSources,bindTask,numericTask,readAnalysis} from './business-analysis.mjs';
import advanced from './advanced.md';
import {creationContract,readableColumns,discoverInteraction} from './discovery.mjs';
import {simpleChartRequest} from './simple-chart.mjs';
import {interactionCandidate,checkInteraction} from './interactions.mjs';
import {effectIntent,effectHints,preparePair,checkEffects} from './effects.mjs';
import {comparisonInput,comparisonMenu,comparisonPaths,comparisonPlan} from './compare.mjs';
import {validateScope} from './scope.mjs';
import {load,verifiedEdges} from './sources.mjs';
import {arrangePage,detailHint} from './page-layout.mjs';
import {compose,evaluate} from './compose.mjs';
import {applicationOptions,applicationCheck} from './application.mjs';
import {runQuestion,requestedFacts,checkCoverage,writePolicy,requiresDraft} from './request-coverage.mjs';
import {calculate} from './spatial.mjs';
import {enhanced} from './enhanced/output.mjs';
import {importRecipe,encodeSteps,remoteOps} from '../src/analysis/definition.mjs';
import {executeAnalysis} from '../src/analysis/execute.mjs';
import {extraMapOps} from './result-map.mjs';
import {deliverAnalysis} from './analysis-delivery.mjs';
import {revise} from '../src/multi/revise.mjs';
import {save,reopen} from './assets.mjs';
import {environment} from './ontology.mjs';
import {intent,dispatch,updateMeters} from '../portable/intent.mjs';
import {deliverEditor,suggest,availableEditor} from '../portable/skill.mjs';
import {checkPlan,keySelector,scoped} from '../src/multi/model.mjs';
const root=dirname(process.argv[1]);
const resource=name=>join(root,name);
const json=path=>JSON.parse(readFileSync(path,'utf8'));
const render=input=>renderComposition(root,input);
const supported=['maps','layers','controls','panels','nodes','filterBindings','links'];
export function edit(plan,changes){
 if(!Array.isArray(changes)||!changes.length)throw Error('edit 需要非空修改数组，格式见 guide');
 const next=structuredClone(plan);
 for(const {section,id,op,value={},unset=[],index} of changes){
   if(!supported.includes(section))throw Error('修改范围无效');
   const list=next[section]??=[];
   const key=({filterBindings:'from',links:'to'})[section]??'id';
   const i=list.findIndex(item=>item[key]===id);
   if(!id||key in value&&value[key]!==id||unset.includes(key))throw Error('禁止变更标识');
   if(op==='add'&&i<0)list.push({...value,[key]:id});
   else if(op==='update'&&i>=0){
     const merged={...list[i],...value};
     if(value.config)merged.config={...list[i].config,...value.config};
     for(const k of unset)delete merged[k];
     list[i]=merged;
   }else if(op==='remove'&&i>=0){
     list.splice(i,1);
     if(section==='layers'||section==='nodes'){
       next.filterBindings=next.filterBindings.filter(b=>b.from!==id);
       next.links=next.links.filter(l=>![l.from,l.to].some(k=>k.split('.')[0]===id));
     }
   }else if(op==='move'&&i>=0&&Number.isInteger(index)&&index>=0&&index<list.length)list.splice(index,0,...list.splice(i,1));
   else throw Error('操作冲突，先查看当前声明 '+id);
 }
 return checkPlan(next);
}
function restore(p,loaded,bindings){
 if(loaded.sources.length!==p.sources.length)throw Error('来源失效 '+loaded.warnings.join('，'));
 return {plan:checkPlan(p),edges:verifiedEdges(p,loaded,bindings)};
}
async function previewFiles({api,env,p,policy,html,metadata}){
 const suffix=randomUUID().slice(0,12),definition='geo-'+suffix+'.json',path='outputs/map-'+suffix+'.html';
 mkdirSync('outputs',{recursive:true});
 writeFileSync(definition,JSON.stringify(p,null,2),{flag:'wx'});
 writeFileSync(path,html,{flag:'wx'});
 const result={...metadata,definition,path};
 const edited=await deliverEditor({result,plan:p,policy,api,env});
 return {result,edited,path,definition};
}
async function directPreview({api,env,question,bindings,zones,schema,match}){
 const start=performance.now();
 const fetchRows=s=>load(api,[s.type],bindings,zones,undefined,schema,[s.type]);
 const types=[...new Set([match.s.type,...(match.criteria??[]).flatMap(c=>c.link?(c.link.path?.map(v=>v.source)??[c.link.source]):[])])];
 const [raw,parents]=await Promise.all([load(api,types,bindings,zones,undefined,schema,types),match.area&&fetchRows(match.area.owner)]);
 const loaded=match.criteria?enrichBrief(match,raw,bindings):raw;
 const read=Math.round(performance.now()-start);
 const spec=match.criteria?briefSpec(match,loaded,parents):directPlan(match,loaded,parents);
 const p=arrangePage(withMapReport(compose(spec,loaded,bindings),loaded),question);
 if(match.criteria){p.freeBoard=true;p.freeTheme=spec.layers[0].metricFocus.theme}
 present(p,await presentationText(api,env,question),loaded);
 requireRange(question,bindings,zones,p);
 validateScope(question,p,loaded,bindings,{create:true,edges:p.relations});
 checkCoverage(question,p,loaded,bindings);
 const html=await render(JSON.stringify({...p,datasets:loaded.datasets}));
 const metadata={counts:Object.fromEntries(types.map(k=>[k,loaded.data[k].length])),warnings:loaded.warnings};
 const {edited,path,definition}=await previewFiles({api,env,p,policy:writePolicy(question,'create',false),html,metadata});
 return {...metadata,path,definition,direct:true,timingMs:{read,total:Math.round(performance.now()-start)},
   delivery:edited?.delivery??'[打开地图]('+path+')',warnings:edited?.warnings??metadata.warnings};
}
async function layoutPreview({api,env,question,p}){
 const start=performance.now();
 const {metadata,html}=await renderLayout({api,root,question,p});
 const policy=writePolicy(question,'create',false);
 const {edited,path,definition}=await previewFiles({api,env,p,policy,html,metadata});
 return {...metadata,path,definition,direct:true,layout:true,timingMs:{total:Math.round(performance.now()-start)},
   delivery:edited?.delivery??'[打开地图]('+path+')',warnings:edited?.warnings??metadata.warnings};
}
async function execute(){
 let [, ,command,input,more]=process.argv;
 if(command==='suggest')return suggest(input,more,process.env.ONTOMATO_RUN_ID);
 if(['guide','--help','help'].includes(command))return {guide:advanced};
 const catalog=json(resource('catalog.json'));
 const requested=process.argv.slice(3);
 if(command==='catalog')return input?catalog.filter(c=>requested.includes(c.exportName)||requested.includes(c.choraMapV1?.section)):
   Object.fromEntries(catalog.map(c=>[c.exportName,c.choraMapV1?.section]));
 const env=process.env;
 const api=client(env.ONTOMATO_WORKBENCH_URL,env.ONTOMATO_ONTOLOGY_URL,env.ONTOMATO_TK);
 if(typeof CHORA_MARKET_DOMAIN!=='undefined'){
   await marketBinding(api,CHORA_MARKET_DOMAIN,env.ONTOMATO_SESSION_ID);
 }
 let editorVersion,page;
 const deliver=command==='deliver';
 if(deliver&&process.argv.length!==3)throw Error('请仅运行 geo deliver，不传参数。');
 const expected=deliver?{onEditor:value=>{page=value}}:command==='stats'?{onEditorVersion:value=>{editorVersion=value}}:
   ['commit','sync'].includes(command)?{version:input}:undefined;
 const question=await runQuestion(api,env,expected);
 if(command==='dashboard'&&process.argv.length===3)return dashboardFiles(api,env,question);
 if(command==='bind'&&process.argv.length===3)return bindFiles(api,env,question);
 if(question.includes('\nChoraCards-v1 '))throw Error('请仅运行一次 geo bind，不带参数。');
 if(question.includes('\nChoraStats-v1 '))throw Error('请仅运行一次 geo dashboard，不带参数。');
 if(command==='discover'||command==='enhanced'){
   const result=await enhanced({api,root,question,command,input,assets:CHORA_ENHANCED_ASSETS});
   if(result)return result;
 }
 if(command==='receipt')return dashboardReceipt(api,env,question,input);
 if(command==='cards')return cardsForTurn(api,env,question,input);
 if(command==='finish')return finishDashboard(api,env,question,input);
 if(['commit','sync'].includes(command))return dispatch(question,env,input,command==='sync',hasCoverageFiles(env.ONTOMATO_RUN_ID));
 const step=deliver?deliveryStep(question,env,page):null;
 if(step?.proposal&&!step.profile)return step.proposal;
 const want=effectIntent(question),special=want.arc||want.pair;
 // A model may append a paraphrase to discover. Only the authenticated user turn selects the layout.
 const extraDiscovery=command==='discover'&&input&&!input.startsWith('--');
 if((['discover','visual'].includes(command)&&!input||extraDiscovery||command==='create'&&input&&!more)&&
    !requiresDraft(question)&&!intent(question,true)){
   const aliasesOnly=!!extraDiscovery||writePolicy(question,'create',true).draft;
   const p=await displayLayout(resource('display-layouts.json'),question,api,{aliasesOnly});
   if(p)return layoutPreview({api,env,question,p});
 }
 const brief=['discover','visual'].includes(command)&&!input&&!requiresDraft(question)&&!intent(question,true)&&briefRequest(question);
 const simple=command==='visual'&&simpleChartRequest(question);
 const view=command==='visual'&&!simple&&viewText(question);
 if(command==='visual'&&((!view&&!simple&&!brief)||process.argv.length!==3))return {next:'未匹配单层原值展示，按原需求走常规流程。'};
 const {current,bindings,zones,schema}=await environment(api,root,question,command==='discover');
 if(brief){
   const match=bindBrief(brief,bindings);
   if(match)return directPreview({api,env,question,bindings,zones,schema,match});
   if(command==='visual')return {next:'请确认唯一点位来源、区域和每项指标，缺失时不得以其他指标代替。'};
 }
 if(view){
   const match=bindView(view,bindings);
   if(match)return directPreview({api,env,question,bindings,zones,schema,match});
   if(command==='visual')return {next:'来源或数值字段不唯一，请按常规流程核对来源。'};
 }
 const interaction=!special&&(simple||['create','discover'].includes(command))&&interactionCandidate(question,bindings);
 if(simple){
   if(!interaction?.simple)return {next:interaction?.clarify??'请核对图表来源和字段。'};
   command='create';
   input=JSON.stringify(interaction.create);
 }
 if(command==='stats'||deliver){
   const sync=updateMeters(question),fresh=intent(question,true)==='native';
   if(!fresh&&!sync&&intent(question)!=='native')throw Error('本轮未明确要求发布统计。');
   const meters=step?.meters??sync??(fresh?undefined:Number(input));
   const candidate=coverageCandidate(fresh?question:'服务覆盖'+meters+'米',schema);
   if(!candidate||!current.classes.includes(candidate.source))throw Error('未找到唯一可读的需求网格、最近网点距离和日需求，请核对范围。');
   const records=await load(api,[candidate.source],bindings,zones,undefined,schema);
   const source=records.sources[0];
   if(!source?.key||source.id!==candidate.source)throw Error('需求网格来源不可用。');
   const profile={...candidate,key:source.key};
   if(step?.profile)verifyProfile(step.profile,profile);
   let create;
   if(step?.fresh){
     const keys=(await readableColumns(api,[candidate.source]))[candidate.source];
     if(![candidate.distance,candidate.demand].every(k=>keys.includes(k)))throw Error('覆盖统计字段不可读。');
     create=coverageView(question,candidate,keys,bindings);
   }
   const prepared=await coverageFiles(env,profile,coverageStats(profile,records.data));
   if(step?.fresh)return {...prepared,create,next:'仅替换 create.title 为业务标题，执行 geo create JSON --publish。不要再次取数。'};
   if(step)return {...prepared,...step.proposal,next:'立即 present 原地图并传回 state，然后 observe_display。不要重复取数或运行其他准备命令。'};
   if(fresh)return {...prepared,next:prepared.next+'使用 discover 的 create 和 --publish。'};
   const verb=sync?'sync':'commit';
   const next=editorVersion?'直接单独执行 geo '+verb+' '+editorVersion:
     '先 observe_display 读取 editorState.version，再单独执行 geo '+verb+' 后接该 UUID';
   return {...prepared,next:prepared.next+next+'。不要用草稿序号，不要查找脚本源码。'};
 }
 if(command==='discover'&&input==='--analysis')return {...catalogue(bindings),warnings:current.warnings};
 if(command==='discover'){
   const visible=type=>current.classes.includes(type);
   const required=requestedFacts(question,bindings);
   const action=intent(question,true);
   const delivery=action==='dashboard'?'明确要求保存应用，请追加 --save-app 并打开返回的数字孪生应用列表。':
     action==='geo'||action==='native'?'明确要求生成并发布，请追加 --publish。':requiresDraft(question)?'本轮要求创建应用，必须在 JSON 之后追加 --draft ，按 delivery 给出一个入口。':'用户明确要求创建应用或保存草稿时才追加 --draft。';
   if(want.pair&&want.independent&&!want.arc&&!action&&!requiresDraft(question)&&!required.length&&input!=='--full'){
     const pair=await pointPair(api,question,bindings);
     if(pair)return {...pair,delivery,warnings:current.warnings};
   }
   if(want.choose&&input!=='--full'){
     const menu=comparisonMenu(bindings,effectHints(want,bindings).flows);
     if(menu)return {...menu,warnings:current.warnings,required,delivery};
   }
   const candidate=!special&&!want.choose&&coverageCandidate(question,schema.data??schema);
   if(candidate&&visible(candidate.source)&&input!=='--full'){
     const columns=await readableColumns(api,[candidate.source]);
     const keys=columns[candidate.source];
     if([candidate.distance,candidate.demand].every(k=>keys.includes(k)))return {delivery,required,columns,
       sources:bindings.sources.filter(s=>s.type===candidate.source),create:coverageView(question,candidate,keys,bindings),
       next:'确认用户范围与来源一致，使用 create 对象，只填业务标题。'+
         (bindings.fields[candidate.source]?.some(f=>f.name===candidate.demand&&f.label.includes('模拟'))?'本次需求为模拟数据，标题和答复标明“模拟”，不得当作真实经营情况。':'')+
         (action==='native'?statisticsGuide(candidate):'仅查询时不保存、不发布。')+delivery};
   }
   const focus=!special&&focusMenu(question,bindings,zones,visible);
   if(interaction&&!focus&&input!=='--full')
     return {delivery,required,warnings:current.warnings,...await discoverInteraction(api,interaction)};
   if(focus&&input!=='--full')return {delivery,choices:focus,create:{title:'填写业务标题',pick:focus.pick},
     next:'范围顺序来自本轮问句。创建时按当前权限验证对象主键、区域边界和联动。核对范围与组件后直接运行 create，复制上面的 create 对象并改标题，勿另查文件。只预览时不加 --draft。'};
   const advice=special?null:sourceAdvice(question,bindings);
   const choices=!special&&choiceMenu(question,bindings,visible);
   if(choices&&input!=='--full'){
     const selected=type=>choices.sources.includes(type);
     return {delivery,choices,warnings:current.warnings,sources:bindings.sources.filter(s=>selected(s.type)),
       relations:bindings.relations.filter(r=>selected(r.parent.type)&&selected(r.child.type)),
       interactions:'已包含地图工具，框选、圈选、点选、排行和日期筛选沿登记关系联动，点击明细编号可下钻。日期按北京时间。明细自动通栏分标签，无需手写面板。',
       create:{title:'填写业务标题',pick:choices.pick},
       next:delivery+'核对以上候选。所需能力齐全时，下一步直接使用 create 对象作为单引号 JSON 参数，只改标题和按需删减选项。无需查询 catalog 或再写任何字段与连线。成功后直接返回 delivery。若不覆盖任务，请用 discover --full 自选完整配置。'};
   }
   const columns=await readableColumns(api,(advice?.sources??[]).filter(visible));
   const empty=!bindings.sources.length&&!current.metrics.length;
   const paths=special?[]:availableRanks(bindings);
   const ranking=paths.length?{paths,
     usage:'按已有面对象的字段筛选和比较、展示第一名的面及其明细点位时，直接 geo create，仅传 title 和 rank。无需事先取数。复制一条 paths 到 rank，补充 filters、orderBy、limit，选填 metrics。返回 comparison.rows、firstMinusSecond 和地图链接。',
     filters:'数组，每项 {field,operator,value}，全部条件同时满足。eq 等值，gt/gte/lt/lte 比较数值，按字段类型给值，保留用户全部约束并排除基线。只用经核实的实际字段和单位。',
     orderBy:'数组，每项 {field,direction}，数值降序 desc 或升序 asc。limit 是所需名次个数。metrics 是在首位对象上展示的数值列名数组。用 comparison 核对明细和差值后直接回答。'
   }:undefined;
   if(input!=='--full'&&paths.length===1&&!required.length&&/比较|对比|排名|排行|推荐|前.{1,3}名/u.test(question)){
     const path=paths[0];
     const owner=bindings.sources.find(s=>s.type===path.source);
     if([owner.name,owner.type].some(label=>question.includes(label))){
       const selected=new Set([path.source,path.via,path.target]);
       for(const r of bindings.relations)if(r.child.type===path.source)selected.add(r.parent.type);
       return {ranking,delivery,create:{title:'填写标题',rank:{...path,filters:[],orderBy:[],metrics:[]}},
         sources:bindings.sources.filter(s=>selected.has(s.type)),
         fields:Object.fromEntries(Object.entries(current.fields).filter(([k])=>selected.has(k))),
         relations:bindings.relations.filter(r=>selected.has(r.parent.type)&&selected.has(r.child.type)),
         warnings:current.warnings,
         next:'如需比较已有记录并展示首位面及入选点，在 create.rank 填入 filters、orderBy、limit，metrics 按重要程度选取，前四项放在地图上方。只用真实字段，明确分组范围。执行一次 create 即可返回对比、差值、明细和地图。无需单独 calc、edit 或检查文件。若需其他来源或布局，使用 discover --full。'};
     }
   }
   return {...effectHints(want,bindings),ranking,...current,...empty?{unavailable:'当前没有可核实的本体来源或已发布指标，请核对数据、主键及权限。'}:{},zones:bindings.zones,sources:bindings.sources.filter(s=>visible(s.type)),
     delivery,
     ...choices?{choices,compact:'普通单地图应用先核对 choices 的来源和组件，满足需求时优先 create 仅传 {"title":"应用名","pick":[选中的组件id]}，使用 choices.pick 的实际值。按 delivery 选择保存方式。其他需求用完整 create。'}:{},
     create:creationContract(catalog),columns,
     ...bindings.zones?{areas:zones.map(({id,name})=>({id,name}))}:{},
     ...required.length?{required,check:'逐项核实用户要求的事实。缺少对应数据、关系或操作时停止，说明缺口，不创建替代应用或草稿。'}:{},
     predicates:bindings.predicates.filter(r=>visible(r.type)),
     relations:bindings.relations.filter(r=>visible(r.parent.type)&&visible(r.child.type)),
     independent:bindings.independent?.filter(r=>visible(r.type)),
     ...advice?.sources.every(visible)?{sourceHints:advice}:{},
     components:Object.fromEntries(['nodes','panels','controls','layers'].map(section=>[section,catalog.filter(c=>c.choraMapV1?.section===section).map(c=>c.exportName)])),
     next:'sourceHints 只供查找来源，以用户任务和已核实本体为准。按业务任务选取最少的来源和组件，在 create 显式列出 nodes、控件位置与筛选范围，纯地图用 nodes:[]。存在直连时无需增加中间来源。via 表示同时选中该中间来源时默认经其关联，要全部记录请指定 app.allRecords。independent 在直接关联时自动启用对应时间。已登记的 categories 可用作 category 筛选。不确定配置时用 catalog 组件名核对。'};
 }
 const arg=x=>{
   if(!x)throw Error('缺少 JSON 参数，请按 discover 的声明填写');
   if(!x.startsWith('@'))return JSON.parse(x);
   try{return json(x.slice(1))}
   catch(error){
     if(error.code!=='ENOENT')throw error;
     throw Error('指定参数文件不存在，请直接传递单引号包裹的 JSON 参数');
   }
 };
 if(command==='solve'||command==='steps'){
   if(process.argv.length!==4)throw Error('只读分析只接受一份任务参数');
   const request=arg(input);
   const {task:q,steps}=taskPlan(command,request,question);
   const ids=q?taskSources(q):[...new Set(steps.flatMap(s=>[s.from,s.to]).filter(k=>k&&k!=='@previous'))];
   if(!ids.length||ids.some(id=>!bindings.sources.some(s=>s.type===id)))throw Error('当前没有可核实的对应数据，请核对地点或数据范围');
   const specs=ids.map(id=>analysisSource(id,bindings,steps??[q]));
   const loaded=await load(api,specs,bindings,zones,undefined,schema);
   if(loaded.sources.length!==ids.length)throw Error('所需数据不完整，'+loaded.warnings.join('，'));
   if(steps){
     requireRange(question,bindings,zones,{maps:[]});
     if(command==='solve'&&extraMapOps.includes(steps[0].op)){
       const title=request.title;
       const base=compose({title,sources:ids,nodes:[]},loaded,bindings);
       validateScope(question,base,loaded,bindings);
       return deliverAnalysis({base,loaded,query:steps[0],question,api,env,render,businessTitle:title});
     }
     return readAnalysis(loaded,steps,rows=>{
       const path='outputs/nearest-'+randomUUID()+'.html';
       mkdirSync('outputs',{recursive:true});
       writeFileSync(path,analysisList(rows),{flag:'wx'});
       return {path,delivery:'直接给出 [查看全部距离明细]('+path+')，仅提供清单，无底图和地图入口。'};
     });
   }
   const query=bindTask(loaded,q);
   if(q.op==='hours'){
     requireRange(question,bindings,zones,{maps:[]});
     return numericTask(loaded,query);
   }
   const base=compose({title:q.title,sources:ids,nodes:[]},loaded,bindings);
   requireRange(question,bindings,zones,base);
   validateScope(question,base,loaded,bindings);
   return deliverAnalysis({base,loaded,query,question,api,env,render,businessTitle:q.title});
 }
 if(!['create','open','edit','revise','refresh','calc','analyze','workflow','save','publish'].includes(command))
   throw Error('未知操作，请用 discover 或 guide');
 if(!input)throw Error('请提供声明或已校验的定义文件');
 const raw=command==='open'?(await reopen(api,input)).plan:command==='create'?choraPlan(arg(input)):choraPlan(json(input));
 const saveApp=command==='create'&&more==='--save-app';
 const publish=saveApp||command==='create'&&more==='--publish';
 const requestedAction=command==='create'?intent(question,true):null;
 if(saveApp&&requestedAction!=='dashboard')throw Error('请仅在用户明确要求生成地图并保存应用时使用 --save-app。');
 if(!publish&&requestedAction==='dashboard')throw Error('本轮明确要求保存应用，请使用 create JSON --save-app，尚未写入。');
 if(publish&&(!['geo','dashboard','native'].includes(requestedAction)||!await availableEditor(api)))
   throw Error('请明确要求发布并确认地理可视化入口可用。');
 const draft=command==='create'?more==='--draft'||publish:['edit','revise'].includes(command)&&process.argv[5]==='--draft';
 if(['edit','revise'].includes(command)&&process.argv.length>(draft?6:5))throw Error('修改后保存请在最后使用 --draft');
 const verify=command==='create'||draft||['save','publish'].includes(command);
 const focus=command==='create'&&!special?focusMenu(question,bindings,zones,()=>true):null;
 const ranked=command==='create'&&Object.hasOwn(raw,'rank');
 const switching=command==='create'&&Object.hasOwn(raw,'compare');
 const prior=command!=='create'?raw:switching?comparisonInput(raw,comparisonPaths(bindings,effectHints({arc:true},bindings).flows)):
   ranked?rankedInput(raw,bindings):focus&&Object.hasOwn(raw,'pick')?expandFocus(focus,raw):expandChoices(question,raw,bindings);
 const application=command==='create'&&(draft||ranked||switching||special||prior.app!==undefined);
 if(command==='create'&&more&&!draft)throw Error('创建参数无效，仅支持 --draft、--save-app 或 --publish');
 if(application&&!ranked&&!switching){
   prior.app??={};
   applicationOptions(prior);
 }
 const policy=writePolicy(question,command,draft);
 if(publish){
   writePolicy(question,'publish',true);
   policy.destination=requestedAction;
 }
 if(['save','publish'].includes(command)&&await availableEditor(api))
   throw Error('请从编辑器核对最新版本，使用页面上的保存草稿、保存应用或发布。');
 if(command==='create'&&!draft&&requiresDraft(question))
   throw Error('本轮要求创建应用。尚未写入，请核对用户要求并在 create 的 JSON 后加 --draft，以便交付可重开的应用草稿。');
 const legacy=application&&!ranked&&!switching&&!('nodes' in prior)&&!Object.keys(prior.app).length&&
   Object.keys(prior).every(k=>['title','sources','app'].includes(k));
 const {input:spec,layout}=legacy?minimalRequest(question,prior,bindings):{input:prior};
 const inputPlan=command==='edit'?edit(prior,arg(more)):spec;
 let workflow;
 if(command==='workflow'){
   if(!more||process.argv.length!==5)throw Error('请传入地图声明文件和独立分析配置');
   checkPlan(inputPlan);
   requireRange(question,bindings,zones,inputPlan);
   workflow=importRecipe(inputPlan,arg(more));
   const required=new Set(workflow.flatMap(q=>[q.from,q.to]).filter(k=>k&&k!=='@previous'));
   if(workflow.some(q=>remoteOps.includes(q.op)||['importMap','raster'].includes(q.op)))throw Error('请在分析面板重新绑定本地资源');
   if(inputPlan.sources.some(s=>!required.has(s.id)))throw Error('请只提供分析步骤必需的来源');
 }
 const flows=switching?[prior.compare.flow]:inputPlan.layers?.filter(l=>l.type==='Arc').map(l=>l.source);
 const readStart=performance.now();
 const sourceData=await load(api,inputPlan.sources,bindings,zones,inputPlan.maps,schema,flows);
 if(sourceData.sources.length!==inputPlan.sources.length)throw Error('请求来源不完整，'+sourceData.warnings.join('，'));
 if(layout)sourceData.warnings.push('旧请求未指定组件，按已登记来源和问句生成简化视图，请核对来源与统计范围。');
 if(workflow){
   const loaded=deliveryData(restore(inputPlan,sourceData,bindings).plan,sourceData);
   const {rows,summary,trace,legend}=executeAnalysis(loaded,encodeSteps(workflow));
   return {rows,summary,trace,legend,warnings:loaded.warnings};
 }
 if(command==='calc'||command==='analyze'){
   requireRange(question,bindings,zones,inputPlan);
   const loaded=inputPlan.maps?.some(m=>m.focus)?deliveryData(restore(inputPlan,sourceData,bindings).plan,sourceData):sourceData;
   if(command==='calc')return calculate(loaded,arg(more));
   return deliverAnalysis({base:inputPlan,loaded,query:arg(more),question,api,env,render});
 }
 const spaceStart=performance.now();
 const notes=[];
 const restored=command==='create'?null:restore(command==='revise'?revise(prior,sourceData.data,more):inputPlan,sourceData,bindings);
 const comparison=ranked?rankedMap(spec,sourceData,bindings):null;
 const paired=switching?comparisonPlan(prior,sourceData,want,notes):null;
 const composed=restored?.plan??compose(paired??comparison?.plan??(layout?spec:{...spec,nodes:spec.nodes??[]}),sourceData,bindings,layout,notes);
 const selected=command==='create'&&(raw.pick||layout)?compactDetails(composed,bindings):composed;
 const p=command==='create'?arrangePage(withMapReport(selected,sourceData),question,notes):
   ['revise','edit'].includes(command)?withMapReport(selected,sourceData):selected;
 if(command==='create')preparePair(p,want,notes);
 requireRange(question,bindings,zones,p);
 if(command==='create')present(p,await presentationText(api,env,question),sourceData);
 const loaded=deliveryData(p,sourceData);
 if(command==='create')verifyCoverageChoices(p,loaded.data);
 const scope=validateScope(verify?question:'',p,loaded,bindings,{
   create:command==='create',edges:restored?.edges??p.relations,independent:verify&&want.independent
 });
 if(focus)scope.views=verifyFocus(focus,p,scoped(p,loaded.data,[]));
 loaded.warnings.push(...notes,...scope.changes);
 const components=application?applicationCheck(p,catalog):undefined;
 if(verify)checkCoverage(question,p,loaded,bindings);
 if(interaction&&!focus&&!ranked&&!switching)checkInteraction(interaction,p);
 const summary=evaluate(p,loaded.data);
 const interactivePair=p.maps.length===2&&p.nodes.some(keySelector);
 if(verify||interactivePair)checkEffects(p,want,loaded,summary);
 if(application||interactivePair)summary.widgets.forEach((w,i)=>Object.assign(w,{source:p.nodes[i].source,name:p.nodes[i].name}));
 const timingMs={read:Math.round(spaceStart-readStart),spatial:Math.round(performance.now()-spaceStart)};
 const html=await render(JSON.stringify({...p,datasets:loaded.datasets}));
 if(['save','publish'].includes(command))return save(api,p,command==='publish');
 if(!['create','edit','revise','open','refresh'].includes(command))throw Error('未知操作');
 const metadata={...simple?{direct:true}:{},timingMs,components,comparison:comparison?.result,...summary,
   interactions:!focus&&!ranked&&!switching?interaction?.steps:undefined,counts:Object.fromEntries(p.sources.map(s=>[s.id,loaded.data[s.id].length])),
   relations:p.relations,scope,warnings:loaded.warnings};
 const {edited,result,path,definition}=await previewFiles({api,env,p,policy,html,metadata});
 if(edited)return edited;
 if(publish)throw Error('地理可视化入口不可用，未发布。');
 const delivery='[打开地图]('+path+') 已生成并校验，请直接交付此链接。'+detailHint(p)+
   (scope.views?'按 scope.views 报告各图范围，counts 是附件中各来源去重后的行数。':'');
 if(policy.blocked){
   result.warnings.push('本轮仅预览，已阻止工具请求的草稿写入。');
   return {...result,writeBlocked:true,delivery:delivery+'只交付预览，不保存、不发布。'};
 }
 if(!policy.draft)return {...result,delivery};
 try{
   const saved=await save(api,p);
   return {...result,draft:saved,delivery:'已回读核对，交付 [打开应用草稿]('+saved.href+')'+detailHint(p)};
 }catch(error){
   const cause=error.status?'HTTP '+error.status:'请核对工作区、应用绑定及访问权限';
   throw Error('草稿保存或回读失败，'+cause+'。保留预览 '+path+' 和声明 '+definition+'，请先核对已有草稿。');
 }
}
execute().then(result=>console.log(JSON.stringify(result))).catch(e=>{
 const reason=e.message||'请核对输入和运行环境';
 console.error('空间分析未完成',reason.slice(0,250));process.exitCode=1;
});
