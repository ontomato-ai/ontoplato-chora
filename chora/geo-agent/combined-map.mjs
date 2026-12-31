import {applyScene} from './map-scene.mjs';
import {sameConfig} from '../src/spatial-assets.mjs';
import {bindObservations} from './observation-source.mjs';
import {joinSource} from './map-join.mjs';
import {composeWidgets,configureLayer} from './map-components.mjs';
import {choose,checkChoice} from './map-choice.mjs';
import {resolveSpec,materialize,layerInput,directory} from './personal-map.mjs';
import {digest,identity} from '../portable/protocol.mjs';
import {checkPlan} from '../src/multi/model.mjs';
import {blank,withLayer,describe} from '../portable/new-map.mjs';
import {overviewSize,pyramid} from '../applications/chora/business-pyramid.mjs';
import {decideTiles} from './tile-policy.mjs';
import {binding,filename,listTiles,readTiles,saveTiles} from '../applications/chora/business-store.mjs';
import {scheduleTiles,writeConfirmed} from './tile-platform.mjs';

export async function combinedData(api,spec,title,signal,question,replay=false){
 if(!Array.isArray(spec.layers)||!spec.layers.length||!replay&&!question&&new Set(spec.layers.map(s=>s.type)).size!==spec.layers.length)throw Error('无效来源');
 let plan=blank(title);
 const data={},counts={};
 for(const [i,choice] of spec.layers.entries()){
   signal?.throwIfAborted();
   const bind=await resolveSpec(api,{kind:'ontology',type:choice.type,...choice.measure&&{measure:choice.measure}});
   if(bind.type!==choice.type)throw Error('来源已变化');
   const meta=await describe(api,bind.type);
   const {plan:single,data:values}=await materialize(api,bind,title);
   const fields=new Set(Object.keys(single.sources[0].display.labels));
   const match=checkChoice(choice,fields,question,replay);
   const source={...single.sources[0],id:'sites'+i,name:meta.classDesc?.split("\n")[0]||bind.type};
   counts[source.id]=values.sites.length;
   const joined=choice.join?await joinSource(api,choice.join,source,values.sites,signal,question,replay):values.sites;
   data[source.id]=joined.filter(match);
   if(!data[source.id].length)throw Error('当前筛选无可用数据');
   plan=withLayer(plan,source,{map:'map',type:single.layers[0].type});
   const layer=plan.layers.at(-1);
   if(bind.measure)layer.measure=bind.measure;
   layer.color=['#2169b4','#c45122','#158366','#8547ad'][i%4];
   configureLayer(plan,layer,choice,data[source.id]);
   if(layer.live){
     if(spec.layers.length!==1)throw Error('请核对实时点图，只允许单一来源');
     layer.liveNote=meta.classDesc?.split('\n').slice(1).join(' ')||'';
   }
   composeWidgets(plan,choice,source,data[source.id]);
   for(const n of plan.nodes.filter(n=>n.source===source.id&&n.config.history)){
     n.config.archive=await bindObservations(api,source,layer,n.config);
   }
   if(layer.observed){
     const selected=[layer.nameField,source.key,layer.category,layer.velocity,layer.stateField,layer.bearing,layer.observed].filter(Boolean);
     layer.infoFields=JSON.stringify([...new Set(selected)]);
     if(layer.nameField)layer.infoTitle=layer.nameField;
     for(const n of plan.nodes.filter(n=>n.source===source.id)){
       if(n.component==='ChoraInfoCard'&&layer.nameField)n.config.infoTitle=layer.nameField;
       if(n.component==='ChoraBar')n.config.mark='horizontal';
       n.name=n.name.slice((source.name+' · ').length);
       if(n.config.viewport)n.name='视野内对象';
       if(n.config.history)n.name='历史轨迹 · 北京时间';
     }
   }
 }
 applyScene(plan,data,spec.layers);
 plan.layers.sort((a,b)=>['Polygon','Line','Point'].indexOf(a.type)-['Polygon','Line','Point'].indexOf(b.type));
 checkPlan(plan);
 return {plan,data,counts};
}
async function build(ctx,spec,title,draft,request,job){
 const {plan,data,counts}=await combinedData(ctx.api,spec,title,ctx.signal),items=[];
 for(const l of plan.layers){
   const choice=spec.layers[plan.sources.findIndex(s=>s.id===l.source)];
   const components=['ChoraMap',choice.view?.component??'Chora'+l.type+'Layer',...choice.widgets.flatMap(w=>[w.component,...w.panel?[w.panel]:[]])];
   const records=data[l.source];
   const summary={inputRows:counts[l.source],...choice.join?{matches:records.reduce((sum,r)=>sum+r.matchCount,0),matched:records.filter(r=>r.matchCount).length}:{}};
   if(l.voyage||!['Point','Line','Polygon'].includes(l.type)){
     if(job||request.time||request.explicit)throw Error('专题图层需要保留原始渲染，不能替换为瓦片');
     items.push({input:{draft,id:l.id},mode:null,pairs:new Map(),report:{type:l.type,features:records.length,components,...summary,pairs:0}});
     continue;
   }
   const input={...layerInput(plan,data,l.id),draft},rows=input.points;
   const cells=l.type==='Point'?overviewSize(rows):null;
   const selected=choice.view?.component==='ChoraVectorTileLayer'?'VectorTile':choice.view?.component==='ChoraRasterTileLayer'?'RasterTile':null;
   const mode=selected??(job?job.mode:l.type==='Point'?decideTiles(request,rows.length,cells,null):
     request.density&&!request.vector?'RasterTile':'VectorTile');
   const pairs=mode?await pyramid(rows,!input.measure,ctx.signal,()=>{}):new Map();
   items.push({input,mode,pairs,report:{type:l.type,source:l.name,features:rows.length,overviewCells:cells,
     components,...summary,pairs:pairs.size}});
 }
 return {items,data,plan};
}
async function saveCombined(ctx,spec,entry,items,original){
 const {files,actor,appId,api,signal,stage}=ctx;
 const {plan,data}=await combinedData(api,spec,entry.title,signal);
 if(JSON.stringify(await identity(api))!==JSON.stringify(actor))throw Error('身份变化');
 if(JSON.stringify([plan,data])!==original)throw Error('业务结果发生变化');
 for(const {input,mode} of items){
   if(!mode)continue;
   const next={...layerInput(plan,data,input.id),draft:input.draft};
   if(JSON.stringify(next)!==JSON.stringify(input))throw Error('业务数据已变化');
 }
 if((await listTiles(files,items[0].input.draft)).size)throw Error('已有同名瓦片');
 signal.throwIfAborted();
 const path=directory+entry.key+'.json';
 const receipt=await files.writeFile(path,JSON.stringify(entry),{ifNoneMatch:'*'});
 stage('已写入个人地图，请在我的地图中核对瓦片');
 const saved=await files.readFile(path);
 if(saved.metadata.revision!==receipt.revision||await saved.data.text()!==JSON.stringify(entry))throw Error('版本变化');
 for(const {input,mode,pairs} of items){
   if(!mode)continue;
   const tile=filename(input.draft,input.id);
   const key=await binding([[actor.domainId,actor.id,appId],tile,input.source,input.measure],input.points);
   const file=await saveTiles(files,tile,key,pairs,mode,null,()=>signal.throwIfAborted());
   if((await readTiles(files,file,key)).pairs?.size!==pairs.size)throw Error('瓦片回读异常');
 }
 return receipt;
}
export async function combinedMap(ctx,question,choices,request,job){
 const {api,files,actor,appId,agentId,emit,stage}=ctx;
 stage('请核对业务名称、筛选字段和原话条件');
 const {name:title,spec}=job?{name:'例行地图',spec:job.spec}:await choose(api,question,choices);
 const key=job?.key??(await digest(JSON.stringify([actor.domainId,actor.id,appId,title]))).slice(0,32);
 stage('请检查来源权限、筛选结果、字段类型及数据规模');
 const {items,data,plan}=await build(ctx,spec,title,'chora-edit-'+key,request,job);
 const report={layers:items.map(i=>i.report),pairs:items.reduce((n,x)=>n+x.pairs.size,0)};
 if(emit){
   if(job){
     stage('快照输出前重新读取全部关联来源并核对身份');
     const verifyOutput=async()=>{
     ctx.signal.throwIfAborted();
     const latest=await combinedData(api,spec,title,ctx.signal);
     if(JSON.stringify([plan,data])!==JSON.stringify([latest.plan,latest.data]))throw Error('来源变化');
     if(JSON.stringify(actor)!==JSON.stringify(await identity(api)))throw Error('身份变化');
     ctx.signal.throwIfAborted();
     };
     await verifyOutput();
     for(const item of items){
       if(JSON.stringify(actor)!==JSON.stringify(await identity(api)))throw Error('身份变化');
       ctx.signal.throwIfAborted();
       await emit({...item,actor,scheduled:true,verifyOutput});
     }
   }else await emit({...items[0],actor,choices});
   return {...report,status:job?'已生成后台快照':'已生成，草稿保存情况请看工作区通知'};
 }
 if(job)throw Error('不允许从工作区执行任务');
 const modes=new Set(items.map(i=>i.mode).filter(Boolean));
 if(request.time&&modes.size>1)throw Error('定时任务需要统一瓦片模式');
 const mode=items.find(i=>i.mode)?.mode??'VectorTile';
 const entry={version:2,key,title,spec,mode,updatedAt:new Date().toISOString()};
 stage('请检查同名地图、来源或文件空间');
 const receipt=await saveCombined(ctx,spec,entry,items,JSON.stringify([plan,data]));
 if(request.time){
   stage('地图已保存，请核实平台任务和地图关联');
   const path=directory+key+'.json',latest=await files.readFile(path);
   if(latest.metadata.revision!==receipt.revision||JSON.stringify(await identity(api))!==JSON.stringify(actor))throw Error('地图状态发生变化');
   const task=await scheduleTiles(api,agentId,'draft-'+key,'layers',request.time,mode,spec);
   await writeConfirmed(files,directory+key+'.json',{...entry,task:task.task,taskRevision:task.revision,time:request.time},{ifMatch:receipt.revision});
   report.schedule=task;
 }
 return {...report,status:'个人地图已保存 · '+items.length+' 个图层'};
}

export async function readCombined(api,view){
   if(view.blankDraft||view.analysisRecipe||!Array.isArray(view.choraLayers)||view.choraLayers.length!==view.sources.length)
     throw Error('地图来源不一致');
   const {plan,data}=await combinedData(api,{layers:view.choraLayers},view.title,undefined,undefined,true);
   if(!sameConfig(plan.sources,view.sources))throw Error('业务来源或字段已变化，请重新核对地图。');
   return {data,datasets:{}};
}
