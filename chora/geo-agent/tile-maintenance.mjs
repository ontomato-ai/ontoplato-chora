import {combinedMap} from './combined-map.mjs';
import {creation,personalMap,layerInput} from './personal-map.mjs';
import {tileRequest,decideTiles} from './tile-policy.mjs';
import {scheduleTiles} from './tile-platform.mjs';
import {openEditor} from '../portable/storage.mjs';
import {identity,editorLocation} from '../portable/protocol.mjs';
import {libraryRows} from '../portable/library.mjs';
import {readMap} from '../portable/data.mjs';
import {createState} from '../src/multi/state.mjs';
import {overviewSize,pyramid} from '../applications/chora/business-pyramid.mjs';
import {binding,filename,listTiles,readTiles,saveTiles} from '../applications/chora/business-store.mjs';

async function target(api,actor,appId,q){
 const refs=[...q.matchAll(/(?:draft-|chora-edit-)([a-f0-9]{32})\b/g)];
 const titles=[...q.matchAll(/《([^》]+)》/g)];
 if(refs.length===1&&!titles.length)return 'draft-'+refs[0][1];
 if(titles.length!==1||refs.length)throw Error('target');
 const rows=await libraryRows(api,actor,await editorLocation(api,false,appId));
 const matches=rows.filter(r=>r.mine&&r.editable&&r.kind==='草稿'&&r.title===titles[0][1]);
 if(matches.length!==1)throw Error('ambiguous');
 return matches[0].ref;
}
async function snapshot(api,actor,appId,ref,layerId){
 const s=await openEditor(api,ref,undefined,{workspace:true,workspaceApp:appId});
 if(!s.editable||!s.draft||s.actor.id!==actor.id||s.actor.domainId!==actor.domainId)throw Error('identity');
 const state=createState(s.original,null,{});
 const layers=state.p.layers.filter(l=>!layerId||l.id===layerId);
 if(layers.length!==1)throw Error('layer');
 const [l]=layers;
 if(!['Point','Line','Polygon'].includes(l.type)||l.summary||l.measure==='$count'||!state.p.sources.some(a=>a.id===l.source&&['metric','ontology'].includes(a.kind)))throw Error('unsupported');
 const {data}=await readMap(api,s.original);
 return {...layerInput(s.original,data,l.id),draft:s.ids.draft,revision:s.draft.revision};
}
export async function maintain({api,files,appId,domainId,agentId,question,signal,stage,emit,choices}){
 const task=/^Chora 个人地图例行更新 ([a-f0-9]{32}) (VectorTile|RasterTile) (\{[^\n]+\})$/.exec(question);
 const job=task?{key:task[1],mode:task[2],spec:JSON.parse(task[3])}:null;
 const req=job?{refresh:true}:tileRequest(question,!!choices);
 if(!req.refresh&&!req.allowed)return {status:'未写入，请核对授权、需求和北京时间每日 HH:mm'};
 const actor=await identity(api);
 if(domainId&&actor.domainId!==domainId)throw Error('domain');
 stage('请指定单个本体或指标视图和《地图名称》');
 if(choices||job?.spec?.layers)return combinedMap({api,files,actor,appId,agentId,signal,stage,emit},question,choices,req,job);
 const create=job?null:creation(question);
 if(job||create)return personalMap({api,files,appId,agentId,actor,signal,stage,emit},req,create,job);
 stage('请指定唯一私有草稿《完整名称》或草稿编号');
 const ref=req.ref??await target(api,actor,appId,question);
 const layer=req.layer??question.match(/图层编号[：: ]*([a-zA-Z][\w-]*)/)?.[1];
 stage('核对草稿编辑权限、单个业务图层和可读数据');
 const input=await snapshot(api,actor,appId,ref,layer);
 const {points,source,measure,id,draft}=input;
 const cells=points[0][0]?.type?null:overviewSize(points),report={features:points.length,overviewCells:cells,layer:id};
 if(emit){
   const mode=decideTiles(req,points.length,cells,req.refresh?{mode:req.mode}:null);
   if(!mode)return {...report,status:'总览未减少标记，保留原图层'};
   stage('按当前授权数据生成瓦片');
   const pairs=await pyramid(points,!measure,signal,()=>{});
   stage('快照输出前复核草稿修订、来源和身份');
   signal.throwIfAborted();
 const verifyOutput=async()=>{
   signal.throwIfAborted();
   if(JSON.stringify(input)!==JSON.stringify(await snapshot(api,actor,appId,ref,id))||
      JSON.stringify(actor)!==JSON.stringify(await identity(api)))throw Error('changed');
   signal.throwIfAborted();
 };
 await verifyOutput();
   return emit({input,actor,mode,report,pairs,scheduled:!!req.refresh,verifyOutput,requestedTime:req.time});
 }
 if(req.refresh)throw Error('scheduled');
 stage('读取当前用户应用文件');
 const path=filename(draft,id),entry=(await listTiles(files,draft)).get(id);
 const key=await binding([[actor.domainId,actor.id,appId],path,source,measure],points);
 const prior=entry&&await readTiles(files,entry,key);
 const mode=decideTiles(req,points.length,cells,prior);
 if(!mode)return {...report,status:req.refresh?'文件已移除，未重建':'总览未减少标记，保留原图层'};
 const pairs=prior?.pairs??await pyramid(points,!measure,signal,()=>{});
 const changed=!prior?.pairs||prior.mode!==mode;
 if(changed){
   stage('写入前复核来源及草稿修订');
   if(JSON.stringify(input)!==JSON.stringify(await snapshot(api,actor,appId,ref,id)))throw Error('changed');
   stage('条件写入并回读应用文件');
   const receipt=await saveTiles(files,path,key,pairs,mode,entry?.revision,()=>signal.throwIfAborted());
   const saved=await readTiles(files,receipt,key);
   if(saved.mode!==mode||saved.pairs?.size!==pairs.size)throw Error('verify');
 }
 const result={...report,status:changed?'已保存并回读':'输入未变，复用文件',mode,pairs:pairs.size};
 if(req.time){
   stage('瓦片已核验，定时任务未确认，请在平台任务列表核对');
   result.schedule=await scheduleTiles(api,agentId,ref,id,req.time,mode);
 }
 return result;
}
