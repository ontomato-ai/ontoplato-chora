import {z} from 'zod';
import {shape} from '../src/multi/model.mjs';
import {encodeSteps,remoteOps,operations} from '../src/analysis/definition.mjs';
import {executeAnalysis} from '../src/analysis/execute.mjs';
import {calculate} from './spatial.mjs';

// Only internal argument names appear in the model-facing catalogue. Examples never supply defaults.
const basic={
 distance:['两地直线相距多远','a b'],nearest:['离这里最近的是哪家','center'],buffer:['附近有哪些','center radius'],
 nearestEach:['每个地方分别离哪家最近','to? ids? targetIds?'],buffers:['给每个地点画服务范围','radius ids?'],
 area:['每片地方各有多大','ids?'],union:['连成一片，重叠只算一次','ids?'],
 intersection:['两片区域重合在哪里','to ids? targetIds? radius?'],coverage:['服务范围占总面积几成','to ids? targetIds? radius?'],
 blindSpots:['哪片地方还服务不到','to ids? targetIds? radius?'],regions:['每个社区有多少设施','to'],
 intersects:['找出碰到这个范围的对象','geometry'],clusters:['哪些点扎堆','radius minPoints'],
 hotspots:['周边哪些地方的数值集中偏高或偏低','radius measure'],sites:['从备选位置挑几个覆盖更多需求','to radius limit measure?'],
 route:['两地怎么走最快或路程最短','start end cost'],tour:['这些地方都跑一遍，怎么排顺序','start stops cost returnToStart'],
 isochrone:['规定时间内能走到哪','start seconds'],H3:['按蜂窝格统计数量','resolution'],Quadbin:['按方格统计数量','resolution'],
 hours:['每小时有多少条记录','']
};
const text=z.string().trim().min(1).max(160).refine(s=>!/[<>\x00-\x1f]/.test(s));
const id=z.union([text,z.number().int()]),list=z.array(id).min(1);
const point=z.union([z.tuple([z.number().min(-180).max(180),z.number().min(-90).max(90)]),z.strictObject({source:text,id})]);
const positive=z.number().positive(),integer=positive.int(),bool=z.boolean();
const params={a:point,b:point,center:point,to:text,radius:positive,seconds:positive,ids:list,targetIds:list,measure:text,
 minPoints:integer,limit:integer,geometry:z.union([z.strictObject({source:text,id}),z.strictObject({type:text,coordinates:z.array(z.unknown())})]),
 start:id,end:id,stops:list.max(15),returnToStart:bool,cost:z.enum(['seconds','meters']),resolution:z.int().min(0).max(18)};
const road={startField:text,endField:text,secondsField:text.optional(),bothField:text.optional(),bidirectional:bool.optional()};
const roads=new Set(['route','tour','isochrone']);
export function parseTask(input){
 const op=input?.op;
 if(!Object.hasOwn(basic,op))throw Error('请核对要计算的业务目标');
 const schema={op:z.literal(op),from:text,title:text,...roads.has(op)?road:{}};
 for(const k of language[op][1].split(' ').filter(Boolean)){
   const name=k.replace('?','');
   schema[name]=k.endsWith('?')?params[name].optional():params[name];
 }
 const result=z.strictObject(schema).safeParse(input);
 if(!result.success)throw Error('请核对业务条件，缺失或格式错误的内部参数 '+result.error.issues.map(i=>i.path.join('.')).join('、'));
 const q=result.data;
 if(op==='H3'&&q.resolution>15)throw Error('蜂窝格层级超出范围');
 if(roads.has(op)){
   if((q.bidirectional===undefined)===!q.bothField)throw Error('这些道路都可以双向通行吗？请核实后再计算。');
   if((op==='isochrone'||q.cost==='seconds')&&!q.secondsField)throw Error('请确认要按哪个时段的通行时间计算');
 }
 return q;
}
const additional={
 simplify:['边界减少拐点','tolerance 米'],transform:['换成网页地图用的米制坐标',''],
 concave:['沿点群外围贴着点围一圈','maxEdge 米'],hierarchy:['用格子铺满区域','grid=H3或Quadbin resolution gridAction=fill'],
 filter:['只留下某类对象','field equals'],boundary:['某一版的正式范围','boundaryId versionField equals'],
 style:['按类别上色','category scale=category'],radius:['某个对象周围的其他对象','centerId radius excludeCenter']
};
export const language={...basic,...Object.fromEntries(['simplify','hierarchy','concave'].map(k=>[k,additional[k]]))};
export function taskPlan(command,raw,question){
 if(command==='steps')return {steps:stepsFor(raw)};
 const {title,...q}=raw??{};
 if(Object.hasOwn(additional,q.op)){
   if(!text.safeParse(title).success)throw Error('请提供简短的业务标题');
   return {steps:stepsFor([q])};
 }
 const task=parseTask(raw);
 if(['H3','Quadbin'].includes(task.op)&&/(?:铺满|填满|填充|覆盖整个区域)/.test(question)&&!/(?:不要|不用|无需|不必|别)(?:再|重新)?(?:铺满|填满|填充|覆盖整个区域)/.test(question)){
   return {steps:stepsFor([{op:'hierarchy',grid:task.op,from:task.from,resolution:task.resolution,gridAction:'fill'}])};
 }
 return {task};
}
export function catalogue(bindings){
 const sources=bindings.sources.filter(s=>s.geometry||s.x&&s.y||s.time||
   bindings.fields[s.type].some(f=>/^(geometry|geom|geojson|boundary|observed_at|recorded_at|区域边界|采集时间)$/i.test(f.name))).map(({name,type,key,x,y,geometry,time})=>({
   name,type,key,x,y,geometry,time,fields:Object.fromEntries(bindings.fields[type].map(f=>[f.name,f.label]))
 }));
 return {sources,language:{...language,...additional},steps:operations,remoteOps,
 roles:'面积覆盖、未覆盖、相交范围 from=区域面，to=设施点（同时给 radius）或另一片面。各区点数 regions 相反，from=点，to=区域。sites 的 from=待服务点，to=候选点。nearest 和 buffer 的 from=要找的对象，center={source:中心来源,id:唯一名称或编号}。同时有多业态门店与营业网点时，不加限制的所有门店用完整门店来源。',
 next:'只读单步直接 geo solve 单引号JSON，含 title、op、from（来源type）、所列参数。?为可选。道路另需 startField、endField、bothField 或已明确的 bidirectional，耗时另给 secondsField。位置可用 {source:来源type,id:真实编号或唯一名称}。只用本轮核实的条件，缺失只问业务问题。'};
}
export function taskSources(q){
 return [...new Set([q.from,q.to,q.a?.source,q.b?.source,q.center?.source,q.geometry?.source].filter(Boolean))];
}
function resolveRow(loaded,source,value){
 const s=loaded.sources.find(x=>x.id===source);
 const labels=Object.entries(s.display?.labels??{}).filter(([key,v])=>key==='name'||/名称$/.test(v));
 const hits=loaded.data[source].filter(row=>row[s.key]===value||labels.some(([key])=>row[key]===value));
 if(hits.length!==1)throw Error('地点名称重复或未找到，请补充所属区域或从地图选定具体地点');
 return {s,row:hits[0]};
}
export function bindTask(loaded,task){
 const {title,...q}=task;
 for(const k of ['center','a','b','geometry']){
   const ref=q[k];
   if(!ref?.source)continue;
   const {s,row}=resolveRow(loaded,ref.source,ref.id);
   const g=shape(row,s);
   if(!g||k!=='geometry'&&g.type!=='Point')throw Error('缺少可核实的地点位置');
   q[k]=k==='geometry'?g:g.coordinates;
 }
 for(const [k,source] of [['ids',q.from],['targetIds',q.to??q.from]]){
   if(q[k])q[k]=q[k].map(value=>{const {s,row}=resolveRow(loaded,source,value);return row[s.key]});
 }
 for(const k of ['measure','startField','endField','secondsField','bothField']){
   if(q[k]&&!Object.hasOwn(loaded.sources.find(s=>s.id===q.from).display.labels,q[k]))throw Error('当前来源无法核实所选指标或道路条件');
 }
 return q;
}
export function stepsFor(input){
 const {steps}=encodeSteps(input);
 if(steps.some(q=>[...remoteOps,'importMap','raster','distance'].includes(q.op)))throw Error('需要在分析面板选择文件、数据服务或测距位置');
 return steps;
}
export function readAnalysis(loaded,steps,attach){
 const {rows,trace,summary,legend}=executeAnalysis(loaded,encodeSteps(steps));
 const totals=steps.at(-1).op==='simplify'?rows.reduce((sum,r)=>({before:sum.before+r.before,after:sum.after+r.after,reduced:sum.reduced+r.before-r.after}),{before:0,after:0,reduced:0}):undefined;
 const count=rows.length;
 const report=steps.at(-1).op==='hierarchy'?'去重后共 '+count+' 格，按区域填格和统计有点的格子是两种口径。':undefined;
 const attachment=attach&&count&&steps.at(-1).op==='nearestEach'?attach(rows):{};
 return {...attachment,count,trace,summary,legend,totals,report,sample:rows.slice(0,5).map(({geometry,...r})=>r),warnings:loaded.warnings};
}
export function numericTask(loaded,q){
 if(q.op==='hours'){
   const hours=calculate(loaded,q);
   const entries=Object.entries(hours);
   const distribution={};
   for(const [,count] of entries)distribution[count]=(distribution[count]??0)+1;
   return {total:loaded.data[q.from].length,bins:entries.length,first:entries[0]?.[0],last:entries.at(-1)?.[0],
     distribution,timezone:'北京时间',warnings:loaded.warnings,hours};
 }
 throw Error('请使用地图分析');
}

// Select the geometry required by the operation, never by a particular domain or table.
const boundaryOps=new Set(['area','intersection','coverage','blindSpots','union','boundary','simplify','route','tour','isochrone']);
export function analysisSource(type,bindings,tasks){
 const s=bindings.sources.find(x=>x.type===type);
 if(!s)throw Error('缺少本轮可读来源');
 const spec={type};
 const fields=bindings.fields[type];
 const unique=re=>{
   const matches=fields.filter(f=>re.test(f.name)||re.test(f.label));
   return matches.length===1?matches[0].name:undefined;
 };
 if(!s.geometry&&!s.x){
   const polygon=tasks.some(q=>q.geometry?.source===type||q.to===type&&
     (q.op==='regions'||['intersection','coverage','blindSpots'].includes(q.op)&&q.radius===undefined)||
     q.from===type&&(boundaryOps.has(q.op)||q.gridAction==='fill'));
   const geometry=unique(/^(geometry|geom|geojson|boundary|区域边界|边界|几何)$/i);
   const x=unique(/^(longitude|lon|lng|经度)$/i),y=unique(/^(latitude|lat|纬度)$/i);
   if(polygon&&geometry)spec.geometry=geometry;
   else if(!polygon&&x&&y&&x!==y)Object.assign(spec,{x,y});
 }
 if(!s.time&&tasks.some(q=>q.from===type&&q.op==='hours')){
   const time=unique(/^(observed_at|recorded_at|采集时间|记录时间|发生时间)$/i);
   if(time)spec.time=time;
 }
 return spec;
}
