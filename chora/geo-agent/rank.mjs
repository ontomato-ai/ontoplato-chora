import {byId,shape} from '../src/multi/model.mjs';
import {relationsFor} from './sources.mjs';
import {memberPaths} from './membership.mjs';
import {z} from 'zod';

const field=z.string().trim().min(1);
const scalar=z.union([field,z.number().finite(),z.boolean()]);
const filter=z.strictObject({field,operator:z.enum(['eq','gt','gte','lt','lte']),value:scalar});
const order=z.strictObject({field,direction:z.enum(['asc','desc'])});
// Four 145px cards fit a normal side preview. Additional columns remain in the
// selected object's table rather than covering the map with multiple rows.
const summarySlots=4;
const schema=z.strictObject({
 title:field,
 rank:z.strictObject({source:field,via:field,target:field,filters:z.array(filter),
   orderBy:z.array(order).min(1),limit:z.number().int().positive(),metrics:z.array(field).optional()})
});

// Only propose a path supported by two declared references, never by matching names.
export function availableRanks(b){
 const paths=[];
 for(const a of b.relations){
   const parent=b.sources.find(s=>s.type===a.parent.type);
   const via=b.sources.find(s=>s.type===a.child.type);
   if(!parent?.geometry||!via||via.x||via.geometry)continue;
   for(const other of b.relations.filter(r=>r.child.type===via.type&&r.child.field!==a.child.field)){
     const target=b.sources.find(s=>s.type===other.parent.type);
     if(target?.x&&target.y)paths.push({source:parent.type,via:via.type,target:target.type});
   }
 }
 return paths;
}

export function rankedInput(raw,bindings){
 const parsed=schema.safeParse(raw);
 if(!parsed.success)throw Error('排名参数无效，请核对 '+parsed.error.issues[0].path.join('.')+'，仅传 title 与 rank，见 discover.ranking');
 const {title,rank}=parsed.data;
 const {source,via,target}=rank;
 const unique=fields=>new Set(fields).size===fields.length;
 if(!unique(rank.orderBy.map(item=>item.field))||!unique(rank.metrics??[]))throw Error('排序字段或展示指标重复');
 if(!availableRanks(bindings).some(p=>p.source===source&&p.via===via&&p.target===target))
   throw Error('没有可核验的面对象、明细和点位关系，请核对 discover.ranking.paths');
 return {title,sources:[source,via,target],rank};
}

function accepts(row,{field,operator,value}){
 const actual=row[field];
 if(actual==null)return false;
 if(operator==='eq')return actual===value;
 if(!Number.isFinite(actual)||!Number.isFinite(value))throw Error('大小比较只支持数值列和数值条件 '+field);
 return {gt:actual>value,gte:actual>=value,lt:actual<value,lte:actual<=value}[operator];
}
function topRows(rank,s,rows){
 const columns=[...rank.filters,...rank.orderBy].map(o=>o.field).concat(rank.metrics??[]);
 if(columns.some(k=>!Object.hasOwn(s.display.labels,k)||k===s.geometry))throw Error('排名条件或指标引用了不可读字段或几何');
 const selected=rows.filter(r=>rank.filters.every(rule=>accepts(r,rule)));
 if(!selected.length)throw Error('筛选后无可比较的记录，请核对条件及字段类型');
 if([...rank.orderBy.map(o=>o.field),...rank.metrics??[]].some(k=>selected.some(r=>!Number.isFinite(r[k]))))
   throw Error('排序字段和指标须为完整的数值列');
 const compare=(a,b)=>{
   for(const {field,direction} of rank.orderBy){
     const delta=a[field]-b[field];
     if(delta)return direction==='desc'?-delta:delta;
   }
   return 0;
 };
 selected.sort(compare);
 const top=selected.slice(0,rank.limit);
 if(top.some((row,i)=>selected[i+1]&&compare(row,selected[i+1])===0))
   throw Error('排序存在并列，请补充有依据的排序字段');
 return {top,eligible:selected.length};
}
function memberIds(rows,via,a,b,value){
 const details=rows[via.id].filter(r=>r[a.right]===value);
 const ids=[...new Set(details.map(r=>r[b.right]))];
 const lookup=new Map(rows[b.from].map(r=>[r[b.left],r]));
 if(!ids.length||ids.some(id=>!lookup.has(id)))throw Error('排名记录的成员明细缺失或不可读');
 return ids.map(id=>({id,...typeof lookup.get(id).name==='string'?{name:lookup.get(id).name}:{}}));
}
function comparison(top,s,loaded,edge){
 const {via,a,b}=edge;
 const rows=top.map(row=>({
   values:Object.fromEntries(Object.entries(row).filter(([k,v])=>k!==s.geometry&&Object.hasOwn(s.display.labels,k)&&
     ['string','number','boolean'].includes(typeof v))),
   members:memberIds(loaded.data,via,a,b,row[s.key])
 }));
 const [first,second]=rows.map(r=>r.values);
 const difference=second&&Object.fromEntries(Object.keys(first)
   .filter(k=>k!==s.key&&Number.isFinite(first[k])&&Number.isFinite(second[k]))
   .map(k=>[k,first[k]-second[k]]));
 return {rows,firstMinusSecond:difference};
}

// Compile into the existing focus/layer/table contract. Only the selected row
// and its linked members enter the map. Ranking evidence stays in the receipt.
export function rankedMap(request,loaded,bindings){
 const {rank,title}=request;
 const {source,via,target,metrics=[]}=rank;
 const p={sources:loaded.sources,relations:relationsFor(loaded,bindings)};
 const edge=memberPaths(p,source).find(r=>r.target.id===target&&r.via.id===via);
 if(!edge)throw Error('未核实唯一的成员明细路径');
 const s=byId(p.sources,source),t=byId(p.sources,target);
 const {top,eligible}=topRows(rank,s,loaded.data[source]);
 const id=top[0][s.key];
 if(!['Polygon','MultiPolygon'].includes(shape(top[0],s)?.type))throw Error('首位记录缺少有效面几何');
 const result={eligible,source,via,target,filters:rank.filters,orderBy:rank.orderBy,...comparison(top,s,loaded,edge)};
 const nodes=metrics.slice(0,summarySlots).map((measure,i)=>({id:'metric'+i,component:'ChoraFormula',name:s.display.labels[measure],
   source,config:{measure,operation:'MAX'},side:'top'}));
 nodes.push({id:'memberList',component:'ChoraTable',name:t.name+' · 入选明细',source:target,config:{targetLayer:'members'}});
 if(metrics.length>summarySlots)nodes.push({id:'focusMeasures',component:'ChoraTable',name:s.name+' · 指标',
   source,config:{targetLayer:'areaShape',displayColumns:JSON.stringify(metrics.map(field=>({field,title:s.display.labels[field]})))}});
 const plan={title,sources:request.sources,app:{},maps:[{id:'map',source:target,focus:{source,id}}],
   layers:[{id:'areaShape',source,type:'Polygon',name:s.name+' · '+id,fill:true,color:'#e68342',stroke:'#b84b15',opacity:.38},
     {id:'members',source:target,type:'Point',name:t.name+' · 入选',color:'#0967ba',size:10}],
   nodes,controls:[{id:'legend',component:'ChoraMapLegend',map:'map'},
     {id:'tools',component:'ChoraMapControls',map:'map',tools:['zoom','fit','box','clear']}]};
 return {plan,result};
}
