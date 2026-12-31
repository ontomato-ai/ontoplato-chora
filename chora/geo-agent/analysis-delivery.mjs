import {randomUUID} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {reachReport} from './reach-report.mjs';
import {analysisPlan} from './result-map.mjs';
import {arrangePage} from './page-layout.mjs';
import {resultTitle} from '../portable/result.mjs';
import {portablePlan} from '../portable/protocol.mjs';
import {deliverEditor} from '../portable/skill.mjs';

export async function deliverAnalysis({base,loaded,query:input,question,api,env,render,businessTitle}){
 // A display title may accompany analyze just as it does solve. It is never
 // an operation parameter and must not enter the replayable recipe.
 const {title:displayTitle,...query}=input;
 if(displayTitle!==undefined&&(typeof displayTitle!=='string'||!displayTitle.trim()))
   throw Error('分析标题须为非空文本。');
 const {datasets,...definition}=analysisPlan(loaded,query);
 const warnings=[...loaded.warnings];
 const view=arrangePage(definition,question,warnings);
 const suffix=randomUUID().slice(0,12);
 const title=businessTitle??displayTitle?.trim()??resultTitle(base,query);
 view.title=title;
 let plan,limitation;
 try{
   plan=portablePlan({...view,analysisRecipe:{version:1,base,query}});
 }catch(error){
   if(error instanceof TypeError||error instanceof ReferenceError)throw error;
   limitation='底图来源或计算参数不支持重新取数，仅提供本次计算结果。';
 }
 const count=datasets.result.rows.length;
 const rows=datasets.result.rows;
 const sample=rows.slice(0,5).map(row=>Object.fromEntries(Object.entries(row)
   .filter(([key,value])=>!['geometry','uncovered','edges','method','rowId'].includes(key)&&
     (typeof value!=='object'||value===null||Array.isArray(value)&&value.length<=17))));
 const stats=analysisStats(rows,query,loaded);
 const inputs=Object.fromEntries(loaded.sources.map(s=>[s.id,loaded.data[s.id].length]));
 const result={inputs,stats,...(query.op==='isochrone'?{reachReport:reachReport(rows)}:{}),sample,title,operation:query.op,source:query.from,count,counts:{result:count},warnings,
   path:plan?'outputs/map-'+suffix+'.html':'outputs/'+definition.sources[0].name+'-'+suffix+'.html'};
 const html=await render(JSON.stringify({...plan??view,datasets}));
 mkdirSync('outputs',{recursive:true});
 writeFileSync(result.path,html,{flag:'wx'});
 if(plan){
   result.definition='geo-'+suffix+'.json';
   writeFileSync(result.definition,JSON.stringify(plan),{flag:'wx'});
   const editor=await deliverEditor({result,plan,policy:{},api,env});
   if(editor)return editor;
   limitation='未找到地理可视化入口。';
 }
 return {...result,editorUnavailable:true,limitation,delivery:limitation+'仅交付 [查看分析结果]('+result.path+')，说明无法编辑，不要交付底图作为结果。'};
}

function analysisStats(rows,q,loaded){
 if(q.op==='union'){
   const count=q.ids?.length??loaded.data[q.from].length;
   return {summary:'合并 '+count+' 个区域，重叠只计一次，合并面积 '+rows[0].areaM2.toFixed(2)+' 平方米。'};
 }
 if(q.op==='simplify'){
   const before=rows.reduce((sum,r)=>sum+r.before,0),after=rows.reduce((sum,r)=>sum+r.after,0);
   return {before,after,reduced:before-after,summary:rows.length+' 条边界，顶点由 '+before+' 个减少到 '+after+' 个，共减少 '+(before-after)+' 个。'};
 }
 if(q.op==='hierarchy')return {summary:'去重后共 '+rows.length+' 格。'};
 if(q.op==='clusters'){
   const groups=new Set(rows.map(r=>r.cluster).filter(Boolean)).size;
   const isolated=rows.filter(r=>!r.cluster).length;
   return {groups,isolated,grouped:rows.length-isolated,summary:rows.length+' 个点中，'+(rows.length-isolated)+' 个点分成 '+groups+' 组，另有 '+isolated+' 个未分组。'};
 }
 if(q.op==='sites'){
   const candidates=loaded.data[q.to].length,demand=loaded.data[q.from].length;
   const totalGain=rows.reduce((n,r)=>n+r.gain,0);
   const count=new Set(rows.flatMap(r=>r.covered)).size;
   const summary='从 '+candidates+' 个候选位置中选出 '+rows.length+' 个，覆盖 '+demand+' 个需求点中的 '+count+' 个。';
   return {candidates,demand,count,totalGain,summary};
 }
 if(q.op==='hotspots'){
   const scores=rows.filter(r=>Number.isFinite(r.giStar)).sort((a,b)=>b.giStar-a.giStar);
   const sample=r=>({id:r.id,score:r.giStar});
   return {highest:scores.slice(0,3).map(sample),lowest:scores.slice(-3).reverse().map(sample)};
 }
 if(q.op==='nearestEach'){
   const found=rows.filter(r=>Number.isFinite(r.meters)).sort((a,b)=>a.meters-b.meters);
   return {matched:found.length,missing:rows.length-found.length,minimum:found[0]?.meters,maximum:found.at(-1)?.meters};
 }
 if(q.op==='regions')return {unique:new Set(rows.flatMap(r=>r.ids)).size,total:rows.reduce((n,r)=>n+r.count,0)};
 if(q.op==='coverage')return {percent:rows[0].coverage*100};
 if(q.op==='tour'||q.op==='route')return {kilometers:rows[0].meters/1000,seconds:rows[0].seconds,stops:rows[0].stops};
 if(['buffer','nearest','intersects','area'].includes(q.op)){
   const s=loaded.sources.find(s=>s.id===q.from);
   const index=new Map(loaded.data[q.from].map(r=>[r[s.key],r]));
   const places=rows.slice(0,20).map(({id,meters})=>{
     const r=index.get(id);
     return {id,meters,name:r?.name,category:r?.category};
   });
   return {places,partial:rows.length>places.length};
 }
}
