import {movementGuidance} from './movement-options.mjs';
import {sceneInput,sceneGuidance} from './scene-input.mjs';
import {sceneChoices} from './map-scene.mjs';
import {marketBinding} from '../portable/market-binding.mjs';
import {appliedFeatures} from '../applications/chora/preview-continuation.mjs';
import {groupingChange,presentationChange} from '../applications/chora/design-context.mjs';
import {checkWidgetEvidence} from './widget-evidence.mjs';
import {discoverFields,playbackGuidance} from './field-discovery.mjs';
import {gridCounts} from './grid-counts.mjs';
import {probeGuard,previousArchives} from './probe-guard.mjs';
import {sessionChoices,checkEvidence,spatialCounts} from './session-options.mjs';
import {requestedDays} from './business-days.mjs';
import {design} from './design.mjs';
import {shape} from "../src/multi/model.mjs";
import {businessStats,comparisons,chatReport,composeLimit,sourceChoices} from './compose-facts.mjs';
import {catalog} from './map-components.mjs';
import {inspectSources} from './map-choice.mjs';
import {client} from './client.mjs';
import {runQuestion} from './request-coverage.mjs';
import {maintain} from './tile-maintenance.mjs';
import {writeSnapshotBatch} from './snapshot-output.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {binding,filename,saveTiles} from '../applications/chora/business-store.mjs';

async function emit(appId,batch,{verifyOutput,input,actor,mode,report,pairs,scheduled,requestedTime,choices}){
 await mkdir('outputs',{recursive:true});
 const file='outputs/chora-tiles-'+(scheduled?input.id+'-':'')+crypto.randomUUID();
 if(scheduled){
   const {source,measure,points,draft,id}=input;
   const path=filename(draft,id);
   const key=await binding([[actor.domainId,actor.id,appId],path,source,measure],points);
   await saveTiles({async writeFile(_,blob){
     if(!verifyOutput||batch.verify&&batch.verify!==verifyOutput)throw Error('快照来源校验不一致');
     batch.verify=verifyOutput;
     batch.entries.push({path:file+'.bin',bytes:new Uint8Array(await blob.arrayBuffer())});
   }},path,key,pairs,mode,null,()=>{});
 }else{
   await writeFile(file+'.json',JSON.stringify({kind:'chora-tiles',version:1,choices}),{flag:'wx'});
 }
 return {...report,mode,pairs:pairs.size,status:!pairs.size?'总览无聚合收益，已请求工作区仅保存个人草稿':scheduled?'已生成本次私有会话瓦片快照，工作区打开时另行刷新':requestedTime?'已生成，保存和每日任务是否成功以工作区通知为准':'已生成，保存结果见工作区通知'};
}
export async function main(env,config){
 let stage='核验本轮用户指令',prior=[],attempt;
 const [verb,...args]=process.argv.slice(2);
 try{
   const api=client(env.ONTOMATO_WORKBENCH_URL,env.ONTOMATO_ONTOLOGY_URL,env.ONTOMATO_TK);
   if(typeof CHORA_MARKET_DOMAIN!=='undefined'){
     stage='请核对当前域的地理插件、会话及智能体授权';
     config=(await marketBinding(api,CHORA_MARKET_DOMAIN,env.ONTOMATO_SESSION_ID)).config;
     stage='核验本轮用户指令';
   }
   const question=await runQuestion(api,env,{onToolResults:results=>{prior=results}});
   if(!question)throw Error('question');
   const probe=probeGuard(verb,args,prior);
   if(probe.stop){console.log(JSON.stringify({next:probe.stop}));return}
   if(verb==='design'){
     attempt=probe.key;
     stage='请在会话初始工作目录直接运行 node 技能绝对路径，不要 cd。核对参数';
     const input=JSON.parse(args.join(' '));
     const patch=typeof input?.grouping==='boolean'&&Object.keys(input).length===1;
     const {config:requested,corrections}=patch?{config:null,corrections:[]}:sceneInput(sessionChoices(input));
     const signal=AbortSignal.timeout(120000);
     const context=patch?await groupingChange(api,env.ONTOMATO_SESSION_ID,env.ONTOMATO_RUN_ID,input.grouping,question,signal):
       await presentationChange(api,env.ONTOMATO_SESSION_ID,env.ONTOMATO_RUN_ID,requested,question,signal);
     const config=context?.config??sceneChoices(requested,question);
     if(process.cwd().split('/').includes('skills'))throw Error('cwd');
     stage='读取来源并校验图层、控件和字段';
     checkEvidence(config,question);
     checkWidgetEvidence(config,question);
     const {facts,plan,data}=await design(api,config,context?.question??question,signal);
     const stats=comparisons(plan,data,question,(row,source)=>{
       const geometry=shape(row,source);
       return geometry.type==='Point'?geometry.coordinates.slice(0,2):undefined;
     },config);
     config.forEach(({join},i)=>{
       const source=plan.sources[i];
       if(join)stats.push({source:source.name,spatial:spatialCounts(data[source.id],join)});
     });
     stats.push(...businessStats(plan,data,config,question),...gridCounts(plan,data));
     stage='会话附件写入，请从初始工作目录运行，禁止 cd 到技能目录';
     await mkdir('outputs',{recursive:true});
     await writeFile('outputs/chora-explore-'+crypto.randomUUID()+'.json',JSON.stringify({version:facts.live?3:2,config,facts,...context&&{continuationOf:context.continuationOf,grouping:context.grouping}}),{flag:'wx'});
     console.log(JSON.stringify({marker:'ExploreReady',...corrections.length&&{corrections},applied:appliedFeatures(config,facts),next:'已出图。按 applied.scene 核对投影与运镜。只按 applied 的 grouped 聚合、live 自动刷新、playback 回放和 history 历史绑定实际布尔值说明功能，不推测。立即交付，不再调用工具。',title:plan.title,facts,stats}));return;
   }
   if(verb==='compose'&&composeLimit(prior)){
     console.log(JSON.stringify({error:'本轮已生成或已达纠错上限，请停止调用并核对工作区通知。'}));return;
   }
   if(verb==='fields'){
     stage='核对所选空间来源、坐标与字段。请从 atlas 原样复制 type';
     const {sources,unavailable}=await discoverFields(api,args,question,previousArchives(prior));
     console.log(JSON.stringify({choraProbe:probe.key,sources,unavailable,days:requestedDays(question),next:movementGuidance(sources,question)+sceneGuidance(sources,question)+'只用 sources 中的可用来源。每层只选必要组件，非输入组件同层不可重复。控制栏仅在子控件 panel 中引用。对比指标必须有原话要求的汇总方式，无依据保留明细。点位按相邻单元划分时，view.component 可用 ChoraH3Layer 或 ChoraQuadbinLayer，不绑定虚构计数字段。design 直接返回非空格数、每格最大记录数、并列格数与一个代表格边界，无需另查。指定自然日必须用 day 操作和 days 中的日期，多日用 any。按日比较可用 ChoraTimeSeries 明确 operation 和 measure。operation 仅用大写 COUNT SUM AVG MIN MAX。最强对应 MAX，须选择数值随强度增大的字段，反向指标不能替代。顶级不要填 measure。已核实真实数据，mentioned 是原话命中的值。各图层必须显式提供 widgets 数组。同一数值的上下界可用一个 ChoraRange 绑定 config.measure，返回 MIN 与 MAX，不重复放置 ChoraFormula。需要按中间对象的关联数筛选时，使用 join.join 和 join.filter，外层统计中间对象数。不要给原话未要求的合计、均值或极值。'+playbackGuidance(sources)+'下一步立即在会话初始目录运行 node 技能绝对路径/tiles.cjs design 加单引号包围的图层数组，不要 cd 或另查脚本，不填 cue。'}));return;
   }
   if(verb==='atlas'){console.log(JSON.stringify({choraProbe:probe.key,sources:(await inspectSources(api,[])).map(([type,name])=>({type,name})),components:catalog(),next:'涉及实时追踪时请同时核实语义匹配的当前对象和历史来源，勿只看历史归档。请复制所需 type，使用 tiles.cjs fields 一次核实字段与原话命中的值。不要使用序号。'}));return}
   if(verb==='components'){console.log(JSON.stringify(catalog()));return}
   if(verb==='catalog'){
     stage="请输入 atlas 中 type 的原始字符串，不要使用行号或名称，多个 type 用空格隔开";
     console.log(JSON.stringify(await inspectSources(api,args)));
     return;
   }
   const {config:choices,corrections}=verb==='compose'?
     sceneInput(sourceChoices(question,JSON.parse(args.join(' ')))):{};
   const batch={entries:[]};
   const outcome=await maintain({...config,api,question,choices,emit:result=>emit(config.appId,batch,result),
     signal:AbortSignal.timeout(120000),stage:s=>{stage=s}});
   if(batch.entries.length){
     stage='复核快照写入前后的权限及来源，失败时撤回本次输出';
     await writeSnapshotBatch(batch.entries,batch.verify);
   }
   console.log(JSON.stringify(outcome.layers?{...chatReport(outcome),...corrections?.length&&{corrections}}:verb==='compose'?{...outcome,marker:'ChoraComposeRejected'}:outcome));
 }catch(e){
   console.log(JSON.stringify({error:['design','compose'].includes(verb)&&/^(请核对|组件不适用|当前筛选|缺少完整|请从当前|图层几何)/.test(e.message)?e.message:stage,status:e.status??e.name,...verb==='design'?{marker:'ExploreRejected',rejectedPlan:attempt}:{},...verb==='compose'?{marker:'ChoraComposeRejected',next:'只允许纠正一次，请核对组件配置，不再重复运行。'}:{}}));
   process.exitCode=1;
 }
}
