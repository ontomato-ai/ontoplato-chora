import {z} from 'zod';
import {byId,keySelector,shape} from '../src/multi/model.mjs';
import {coordinates} from '../src/spatial-assets.mjs';

const field=z.string().min(1);
const key=z.union([field,z.number().finite()]);
const request=z.strictObject({title:field,compare:z.strictObject({
 source:field,flow:field,left:key.optional(),right:key.optional(),metrics:z.array(field).min(1),
 labelField:field.optional(),flagField:field.optional()
})});

export function comparisonPaths(bindings,flows){
 return bindings.relations.flatMap(({parent,child})=>{
   const area=bindings.sources.find(s=>s.type===parent.type);
   const arc=flows.find(f=>f.source===child.type);
   if(!area?.geometry||area.key!==parent.field||!arc)return [];
   return [{source:area.type,flow:arc.source,key:area.key,reference:child.field}];
 });
}

export function comparisonMenu(bindings,flows){
 const paths=comparisonPaths(bindings,flows);
 if(!paths.length)return;
 const types=new Set(paths.flatMap(p=>[p.source,p.flow]));
 const {source,flow}=paths[0];
 return {paths,sources:bindings.sources.filter(s=>types.has(s.type)),
   fields:Object.fromEntries([...types].map(type=>[type,bindings.fields[type]])),
   create:paths.length===1?{title:'填写标题',compare:{source,flow,metrics:[]}}:undefined,
   next:'可切换双图。核对 paths 中面来源 source 和流向来源 flow。只传 title 和 compare。compare 填 source、flow、metrics（面记录数值列名数组），可选 labelField（名称列）、flagField（已核实的布尔或 0/1 状态列）。left、right 填明确的默认主键，保留原类型。未指定时省略，工具会说明初始选择。自动为每侧建立独立下拉框、面、动态飞线、起点、飞线数及指标。按各图初值回答，不能累计不同对象的流向。'};
}

export function comparisonInput(raw,paths){
 const input=request.safeParse(raw);
 if(!input.success)throw Error('可切换双图参数无效，请核对 '+input.error.issues[0].path.join('.')+'，只传 title 与 compare');
 const {title,compare}=input.data;
 const {source,flow,metrics}=compare;
 if(paths.filter(p=>p.source===source&&p.flow===flow).length!==1)
   throw Error('可切换双图需要面来源与流向记录的唯一直接主外键，及流向记录的成对起终点');
 if(new Set(metrics).size!==metrics.length)throw Error('双图指标列重复');
 return {title,sources:[source,flow],compare};
}

function addSide(plan,config,owner,side,initialValue,sync){
 const {source,flow,metrics,labelField,flagField}=config;
 const title=side==='left'?'左图':'右图',panel=side+'Panel',selector=side+'Choice';
 plan.maps.push({id:side,name:title,source,background:'dark',pitch:30,...sync?{syncGroup:'compare'}:{}});
 plan.panels.push({id:panel,component:'ChoraWidgetPanel',side:'top',columns:2});
 const layers=[
   {id:side+'Area',type:'Polygon',source,weight:'rows',fill:true,color:'#f6a046',stroke:'#f89638',opacity:0.4},
   {id:side+'Arc',type:'Arc',source:flow,color:'#21e6ce',stroke:'#88bfff',width:2.5},
   {id:side+'Origins',type:'Point',source:flow,size:3,color:'#59e7dc'}
 ].map(l=>({...l,map:side}));
 plan.layers.push(...layers);
 const cards=metrics.map((measure,i)=>({id:side+'Value'+i,name:owner.display.labels[measure],source,config:{operation:'MAX',measure}}));
 cards.push({id:side+'Count',name:'飞线数（条）',source:flow,config:{operation:'COUNT'}});
 plan.nodes.push({id:selector,component:'ChoraCategoryControl',source,panel,name:title+' · '+owner.name,
   config:{multiple:false,dimension:owner.key,initialValue,...labelField?{labelField}:{},...flagField?{flagField}:{}}},
   ...cards.map(c=>({...c,component:'ChoraFormula',panel})));
 const targets=layers.map(l=>l.id);
 plan.filterBindings.push({from:selector,scope:'targets',targets:[...targets,...cards.map(c=>c.id)]},
   {from:side,scope:'targets',targets},...layers.map(l=>({from:l.id,scope:'view'})));
}

export function comparisonPlan({title,sources,compare},loaded,want,notes){
 const owner=byId(loaded.sources,compare.source);
 const keys=loaded.data[owner.id].map(row=>row[owner.key]).sort((a,b)=>String(a).localeCompare(String(b),'en',{numeric:true}));
 if(keys.length<2)throw Error('至少需要两条可选面记录');
 const left=compare.left??keys.find(k=>k!==compare.right);
 const right=compare.right??keys.find(k=>k!==left);
 if(compare.left===undefined||compare.right===undefined)notes.push('未指定的初始项按主键排序选取，仅用于预览。');
 const plan={title,sources,app:{},maps:[],layers:[],panels:[],nodes:[],filterBindings:[]};
 addSide(plan,compare,owner,'left',left,want.sync);
 addSide(plan,compare,owner,'right',right,want.sync);
 return plan;
}

// A missing child collection is valid only for a verified, selectable parent.
// Validate every selectable row, including those absent from the initial scene.
export function checkComparison(p,data){
 const selectors=p.nodes.filter(keySelector);
 const claimed=new Set(),maps=new Set(),arcs=new Set();
 if(p.maps.length!==2||selectors.length!==2||p.maps.some(m=>m.focus))throw Error('请用 compare 分别绑定两侧下拉框，不要固定地图范围');
 for(const n of selectors){
   const rule=p.filterBindings.find(b=>b.from===n.id);
   if(rule?.scope!=='targets'||rule.targets.some(id=>claimed.has(id)))throw Error('两侧选择器需要互不重叠的指定目标');
   for(const id of rule.targets)claimed.add(id);
   const local=p.layers.filter(l=>rule.targets.includes(l.id));
   const map=local[0]?.map;
   if(!map||maps.has(map)||p.layers.some(l=>(l.map===map)!==local.includes(l))||
      !local.some(l=>l.type==='Polygon'&&l.source===n.source&&l.fill&&l.visible!==false&&l.opacity!==0))
     throw Error('下拉框必须控制本图全部图层与对应面');
   maps.add(map);
   const arc=local.filter(l=>l.type==='Arc'&&l.visible!==false&&l.opacity!==0&&l.width!==0&&l.speed!==0);
   if(arc.length!==1)throw Error('每侧须绑定可见的动态飞线');
   verifyRows(p,n,arc[0],data,rule.targets);
   arcs.add(arc[0].id);
 }
 if(p.nodes.some(n=>keySelector(n)?claimed.has(n.id):!claimed.has(n.id))||
    [...p.nodes,...p.layers].some(t=>t.where))throw Error('双图选择器必须独立，并带动所有指标，不能固定记录');
 return arcs;
}

function verifyRows(p,n,arc,data,targets){
 const a=byId(p.sources,n.source),b=byId(p.sources,arc.source);
 const edges=p.relations.filter(e=>e.kind==='key'&&e.from===a.id&&e.left===a.key&&e.to===b.id);
 if(edges.length!==1)throw Error('流向缺少唯一已登记的直接引用');
 const records=data[a.id],ids=new Set(records.map(r=>r[a.key]));
 const {initialValue,labelField,flagField}=n.config;
 if(ids.size<2||ids.size!==records.length||!ids.has(initialValue))throw Error('请核对可选对象数量和初始主键');
 const cards=p.nodes.filter(t=>targets.includes(t.id)&&t.component==='ChoraFormula');
 const measures=cards.filter(c=>c.source===a.id&&c.config.operation==='MAX').map(c=>c.config.measure);
 if(!measures.length||!cards.some(c=>c.source===b.id&&c.config.operation==='COUNT'))throw Error('每侧须关联面指标与飞线计数');
 for(const r of records){
   if(!['Polygon','MultiPolygon'].includes(shape(r,a)?.type))throw Error('可选对象的面几何无效');
   if(measures.some(k=>!Number.isFinite(r[k])))throw Error('所选指标必须在全部可选对象上有数值');
   if(labelField&&(typeof r[labelField]!=='string'||!r[labelField].trim()))throw Error('名称列存在无效值');
   if(flagField&&![true,false,0,1].includes(r[flagField]))throw Error('状态列必须是布尔或 0/1 值');
 }
 if(!data[b.id].length)throw Error('流向来源无可验证的记录');
 for(const row of data[b.id]){
   if(!ids.has(row[edges[0].right]))throw Error('流向含不可关联的对象主键');
   const start=shape(row,b),end=coordinates(row,{longitude:arc.targetX,latitude:arc.targetY});
   if(start?.type!=='Point'||!end||start.coordinates.every((v,i)=>v===end[i]))
     throw Error('流向含无效或重合的起终点');
 }
}
