import {blank,withLayer,catalogue,describe,suggest} from '../portable/new-map.mjs';
import {digest} from '../portable/protocol.mjs';
import {identity} from '../portable/protocol.mjs';
import {loadMapSources} from './sources.mjs';
import {shape,checkPlan} from '../src/multi/model.mjs';
import {createState} from '../src/multi/state.mjs';
import {filename,binding,readTiles,saveTiles,listTiles} from '../applications/chora/business-store.mjs';
import {overviewSize,pyramid} from '../applications/chora/business-pyramid.mjs';
import {decideTiles} from './tile-policy.mjs';
import {scheduleTiles,writeConfirmed} from './tile-platform.mjs';

export const directory='chora-personal-maps-v1/';
const field=/^[\p{L}_][\p{L}\d_-]*$/u;
export function creation(text){
 const q=text.normalize('NFKC').trim(),names=[...q.matchAll(/《([^《》\n]+)》/g)];
 const body=q.replace(/《[^》]*》/g,'');
 if(!/(新建|创建|绘制|制作|生成).*(地图|点图|线图|面图)/.test(body)||!/保存(?:为|到)?(?:我的地图|私有)?草稿/.test(body))return;
 const sources=[...body.matchAll(/(本体|指标视图)\s*([\w-]+)/g)];
 if(names.length!==1||sources.length!==1||/筛选|仅限|只显示|只保留|分组|前\d+|发布|共享|统计|叠加|条件|过滤|排除/.test(body))throw Error('请核对单个来源和草稿名称');
 const name=names[0][1].trim(),type=sources[0][2],kind=sources[0][1]==='本体'?'ontology':'metric';
 if(!name||!type)throw Error('缺少名称');
 const spec={kind,type};
 for(const [key,label] of Object.entries({key:'主键',x:'经度',y:'纬度',geometry:'几何',measure:'度量'})){
   const match=new RegExp(label+'(?:字段)?[: ]+([\\p{L}_][\\p{L}\\d_-]*)','u').exec(body);
   if(match)spec[key]=match[1];
 }
 return {name,spec};
}
export function validateSpec(spec){
 if(!spec||!['ontology','metric'].includes(spec.kind)||!/^[-\w]+$/.test(spec.type)||
    Object.keys(spec).some(k=>!['kind','type','key','x','y','measure','geometry'].includes(k))||
    !Object.entries(spec).every(([k,v])=>typeof v==='string'&&(k==='type'||field.test(v)))||
    !spec.key||!(spec.geometry?!spec.x&&!spec.y:spec.x&&spec.y&&spec.x!==spec.y))throw Error('来源绑定无效');
}
export async function resolveSpec(api,input){
 const spec={...input};
 if(spec.kind==='ontology'){
   const choices=(await catalogue(api)).filter(c=>c.id===spec.type||c.name===spec.type);
   if(choices.length!==1)throw Error('无法唯一定位本体');
   const c=await describe(api,choices[0].id);
   spec.type=c.className;
   spec.key??=c.attrs.find(a=>a.primaryKey).name;
   if(!spec.geometry&&!spec.x&&!spec.y){
     if(c.attrs.some(a=>a.name==='geometry'))spec.geometry='geometry';
     else {spec.x=suggest(c.attrs,'x');spec.y=suggest(c.attrs,'y')}
   }
 }else{
   const {data}=await api('/api/data-query/metricView/queryList',{method:'POST',body:{}});
   const views=data.filter(v=>v.status==='PUBLISHED'&&(v.id===spec.type||v.name===spec.type));
   if(views.length!==1)throw Error('无唯一可用已发布指标视图');
   spec.type=views[0].id;
 }
 validateSpec(spec);
 return spec;
}
export async function materialize(api,spec,title){
 validateSpec(spec);
 const {measure,...binding}=spec;
 const source={...binding,id:'sites',name:spec.type};
 const loaded=await loadMapSources(api,{sources:[source],maps:[]},{sources:[source]});
 const rows=loaded.data.sites;
 if(!rows?.length||loaded.warnings.length)throw Error('缺少完整空间数据');
 const kinds=new Set(rows.map(r=>shape(r,source)?.type?.replace(/^Multi/,'')));
 const type=({Point:'Point',LineString:'Line',Polygon:'Polygon'})[[...kinds][0]];
 if(!type||kinds.size!==1||rows.some(r=>shape(r,source).type==='MultiPoint'||measure&&!Number.isFinite(r[measure])))throw Error('图层几何或度量不一致');
 const plan=withLayer(blank(title),loaded.sources[0],{type,map:'map'});
 if(measure)plan.layers[0].measure=measure;
 checkPlan(plan);
 return {plan,data:loaded.data};
}
export function layerInput(plan,data,id){
 const state=createState(plan,null,{});
 Object.assign(state.rows,data);
 const l=state.p.layers.find(l=>l.id===id),item=state.rendered.value[id];
 if(!item?.data?.length||item.error||item.warning)throw Error('图层无法切片');
 const points=item.data.map(({position,geometry,value})=>l.type==='Point'?[...position.slice(0,2),value]:[geometry,value]);
 return {points,source:item.source,measure:l.measure??null,id};
}
export async function personalMap(ctx,request,create,job){
 const {api,files,actor,appId,agentId,signal,stage,emit}=ctx;
 stage('核对本体或已发布指标视图、主键、经纬度或几何字段');
 const title=create?.name??'定时瓦片';
 const spec=await resolveSpec(api,create?.spec??job.spec);
 const key=job?.key??(await digest(JSON.stringify([actor.domainId,actor.id,appId,title]))).slice(0,32);
 const draft='chora-edit-'+key;
 const {plan,data}=await materialize(api,spec,title);
 const input={...layerInput(plan,data,plan.layers[0].id),draft};
 const {points,source,id,measure}=input;
 const cells=spec.geometry?null:overviewSize(points);
 const report={features:points.length,geometry:plan.layers[0].type,overviewCells:cells};
 const mode=job?.mode??(spec.geometry?(request.density?'RasterTile':'VectorTile'):decideTiles(request,points.length,cells,null));
 stage('生成业务瓦片，请核对范围和文件容量');
 const pairs=mode?await pyramid(points,!measure,signal,()=>{}):new Map();
 if(job&&!emit)throw Error('不能从工作区执行后台任务');
 signal.throwIfAborted();
 stage('复核身份及来源，检查同名个人草稿');
 const verifyOutput=async()=>{
   signal.throwIfAborted();
 const verify=await materialize(api,spec,title);
 if(JSON.stringify(input)!==JSON.stringify({...layerInput(verify.plan,verify.data,id),draft})||
    JSON.stringify(actor)!==JSON.stringify(await identity(api)))throw Error('来源变化');
 signal.throwIfAborted();
 };
 await verifyOutput();
 if(emit)return emit({input,actor,mode,report,pairs,scheduled:!!job,verifyOutput,requestedTime:request.time});
 const path=directory+key+'.json',entry={version:1,key,title,spec,mode,updatedAt:new Date().toISOString()};
 if((await listTiles(files,draft)).size)throw Error('存在同名缓存');
 const receipt=await files.writeFile(path,JSON.stringify(entry),{ifNoneMatch:'*'});
 stage('已写入个人草稿，瓦片未确认，请在我的地图中核对');
 const saved=await files.readFile(path);
 if(receipt.revision!==saved.metadata.revision||JSON.stringify(entry)!==await saved.data.text())throw Error('版本冲突');
 if(!mode)return {...report,status:'草稿已保存，总览未减少标记，保留原图'};
 const tilePath=filename(draft,id),secret=await binding([[actor.domainId,actor.id,appId],tilePath,source,measure],points);
 const written=await saveTiles(files,tilePath,secret,pairs,mode,null,()=>signal.throwIfAborted());
 if((await readTiles(files,written,secret)).pairs?.size!==pairs.size)throw Error('文件回读失败');
 const result={...report,status:'个人草稿与瓦片已保存，请到我的地图查看',pairs:pairs.size,mode};
 if(request.time){
   stage('地图和瓦片已保存，请核对定时任务');
   result.schedule=await scheduleTiles(api,agentId,'draft-'+key,id,request.time,mode,spec);
   await writeConfirmed(files,path,{...entry,task:result.schedule.task,taskRevision:result.schedule.revision,time:request.time},{ifMatch:receipt.revision});
 }
 return result;
}
